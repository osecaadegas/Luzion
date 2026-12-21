-- Authorized shared CRM reading for active sales staff; retain ownership checks on writes.
begin;
alter policy cms_enquiry_read on public.cms_enquiries using (luzion_private.has_role('super','admin','commercial'));

-- Appointment writes previously inherited enquiry visibility. Keep their original ownership rule.
alter policy cms_appointments_team on public.cms_crm_appointments
  using (exists(select 1 from public.cms_enquiries e where e.id=lead_id and
    (luzion_private.has_role('super','admin') or (luzion_private.has_role('commercial') and e.assigned_to=auth.uid()))))
  with check (exists(select 1 from public.cms_enquiries e where e.id=lead_id and
    (luzion_private.has_role('super','admin') or (luzion_private.has_role('commercial') and e.assigned_to=auth.uid()))));
drop policy if exists cms_appointments_shared_read on public.cms_crm_appointments;
create policy cms_appointments_shared_read on public.cms_crm_appointments for select to authenticated
  using (exists(select 1 from public.cms_enquiries e where e.id=lead_id));

create or replace function public.cms_search_referral_leads(p_search text,p_stage text,p_page integer,p_due boolean,p_filters jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
  accents constant text:='áàâãäéèêëíìîïóòôõöúùûüç';
  plain constant text:='aaaaaeeeeiiiiooooouuuuc';
  term text:=translate(lower(nullif(left(btrim(p_search),150),'')),accents,plain);
  zone text:=translate(lower(nullif(left(btrim(p_filters->>'zone'),61),'')),accents,plain);
  unread_filter text:=coalesce(p_filters->>'unread','');
begin
  if not luzion_private.has_role('admin','super','commercial') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  with recursive categories(id) as (
    select id from public.cms_categories where id=p_filters->>'category'
    union all select c.id from public.cms_categories c join categories on c.parent_id=categories.id
  ), matches as materialized (
    select e.id,e.name,e.email,e.phone,e.company,e.product_id,e.source,e.status,e.created_at,e.assigned_to,e.follow_up,
      e.referral_reference,e.customer_id,e.referral_at,c.code,a.name as affiliate,e.estimated_value,
      e.location_zone,e.license_status,e.payment_preference,e.campaign_choice,e.qualification_summary,e.assigned_agent_name,
      (e.customer_reply_at is not null and coalesce((e.customer_reply_reads->>auth.uid()::text)::timestamptz,'-infinity'::timestamptz)<e.customer_reply_at) as has_unread_team_reply,
      (e.marta_reply_at is not null and coalesce((e.marta_reply_reads->>auth.uid()::text)::timestamptz,'-infinity'::timestamptz)<e.marta_reply_at) as has_unread_marta_reply,
      ((e.customer_reply_at is not null and coalesce((e.customer_reply_reads->>auth.uid()::text)::timestamptz,'-infinity'::timestamptz)<e.customer_reply_at) or
       (e.marta_reply_at is not null and coalesce((e.marta_reply_reads->>auth.uid()::text)::timestamptz,'-infinity'::timestamptz)<e.marta_reply_at)) as has_unread_customer_reply,
      e.customer_reply_at,e.marta_reply_at
    from public.cms_enquiries e left join public.cms_referral_codes c on c.id=e.referral_code_id
    left join public.cms_affiliates a on a.id=c.affiliate_id left join public.cms_products p on p.id=e.product_id
    where luzion_private.has_role('admin','super','commercial')
      and (p_stage is null or e.status=p_stage)
      and (not coalesce(p_due,false) or (e.follow_up<=(now() at time zone 'Europe/Lisbon')::date and e.status not in ('lost','won')))
      and (unread_filter not in ('1','true','marta','team') or
        (unread_filter='marta' and e.marta_reply_at is not null and coalesce((e.marta_reply_reads->>auth.uid()::text)::timestamptz,'-infinity'::timestamptz)<e.marta_reply_at) or
        (unread_filter='team' and e.customer_reply_at is not null and coalesce((e.customer_reply_reads->>auth.uid()::text)::timestamptz,'-infinity'::timestamptz)<e.customer_reply_at) or
        (unread_filter in ('1','true') and ((e.customer_reply_at is not null and coalesce((e.customer_reply_reads->>auth.uid()::text)::timestamptz,'-infinity'::timestamptz)<e.customer_reply_at) or
          (e.marta_reply_at is not null and coalesce((e.marta_reply_reads->>auth.uid()::text)::timestamptz,'-infinity'::timestamptz)<e.marta_reply_at))))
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

create or replace function public.cms_mark_customer_reply_read(p_enquiry uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from public.cms_enquiries e where e.id=p_enquiry
    and luzion_private.has_role('super','admin','commercial')) then
    raise exception 'Acesso recusado' using errcode='42501';
  end if;
  update public.cms_enquiries set
    customer_reply_reads=case when customer_reply_at is not null and
      coalesce((customer_reply_reads->>auth.uid()::text)::timestamptz,'-infinity'::timestamptz)<customer_reply_at
      then jsonb_set(coalesce(customer_reply_reads,'{}'::jsonb),array[auth.uid()::text],to_jsonb(now()::text),true)
      else coalesce(customer_reply_reads,'{}'::jsonb) end,
    marta_reply_reads=case when marta_reply_at is not null and
      coalesce((marta_reply_reads->>auth.uid()::text)::timestamptz,'-infinity'::timestamptz)<marta_reply_at
      then jsonb_set(coalesce(marta_reply_reads,'{}'::jsonb),array[auth.uid()::text],to_jsonb(now()::text),true)
      else coalesce(marta_reply_reads,'{}'::jsonb) end
    where id=p_enquiry;
end $$;

create or replace function public.cms_customer_reply_notifications()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if not luzion_private.has_role('admin','super','commercial') then
    raise exception 'Acesso recusado' using errcode='42501';
  end if;
  with unread as materialized (
    select e.id,e.name,e.phone,e.location_zone,e.customer_reply_at as reply_at,'team'::text as reply_kind
    from public.cms_enquiries e where e.customer_reply_at is not null
      and coalesce((e.customer_reply_reads->>auth.uid()::text)::timestamptz,'-infinity'::timestamptz)<e.customer_reply_at
      and luzion_private.has_role('admin','super','commercial')
    union all
    select e.id,e.name,e.phone,e.location_zone,e.marta_reply_at as reply_at,'marta'::text as reply_kind
    from public.cms_enquiries e where e.marta_reply_at is not null
      and coalesce((e.marta_reply_reads->>auth.uid()::text)::timestamptz,'-infinity'::timestamptz)<e.marta_reply_at
      and luzion_private.has_role('admin','super','commercial')
  )
  select jsonb_build_object('total',(select count(*) from unread),
    'martaTotal',(select count(*) from unread where reply_kind='marta'),
    'teamTotal',(select count(*) from unread where reply_kind='team'),
    'items',coalesce((select jsonb_agg(item order by reply_at desc,id)
      from (select * from unread order by reply_at desc,id limit 20) item),'[]'::jsonb)) into result;
  return result;
end $$;

-- Read-only RPC separate from the existing RPC used to authorize replies and interventions.
create or replace function luzion_private.shared_conversation_status(p_enquiry uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not exists(select 1 from public.cms_enquiries e where e.id=p_enquiry
    and luzion_private.has_role('super','admin','commercial')) then
    raise exception 'Acesso recusado' using errcode='42501';
  end if;
  return coalesce((select jsonb_build_object('paused',operator_taken_over_at is not null,'followUp',handoff_at is not null,'phone',phone_number,'channel','whatsapp',
      'lastActor',e.last_actor,'lastResponder',e.last_responder,'conversationState',e.conversation_state,
      'replyWindowOpen',coalesce(luzion_private.operator_window_ends(w.phone_number)>now(),false),
      'replyWindowEndsAt',luzion_private.operator_window_ends(w.phone_number))
    from public.luzion_whatsapp_leads w join public.cms_enquiries e on e.id=w.crm_enquiry_id where w.crm_enquiry_id=p_enquiry order by w.updated_at desc limit 1),
    (select jsonb_build_object('paused',operator_taken_over_at is not null,'followUp',true,'channel','web',
      'lastActor',e.last_actor,'lastResponder',e.last_responder,'conversationState',e.conversation_state)
    from public.luzion_web_chat_sessions w join public.cms_enquiries e on e.id=w.crm_enquiry_id where w.crm_enquiry_id=p_enquiry and w.expires_at>now() order by w.expires_at desc limit 1)) || jsonb_build_object('canOperate',exists(select 1 from public.cms_enquiries e where e.id=p_enquiry and
      (luzion_private.has_role('super','admin') or (luzion_private.has_role('commercial') and e.assigned_to=auth.uid()))));
end $$;
revoke all on function luzion_private.shared_conversation_status(uuid) from public,anon;
grant execute on function luzion_private.shared_conversation_status(uuid) to authenticated;
create or replace function public.cms_shared_conversation_status(p_enquiry uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
  select luzion_private.shared_conversation_status(p_enquiry)
$$;
revoke all on function public.cms_shared_conversation_status(uuid) from public,anon;
grant execute on function public.cms_shared_conversation_status(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
