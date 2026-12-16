begin;

alter table public.cms_enquiries
  add column if not exists customer_reply_at timestamptz,
  add column if not exists customer_reply_message_id text,
  add column if not exists customer_reply_reads jsonb not null default '{}'::jsonb;

create index if not exists cms_enquiries_unread_customer_replies
  on public.cms_enquiries(assigned_to,customer_reply_at desc)
  where customer_reply_at is not null;

alter table public.luzion_web_chat_sessions
  add column if not exists paused_last_customer_turn text;

create or replace function public.luzion_record_paused_web_chat_message(
  p_key text,p_turn uuid,p_message text
) returns boolean language plpgsql security definer set search_path='' as $$
declare session public.luzion_web_chat_sessions; next_history jsonb;
begin
  select * into session from public.luzion_web_chat_sessions
    where session_key=p_key and expires_at>now() and operator_taken_over_at is not null for update;
  if not found then return false; end if;
  if session.paused_last_customer_turn=p_turn::text then return true; end if;
  next_history:=coalesce(session.history,'[]'::jsonb)||jsonb_build_array(jsonb_build_object('role','user','text',left(btrim(p_message),2000)));
  if jsonb_array_length(next_history)>12 then
    select coalesce(jsonb_agg(item order by ordinal),'[]'::jsonb) into next_history
    from jsonb_array_elements(next_history) with ordinality as entries(item,ordinal)
    where ordinal>jsonb_array_length(next_history)-12;
  end if;
  update public.luzion_web_chat_sessions set history=next_history,revision=revision+1,
    paused_last_customer_turn=p_turn::text
    where session_key=p_key;
  update public.cms_enquiries set customer_reply_at=now(),customer_reply_message_id='web:'||p_turn::text
    where id=session.crm_enquiry_id and customer_reply_message_id is distinct from 'web:'||p_turn::text
      and (assigned_agent_id is not null or assigned_to is not null or exists(
        select 1 from public.luzion_web_chat_sessions w where w.session_key=p_key and w.operator_taken_over_at is not null));
  return true;
end $$;
revoke all on function public.luzion_record_paused_web_chat_message(text,uuid,text) from public,anon,authenticated;
grant execute on function public.luzion_record_paused_web_chat_message(text,uuid,text) to service_role;

create or replace function public.luzion_mark_assigned_web_chat_reply(
  p_key text,p_turn uuid,p_at timestamptz
) returns boolean language plpgsql security definer set search_path='' as $$
declare chat_row public.luzion_web_chat_sessions;
begin
  select * into chat_row from public.luzion_web_chat_sessions
    where session_key=p_key and last_turn=p_turn and expires_at>now() for update;
  if not found or chat_row.crm_enquiry_id is null then return false; end if;
  update public.cms_enquiries e set customer_reply_at=coalesce(p_at,now()),
    customer_reply_message_id='web:'||p_turn::text
  where e.id=chat_row.crm_enquiry_id
    and e.customer_reply_message_id is distinct from 'web:'||p_turn::text
    and coalesce(e.customer_reply_at,'-infinity'::timestamptz)<coalesce(p_at,now())
    and (e.assigned_agent_id is not null or e.assigned_to is not null or chat_row.operator_taken_over_at is not null);
  return found;
end $$;
revoke all on function public.luzion_mark_assigned_web_chat_reply(text,uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.luzion_mark_assigned_web_chat_reply(text,uuid,timestamptz) to service_role;

create or replace function public.luzion_mark_assumed_customer_reply(
  p_phone text,p_message_id text,p_at timestamptz
) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from public.luzion_whatsapp_messages m
    where m.message_id=p_message_id and m.phone_number=p_phone and m.direction='inbound') then
    return false;
  end if;

  update public.cms_enquiries e set
    customer_reply_at=coalesce(p_at,now()),
    customer_reply_message_id=p_message_id
  where e.id=(select w.crm_enquiry_id from public.luzion_whatsapp_leads w
      where w.phone_number=p_phone and w.crm_enquiry_id is not null limit 1)
    and e.customer_reply_message_id is distinct from p_message_id
    and coalesce(e.customer_reply_at,'-infinity'::timestamptz)<(
      select m.received_at from public.luzion_whatsapp_messages m
      where m.message_id=p_message_id and m.phone_number=p_phone and m.direction='inbound')
    and (e.assigned_agent_id is not null or e.assigned_to is not null or exists(
      select 1 from public.luzion_whatsapp_leads w
      where w.phone_number=p_phone and w.operator_taken_over_at is not null));
  return found;
end $$;

revoke all on function public.luzion_mark_assumed_customer_reply(text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.luzion_mark_assumed_customer_reply(text,text,timestamptz) to service_role;

create or replace function public.cms_mark_customer_reply_read(p_enquiry uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from public.cms_enquiries e where e.id=p_enquiry
    and (luzion_private.has_role('super','admin') or
      (luzion_private.has_role('commercial') and e.assigned_to=auth.uid()))) then
    raise exception 'Acesso recusado' using errcode='42501';
  end if;
  update public.cms_enquiries set customer_reply_reads=jsonb_set(
    coalesce(customer_reply_reads,'{}'::jsonb),array[auth.uid()::text],to_jsonb(now()::text),true)
    where id=p_enquiry and customer_reply_at is not null
      and coalesce((customer_reply_reads->>auth.uid()::text)::timestamptz,'-infinity'::timestamptz)<customer_reply_at;
end $$;
revoke all on function public.cms_mark_customer_reply_read(uuid) from public,anon;
grant execute on function public.cms_mark_customer_reply_read(uuid) to authenticated;

create or replace function public.cms_customer_reply_notifications()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if not luzion_private.has_role('admin','super','commercial') then
    raise exception 'Acesso recusado' using errcode='42501';
  end if;
  with unread as materialized (
    select e.id,e.name,e.phone,e.location_zone,e.customer_reply_at
    from public.cms_enquiries e
    where e.customer_reply_at is not null
      and coalesce((e.customer_reply_reads->>auth.uid()::text)::timestamptz,'-infinity'::timestamptz)<e.customer_reply_at
      and (luzion_private.has_role('admin','super') or e.assigned_to=auth.uid())
    order by e.customer_reply_at desc,e.id
  )
  select jsonb_build_object('total',(select count(*) from unread),
    'items',coalesce((select jsonb_agg(item order by customer_reply_at desc,id)
      from (select * from unread limit 12) item),'[]'::jsonb)) into result;
  return result;
end $$;
revoke all on function public.cms_customer_reply_notifications() from public,anon;
grant execute on function public.cms_customer_reply_notifications() to authenticated;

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
      e.location_zone,e.license_status,e.payment_preference,e.campaign_choice,e.qualification_summary,e.assigned_agent_name,
      (e.customer_reply_at is not null and
        coalesce((e.customer_reply_reads->>auth.uid()::text)::timestamptz,'-infinity'::timestamptz)<e.customer_reply_at) as has_unread_customer_reply,
      e.customer_reply_at
    from public.cms_enquiries e left join public.cms_referral_codes c on c.id=e.referral_code_id
    left join public.cms_affiliates a on a.id=c.affiliate_id left join public.cms_products p on p.id=e.product_id
    where (luzion_private.has_role('admin','super') or e.assigned_to=auth.uid())
      and (p_stage is null or e.status=p_stage)
      and (not coalesce(p_due,false) or (e.follow_up<=(now() at time zone 'Europe/Lisbon')::date and e.status not in ('lost','won')))
      and (not coalesce((p_filters->>'unread')::boolean,false) or (e.customer_reply_at is not null and
        coalesce((e.customer_reply_reads->>auth.uid()::text)::timestamptz,'-infinity'::timestamptz)<e.customer_reply_at))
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
