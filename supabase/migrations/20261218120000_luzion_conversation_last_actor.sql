begin;

alter table public.cms_enquiries
  add column if not exists last_actor text,
  add column if not exists last_responder text,
  add column if not exists conversation_state text;

create or replace function public.cms_refresh_conversation_last_actor(p_enquiry uuid)
returns void language plpgsql security definer set search_path='' as $$
declare latest record; actor text; responder text; paused boolean:=false; state text;
begin
  with events as (
    select wm.received_at at time zone 'UTC' as happened_at,
      case when wm.direction='inbound' then 'cliente' else 'marta' end as actor,
      null::text as actor_name
      from public.luzion_whatsapp_messages wm
      join public.luzion_whatsapp_leads wl on wl.phone_number=wm.phone_number
      where wl.crm_enquiry_id=p_enquiry
    union all
    select coalesce(orw.sent_at,now()) at time zone 'UTC', 'comercial',
      coalesce(cu.display_name, 'Comercial')
      from public.cms_operator_replies orw
      left join public.cms_users cu on cu.user_id=orw.operator_id
      where orw.enquiry_id=p_enquiry and orw.sent_at is not null
    union all
    select (h->>'at')::timestamptz, case when h->>'role'='user' then 'cliente' else 'marta' end, null::text
      from public.luzion_web_chat_sessions ws
      join public.cms_enquiries ce on ce.id=ws.crm_enquiry_id
      cross join lateral jsonb_array_elements(ws.history) h
      where ce.id=p_enquiry and h ? 'at'
  )
  select * into latest from events order by happened_at desc nulls last limit 1;
  if latest.actor is null then return; end if;
  actor:=latest.actor;
  responder:=case when actor='comercial' then coalesce(latest.actor_name,'Comercial') else actor end;
  paused:=actor='comercial';
  state:=case when paused then 'Aguardar resposta do cliente' else null end;
  update public.cms_enquiries set last_actor=actor,last_responder=responder,conversation_state=state where id=p_enquiry;
  if paused then
    update public.luzion_whatsapp_leads set operator_taken_over_at=coalesce(operator_taken_over_at,now()) where crm_enquiry_id=p_enquiry;
    update public.luzion_web_chat_sessions set operator_taken_over_at=coalesce(operator_taken_over_at,now()) where crm_enquiry_id=p_enquiry and expires_at>now();
  end if;
end $$;

create or replace function public.cms_refresh_conversation_last_actor_trigger()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform public.cms_refresh_conversation_last_actor(new.enquiry_id);
  return new;
end $$;

drop trigger if exists cms_operator_last_actor on public.cms_operator_replies;
create trigger cms_operator_last_actor after insert or update of sent_at on public.cms_operator_replies
for each row when (new.sent_at is not null) execute function public.cms_refresh_conversation_last_actor_trigger();

-- Repair all existing conversations where an operator message is newer than Marta's.
do $$ declare item record; begin
  for item in select distinct enquiry_id from public.cms_operator_replies where sent_at is not null
  loop perform public.cms_refresh_conversation_last_actor(item.enquiry_id); end loop;
end $$;

create or replace function public.cms_whatsapp_conversation_status(p_enquiry uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists(select 1 from public.cms_enquiries e where e.id=p_enquiry
    and (luzion_private.has_role('super','admin') or (luzion_private.has_role('commercial') and e.assigned_to=auth.uid()))) then
    raise exception 'Acesso recusado' using errcode='42501';
  end if;
  return coalesce((select jsonb_build_object('paused',operator_taken_over_at is not null,'followUp',handoff_at is not null,'phone',phone_number,'channel','whatsapp',
      'lastActor',e.last_actor,'lastResponder',e.last_responder,'conversationState',e.conversation_state)
    from public.luzion_whatsapp_leads w join public.cms_enquiries e on e.id=w.crm_enquiry_id where w.crm_enquiry_id=p_enquiry order by w.updated_at desc limit 1),
    (select jsonb_build_object('paused',operator_taken_over_at is not null,'followUp',true,'channel','web',
      'lastActor',e.last_actor,'lastResponder',e.last_responder,'conversationState',e.conversation_state)
    from public.luzion_web_chat_sessions w join public.cms_enquiries e on e.id=w.crm_enquiry_id where w.crm_enquiry_id=p_enquiry and w.expires_at>now() order by w.expires_at desc limit 1));
end $$;

commit;
