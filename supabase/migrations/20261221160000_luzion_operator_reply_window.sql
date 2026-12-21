begin;

create or replace function luzion_private.operator_phone_key(p_phone text) returns text
language sql immutable set search_path='' as $$
  select case when digits ~ '^9[0-9]{8}$' then '351'||digits else digits end
  from (select luzion_private.whatsapp_phone_digits(p_phone) as digits) p
$$;
revoke all on function luzion_private.operator_phone_key(text) from public,anon,authenticated;
grant execute on function luzion_private.operator_phone_key(text) to service_role;

create index if not exists luzion_whatsapp_operator_window_idx
  on public.luzion_whatsapp_messages(luzion_private.operator_phone_key(phone_number),received_at desc)
  where direction='inbound';

create or replace function luzion_private.operator_window_ends(p_phone text) returns timestamptz
language sql stable set search_path='' as $$
  select max(received_at)+interval '24 hours' from public.luzion_whatsapp_messages
  where direction='inbound' and received_at<=now()
    and luzion_private.operator_phone_key(phone_number)=luzion_private.operator_phone_key(p_phone)
    and luzion_private.operator_phone_key(p_phone)<>''
$$;
revoke all on function luzion_private.operator_window_ends(text) from public,anon,authenticated;
grant execute on function luzion_private.operator_window_ends(text) to service_role;

-- Only the trusted server may claim a send; retain the row lock and request ID.
create or replace function public.cms_claim_operator_reply(p_id uuid,p_enquiry uuid,p_user uuid,p_phone text,p_body text) returns text
language plpgsql set search_path='' as $$
begin
  if exists(select 1 from public.cms_operator_replies where id=p_id and enquiry_id=p_enquiry
    and operator_id=p_user and body=p_body and sent_at is not null) then return 'sent'; end if;
  perform 1 from public.luzion_whatsapp_leads where crm_enquiry_id=p_enquiry
    and luzion_private.operator_phone_key(phone_number)=luzion_private.operator_phone_key(p_phone)
    and luzion_private.operator_phone_key(p_phone)<>'' and operator_taken_over_at is not null
    order by updated_at desc limit 1 for update;
  if not found then return 'not_assumed'; end if;
  if coalesce(luzion_private.operator_window_ends(p_phone)<=now(),true) then return 'window_expired'; end if;
  insert into public.cms_operator_replies(id,enquiry_id,operator_id,phone,body)
    values(p_id,p_enquiry,p_user,luzion_private.operator_phone_key(p_phone),p_body) on conflict(id) do nothing;
  if found then return 'claimed'; end if;
  return 'pending';
end $$;
revoke all on function public.cms_claim_operator_reply(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.cms_claim_operator_reply(uuid,uuid,uuid,text,text) to service_role;

create or replace function public.cms_whatsapp_conversation_status(p_enquiry uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not exists(select 1 from public.cms_enquiries e where e.id=p_enquiry
    and (luzion_private.has_role('super','admin') or (luzion_private.has_role('commercial') and e.assigned_to=auth.uid()))) then
    raise exception 'Acesso recusado' using errcode='42501';
  end if;
  return coalesce((select jsonb_build_object('paused',operator_taken_over_at is not null,'followUp',handoff_at is not null,'phone',phone_number,'channel','whatsapp',
      'lastActor',e.last_actor,'lastResponder',e.last_responder,'conversationState',e.conversation_state,
      'replyWindowOpen',coalesce(luzion_private.operator_window_ends(w.phone_number)>now(),false),
      'replyWindowEndsAt',luzion_private.operator_window_ends(w.phone_number))
    from public.luzion_whatsapp_leads w join public.cms_enquiries e on e.id=w.crm_enquiry_id where w.crm_enquiry_id=p_enquiry order by w.updated_at desc limit 1),
    (select jsonb_build_object('paused',operator_taken_over_at is not null,'followUp',true,'channel','web',
      'lastActor',e.last_actor,'lastResponder',e.last_responder,'conversationState',e.conversation_state)
    from public.luzion_web_chat_sessions w join public.cms_enquiries e on e.id=w.crm_enquiry_id where w.crm_enquiry_id=p_enquiry and w.expires_at>now() order by w.expires_at desc limit 1));
end $$;
commit;
