begin;

alter table public.cms_enquiries
  add column location_zone text check (length(location_zone) between 2 and 61),
  add column license_status text check (license_status in ('am','other','held','none')),
  add column age_info smallint check (age_info between 1 and 125),
  add column parental_support boolean,
  add column payment_preference text check (payment_preference in ('cash','finance')),
  add column campaign_choice text check (campaign_choice in ('licence','delivery','insurance')),
  add column campaign_choice_confirmed boolean,
  add column qualification_intent text check (qualification_intent in ('finance','reserve','call','test-drive')),
  add column qualification_source text check (qualification_source in ('web','whatsapp')),
  add column qualification_summary text;

alter table public.luzion_web_chat_sessions
  add column crm_enquiry_id uuid references public.cms_enquiries(id) on delete set null;

create index luzion_web_chat_enquiry on public.luzion_web_chat_sessions(crm_enquiry_id) where crm_enquiry_id is not null;

create function luzion_private.marta_capture_qualification(
  p_enquiry uuid,p_before jsonb,p_after jsonb,p_channel text
) returns void language plpgsql set search_path='' as $$
declare
  delta jsonb;
  contact public.cms_enquiries;
  zone text;
  licence text;
  age smallint;
  support boolean;
  payment text;
  benefit text;
  confirmed boolean;
  intent text;
  summary text;
begin
  if p_enquiry is null or jsonb_typeof(p_after) is distinct from 'object' then return; end if;
  select jsonb_object_agg(key,value) into delta from jsonb_each(p_after)
    where key in ('locality','licence','ageYears','parentParticipating','payment','campaignBenefit','campaignBenefitConfirmed','commercialIntent')
      and value is distinct from p_before->key;
  if delta is null then return; end if;

  select * into contact from public.cms_enquiries where id=p_enquiry for update;
  if not found then return; end if;
  zone:=nullif(btrim(delta->>'locality'),'');
  if zone !~ '^[[:alpha:]][[:alpha:] .''-]{1,60}$' then zone:=null; end if;
  zone:=coalesce(zone,contact.location_zone);
  licence:=case when delta->>'licence' in ('am','other','held','none') then delta->>'licence' else contact.license_status end;
  age:=contact.age_info;
  if jsonb_typeof(delta->'ageYears')='number' and delta->>'ageYears' ~ '^[0-9]{1,3}$' then
    if (delta->>'ageYears')::smallint between 1 and 125 then age:=(delta->>'ageYears')::smallint; end if;
  end if;
  support:=case when age>=18 then null
    when age<18 and jsonb_typeof(delta->'parentParticipating')='boolean' then (delta->>'parentParticipating')::boolean
    else contact.parental_support end;
  payment:=case when delta->>'payment' in ('cash','finance') then delta->>'payment' else contact.payment_preference end;
  benefit:=contact.campaign_choice;
  confirmed:=contact.campaign_choice_confirmed;
  if (delta ? 'campaignBenefit' or delta ? 'campaignBenefitConfirmed')
      and p_after->>'campaignBenefit' in ('licence','delivery','insurance') then
    benefit:=p_after->>'campaignBenefit';
    if jsonb_typeof(p_after->'campaignBenefitConfirmed')='boolean' then
      confirmed:=(p_after->>'campaignBenefitConfirmed')::boolean;
    elsif benefit is distinct from contact.campaign_choice then
      confirmed:=null;
    end if;
  end if;
  intent:=case when delta->>'commercialIntent' in ('finance','reserve','call','test-drive') then delta->>'commercialIntent'
    else contact.qualification_intent end;

  if row(zone,licence,age,support,payment,benefit,confirmed,intent) is not distinct from
    row(contact.location_zone,contact.license_status,contact.age_info,contact.parental_support,contact.payment_preference,
        contact.campaign_choice,contact.campaign_choice_confirmed,contact.qualification_intent) then return; end if;

  summary:=concat_ws(' · ',zone,
    case licence when 'am' then 'Carta AM' when 'other' then 'Outra carta' when 'held' then 'Carta indicada, categoria por confirmar'
      when 'none' then 'Sem carta' end,
    case when age is not null then age || ' anos' end,
    case support when true then 'Apoio parental confirmado' when false then 'Sem apoio parental' end,
    case payment when 'cash' then 'Pronto pagamento' when 'finance' then 'Financiamento' end,
    case when benefit is not null then (case when confirmed then 'Escolha: ' else 'Interesse: ' end) ||
      (case benefit when 'licence' then 'Oferta da licença AM' when 'delivery' then 'Entrega gratuita' when 'insurance' then 'Seguro automóvel' end) end,
    case intent when 'finance' then 'Pedido de financiamento' when 'reserve' then 'Interesse em reserva'
      when 'call' then 'Pedido de chamada' when 'test-drive' then 'Pedido de test drive' end);

  update public.cms_enquiries set
    location_zone=zone,license_status=licence,age_info=age,parental_support=support,payment_preference=payment,
    campaign_choice=benefit,campaign_choice_confirmed=confirmed,qualification_intent=intent,
    qualification_source=p_channel,qualification_summary=nullif(summary,'')
    where id=p_enquiry;
end $$;

create function luzion_private.marta_qualification_after_chat() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.crm_enquiry_id is null then return new; end if;
  if tg_table_name='luzion_whatsapp_leads' then
    perform luzion_private.marta_capture_qualification(new.crm_enquiry_id,
      case when old.crm_enquiry_id=new.crm_enquiry_id then old.chat_context end,new.chat_context,'whatsapp');
  else
    perform luzion_private.marta_capture_qualification(new.crm_enquiry_id,
      case when old.crm_enquiry_id=new.crm_enquiry_id then old.answer->'context' end,new.answer->'context','web');
  end if;
  return new;
end $$;

create trigger luzion_whatsapp_capture_qualification after update of crm_enquiry_id,chat_context on public.luzion_whatsapp_leads
  for each row execute function luzion_private.marta_qualification_after_chat();
create trigger luzion_web_capture_qualification after update of crm_enquiry_id,answer on public.luzion_web_chat_sessions
  for each row execute function luzion_private.marta_qualification_after_chat();

-- A private session can only be attached to a newly submitted, identified chat enquiry.
-- Both referral attribution and qualification roll back if the submission fails.
create function public.luzion_submit_web_chat_enquiry(p_row jsonb,p_code text,p_visit uuid,p_customer uuid,p_chat_key text)
returns boolean language plpgsql security definer set search_path='' as $$
declare inserted boolean;
begin
  if p_row->>'source' is distinct from 'sandrine' then raise exception 'Origem inválida.'; end if;
  inserted:=public.cms_referral_enquiry(p_row,p_code,p_visit,p_customer);
  if inserted then
    update public.luzion_web_chat_sessions set crm_enquiry_id=(p_row->>'id')::uuid
      where session_key=p_chat_key and crm_enquiry_id is null and expires_at>now();
  end if;
  return inserted;
end $$;

revoke all on function luzion_private.marta_capture_qualification(uuid,jsonb,jsonb,text),
  luzion_private.marta_qualification_after_chat(),
  public.luzion_submit_web_chat_enquiry(jsonb,text,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.luzion_submit_web_chat_enquiry(jsonb,text,uuid,uuid,text) to service_role;

-- Recover the existing bounded context for the most recent linked WhatsApp conversation per enquiry.
do $$
declare conversation record;
begin
  for conversation in
    select distinct on (crm_enquiry_id) crm_enquiry_id,chat_context from public.luzion_whatsapp_leads
    where crm_enquiry_id is not null and chat_context <> '{}'::jsonb
    order by crm_enquiry_id,updated_at desc,phone_number
  loop
    perform luzion_private.marta_capture_qualification(conversation.crm_enquiry_id,null,conversation.chat_context,'whatsapp');
  end loop;
end $$;

-- Existing full-list search, referral filters, pagination and role restrictions.
create or replace function public.cms_search_referral_leads(p_search text,p_stage text,p_page integer,p_due boolean,p_filters jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
  accents constant text:='áàâãäéèêëíìîïóòôõöúùûüç';
  plain constant text:='aaaaaeeeeiiiiooooouuuuc';
  term text:=translate(lower(nullif(left(btrim(p_search),150),'')),accents,plain);
  zone text:=translate(lower(nullif(left(btrim(p_filters->>'zone'),61),'')),accents,plain);
begin
  if not luzion_private.has_role('admin','super','commercial') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  with recursive categories(id) as (
    select id from public.cms_categories where id=p_filters->>'category'
    union all select c.id from public.cms_categories c join categories on c.parent_id=categories.id
  ), matches as materialized (
    select e.id,e.name,e.email,e.phone,e.company,e.product_id,e.source,e.status,e.created_at,e.assigned_to,e.follow_up,
      e.referral_reference,e.customer_id,e.referral_at,c.code,a.name as affiliate,e.estimated_value,
      e.location_zone,e.license_status,e.payment_preference,e.campaign_choice,e.qualification_summary
    from public.cms_enquiries e left join public.cms_referral_codes c on c.id=e.referral_code_id
    left join public.cms_affiliates a on a.id=c.affiliate_id left join public.cms_products p on p.id=e.product_id
    where (luzion_private.has_role('admin','super') or e.assigned_to=auth.uid())
      and (p_stage is null or e.status=p_stage)
      and (not coalesce(p_due,false) or (e.follow_up<=(now() at time zone 'Europe/Lisbon')::date and e.status not in ('lost','won')))
      and (term is null or strpos(translate(lower(concat_ws(' ',e.name,e.email,e.phone,e.company,e.referral_reference,c.code,
        e.location_zone,e.qualification_summary)),accents,plain),term)>0)
      and (zone is null or strpos(translate(lower(e.location_zone),accents,plain),zone)>0)
      and (p_filters->>'payment' is null or e.payment_preference=p_filters->>'payment')
      and (p_filters->>'affiliate' is null or strpos(lower(a.name),lower(left(p_filters->>'affiliate',150)))>0)
      and (p_filters->>'code' is null or c.code=upper(p_filters->>'code'))
      and (p_filters->>'campaign' is null or e.campaign_id::text=p_filters->>'campaign')
      and (p_filters->>'product' is null or e.product_id=p_filters->>'product')
      and (p_filters->>'category' is null or p.category_id in (select id from categories))
      and (p_filters->>'employee' is null or e.assigned_to::text=p_filters->>'employee')
      and (p_filters->>'from' is null or e.created_at>=((p_filters->>'from')::date::timestamp at time zone 'Europe/Lisbon'))
      and (p_filters->>'until' is null or e.created_at<(((p_filters->>'until')::date+1)::timestamp at time zone 'Europe/Lisbon'))
  ), page as (
    select * from matches order by created_at desc,id limit 25 offset (greatest(0,least(p_page,100000))::bigint*25)
  )
  select jsonb_build_object('total',(select count(*) from matches),
    'items',coalesce((select jsonb_agg(page order by created_at desc,id) from page),'[]')) into result;
  return result;
end $$;
revoke all on function public.cms_search_referral_leads(text,text,integer,boolean,jsonb) from public,anon;
grant execute on function public.cms_search_referral_leads(text,text,integer,boolean,jsonb) to authenticated;

commit;
