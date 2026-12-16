begin;

create or replace function luzion_private.whatsapp_phone_digits(p_phone text) returns text
language sql immutable set search_path = '' as $$
  select case when left(digits,2)='00' then substr(digits,3) else digits end
  from (select regexp_replace(coalesce(p_phone,''),'[^0-9]','','g') as digits) normalized
$$;

create or replace function luzion_private.whatsapp_phone_matches(p_whatsapp text,p_crm text) returns boolean
language plpgsql immutable set search_path = '' as $$
declare wa text:=luzion_private.whatsapp_phone_digits(p_whatsapp);
  crm text:=luzion_private.whatsapp_phone_digits(p_crm);
  wa_pt boolean; wa_national text; crm_national text;
begin
  if wa='' or crm='' then return false; end if;
  if wa=crm then return true; end if;
  wa_pt:=left(wa,3)='351' and length(wa)=12;
  if not wa_pt then return false; end if;
  wa_national:=substr(wa,4);
  crm_national:=case
    when left(crm,5)='00351' and length(crm)=14 then substr(crm,6)
    when left(crm,3)='351' and length(crm)=12 then substr(crm,4)
    when length(crm)=9 then crm
    else null end;
  return crm_national=wa_national;
end $$;

create table public.luzion_whatsapp_contact_reviews (
  phone_number text primary key references public.luzion_whatsapp_leads(phone_number) on delete cascade,
  latest_message_id text,
  customer_name text,
  customer_email text,
  matched_enquiry_ids uuid[] not null default '{}',
  status text not null default 'pending' check(status in ('pending','resolved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.luzion_whatsapp_contact_reviews enable row level security;
revoke all on public.luzion_whatsapp_contact_reviews from public,anon,authenticated;
grant all on public.luzion_whatsapp_contact_reviews to service_role;

create or replace function luzion_private.sync_whatsapp_contact(
  p_phone text,p_message_id text,p_profile_name text,p_explicit_name text,p_email text,p_message text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare wa text:=luzion_private.whatsapp_phone_digits(p_phone); national text;
  display_phone text; matches uuid[]; match_count integer; enquiry_id uuid;
  contact public.cms_enquiries; incoming_name text; clean_email text; needs_name boolean; created_contact boolean:=false;
begin
  if wa !~ '^[0-9]{7,15}$' then raise exception 'Número WhatsApp inválido.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('luzion-whatsapp-contact:'||wa,0));
  if left(wa,3)='351' and length(wa)=12 then
    national:=substr(wa,4);display_phone:='+351'||national;
  else display_phone:='+'||wa; end if;
  incoming_name:=nullif(left(btrim(coalesce(p_explicit_name,p_profile_name,'')),120),'');
  if lower(incoming_name) in ('contacto whatsapp','contacto de whatsapp','contact whatsapp','whatsapp') then incoming_name:=null; end if;
  clean_email:=lower(nullif(btrim(coalesce(p_email,'')),''));
  if clean_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then clean_email:=null; end if;

  perform 1 from public.luzion_whatsapp_leads where phone_number=wa for update;
  select array_agg(e.id order by e.created_at desc,e.id),count(*)::integer
    into matches,match_count from public.cms_enquiries e
    where luzion_private.whatsapp_phone_matches(wa,e.phone);
  matches:=coalesce(matches,'{}'::uuid[]);
  select l.crm_enquiry_id into enquiry_id from public.luzion_whatsapp_leads l where l.phone_number=wa;
  if enquiry_id is not null and exists(select 1 from public.cms_enquiries where id=enquiry_id) then
    match_count:=1;matches:=array[enquiry_id];
  elsif match_count=1 then enquiry_id:=matches[1];
  elsif match_count>1 then
    insert into public.luzion_whatsapp_contact_reviews(phone_number,latest_message_id,customer_name,customer_email,matched_enquiry_ids,status,updated_at)
      values(wa,left(p_message_id,512),incoming_name,clean_email,matches,'pending',now())
      on conflict(phone_number) do update set latest_message_id=excluded.latest_message_id,
        customer_name=coalesce(excluded.customer_name,public.luzion_whatsapp_contact_reviews.customer_name),
        customer_email=coalesce(excluded.customer_email,public.luzion_whatsapp_contact_reviews.customer_email),
        matched_enquiry_ids=excluded.matched_enquiry_ids,status='pending',updated_at=now();
    update public.luzion_whatsapp_leads set customer_name=coalesce(incoming_name,customer_name),updated_at=now()
      where phone_number=wa;
    return jsonb_build_object('status','ambiguous','needs_name',incoming_name is null,'contact_name',incoming_name,'match_count',match_count);
  end if;

  if enquiry_id is null then
    insert into public.cms_enquiries(name,email,phone,source,message,details)
      values(coalesce(incoming_name,'Contacto WhatsApp'),clean_email,display_phone,'whatsapp',
        coalesce(nullif(left(btrim(p_message),5000),''),'Contacto recebido por WhatsApp.'),
        jsonb_build_object('whatsapp_assistant',true)) returning id into enquiry_id;
    created_contact:=true;
    select * into contact from public.cms_enquiries where id=enquiry_id;
  else
    update public.cms_enquiries set
      name=case when nullif(btrim(p_explicit_name),'') is not null then left(btrim(p_explicit_name),120)
        when lower(btrim(name)) in ('contacto whatsapp','contacto de whatsapp','contact whatsapp','whatsapp') and incoming_name is not null then incoming_name
        else name end,
      email=case when clean_email is not null then clean_email else email end
      where id=enquiry_id returning * into contact;
  end if;
  update public.luzion_whatsapp_leads set crm_enquiry_id=enquiry_id,
    customer_name=coalesce(incoming_name,nullif(customer_name,'Contact WhatsApp'),customer_name),updated_at=now()
    where phone_number=wa;
  update public.luzion_whatsapp_contact_reviews set status='resolved',matched_enquiry_ids=array[enquiry_id],updated_at=now()
    where phone_number=wa and status='pending';
  needs_name:=lower(btrim(contact.name)) in ('contacto whatsapp','contacto de whatsapp','contact whatsapp','whatsapp');
  return jsonb_build_object('status',case when created_contact then 'created' else 'matched' end,
    'contact_id',enquiry_id,'contact_name',case when needs_name then null else contact.name end,
    'needs_name',needs_name,'match_count',match_count);
end $$;

create or replace function public.luzion_whatsapp_sync_contact(
  p_phone text,p_message_id text,p_profile_name text,p_explicit_name text,p_email text,p_message text
) returns jsonb
language sql security definer set search_path = '' as $$
  select luzion_private.sync_whatsapp_contact(p_phone,p_message_id,p_profile_name,p_explicit_name,p_email,p_message)
$$;

create or replace function public.luzion_whatsapp_capture_handoff(p_phone text,p_name text,p_product text,p_summary text,
  p_timing text,p_type text,p_qualified boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare existing_id uuid; result uuid; product_key text; kind text;
begin
  select crm_enquiry_id into existing_id from public.luzion_whatsapp_leads where phone_number=p_phone for update;
  if not found or p_phone !~ '^[0-9]{7,15}$' then raise exception 'Contacto WhatsApp inválido.'; end if;
  select p.id into product_key from public.cms_products p where p.id=p_product and p.status='published'
    and luzion_private.category_visible(p.category_id);
  kind:=case when p_qualified and p_type in ('test-drive','demonstracao','financiamento','proposta') then p_type else 'informacao' end;
  if existing_id is not null and exists(select 1 from public.cms_enquiries where id=existing_id) then
    if kind<>'informacao' then
      update public.cms_enquiries set status=case when status in ('new','contacted','qualified') then 'qualified' else status end,
        product_id=coalesce(product_id,product_key),
        message=coalesce(nullif(left(btrim(p_summary),500),''),message),
        details=jsonb_set(details || jsonb_build_object('tipo_pedido',kind),'{whatsapp_initial_message}',to_jsonb(message),true)
        where id=existing_id;
    end if;
    return existing_id;
  end if;
  insert into public.cms_enquiries(name,phone,product_id,source,message,details)
    values(coalesce(nullif(left(btrim(p_name),120),''),'Contacto WhatsApp'),'+'||p_phone,product_key,'whatsapp',
      coalesce(nullif(left(btrim(p_summary),500),''),'Pedido de atendimento no WhatsApp.'),
      jsonb_strip_nulls(jsonb_build_object('tipo_pedido',kind,'purchase_timing',nullif(left(btrim(p_timing),120),''),'whatsapp_assistant',true)))
    returning id into result;
  if kind<>'informacao' then update public.cms_enquiries set status='qualified' where id=result; end if;
  update public.luzion_whatsapp_leads set crm_enquiry_id=result where phone_number=p_phone;
  return result;
end $$;

create or replace function public.cms_whatsapp_contact_recovery_preview() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  with candidates as (
    select l.phone_number,l.customer_name,l.crm_enquiry_id,
      (select lower((regexp_match(m.body,'[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}','i'))[1])
        from public.luzion_whatsapp_messages m where m.phone_number=l.phone_number and m.direction='inbound'
          and m.body ~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}' order by m.received_at desc limit 1) as email,
      (select m.message_id from public.luzion_whatsapp_messages m where m.phone_number=l.phone_number and m.direction='inbound'
        order by m.received_at asc limit 1) as first_message_id,
      (select m.body from public.luzion_whatsapp_messages m where m.phone_number=l.phone_number and m.direction='inbound'
        order by m.received_at asc limit 1) as first_message,
      coalesce((select array_agg(e.id order by e.created_at desc,e.id) from public.cms_enquiries e
        where luzion_private.whatsapp_phone_matches(l.phone_number,e.phone)),'{}'::uuid[]) as matches
    from public.luzion_whatsapp_leads l
  ), classified as (
    select candidates.*,case when cardinality(matches)>1 and crm_enquiry_id is null then 'ambiguo'
      when cardinality(matches)=0 and crm_enquiry_id is null then 'novo' else 'existente' end as classification
    from candidates
  )
  select jsonb_build_object('counts',jsonb_build_object(
      'new',count(*) filter(where classification='novo'),
      'existing',count(*) filter(where classification='existente'),
      'ambiguous',count(*) filter(where classification='ambiguo')),
    'contacts',coalesce(jsonb_agg(jsonb_build_object('phone',phone_number,'name',customer_name,'email',email,
      'classification',classification,'enquiryIds',matches,'matches',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'name',e.name,'email',e.email,'status',e.status))
        from public.cms_enquiries e where e.id=any(matches)),'[]'::jsonb),'messageId',first_message_id)
      order by classification,phone_number),'[]'::jsonb)) into result from classified;
  return result;
end $$;

create or replace function public.cms_import_whatsapp_contacts() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare lead record; sync jsonb; imported integer:=0; ambiguous integer:=0;
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  for lead in
    select l.phone_number,l.customer_name,
      (select lower((regexp_match(m.body,'[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}','i'))[1])
        from public.luzion_whatsapp_messages m where m.phone_number=l.phone_number and m.direction='inbound'
          and m.body ~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}' order by m.received_at desc limit 1) as email,
      (select m.message_id from public.luzion_whatsapp_messages m where m.phone_number=l.phone_number and m.direction='inbound'
        order by m.received_at asc limit 1) as first_message_id,
      (select m.body from public.luzion_whatsapp_messages m where m.phone_number=l.phone_number and m.direction='inbound'
        order by m.received_at asc limit 1) as first_message
    from public.luzion_whatsapp_leads l order by l.phone_number
  loop
    sync:=luzion_private.sync_whatsapp_contact(lead.phone_number,lead.first_message_id,lead.customer_name,null,lead.email,lead.first_message);
    if sync->>'status'='created' then imported:=imported+1; end if;
    if sync->>'status'='ambiguous' then ambiguous:=ambiguous+1; end if;
  end loop;
  return jsonb_build_object('imported',imported,'ambiguous',ambiguous);
end $$;

revoke all on function public.luzion_whatsapp_sync_contact(text,text,text,text,text,text),
  public.cms_whatsapp_contact_recovery_preview(),public.cms_import_whatsapp_contacts() from public,anon,authenticated;
grant execute on function public.luzion_whatsapp_sync_contact(text,text,text,text,text,text) to service_role;
grant execute on function public.cms_whatsapp_contact_recovery_preview(),public.cms_import_whatsapp_contacts() to authenticated;
revoke all on function luzion_private.sync_whatsapp_contact(text,text,text,text,text,text),
  luzion_private.whatsapp_phone_digits(text),luzion_private.whatsapp_phone_matches(text,text) from public,anon,authenticated;
grant execute on function luzion_private.sync_whatsapp_contact(text,text,text,text,text,text),
  luzion_private.whatsapp_phone_digits(text),luzion_private.whatsapp_phone_matches(text,text) to service_role;

commit;
