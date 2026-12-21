-- Keep permission predicates intact while supporting older enquiry schemas.
begin;
create or replace function luzion_private.shared_conversation_status(p_enquiry uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not exists(select 1 from public.cms_enquiries e where e.id=p_enquiry
    and luzion_private.has_role('super','admin','commercial')) then
    raise exception 'Acesso recusado' using errcode='42501';
  end if;
  return coalesce((select jsonb_build_object('paused',operator_taken_over_at is not null,'followUp',handoff_at is not null,'phone',phone_number,'channel','whatsapp',
      'lastActor',(to_jsonb(e)->>'last_actor'),'lastResponder',(to_jsonb(e)->>'last_responder'),'conversationState',(to_jsonb(e)->>'conversation_state'),
      'replyWindowOpen',coalesce(luzion_private.operator_window_ends(w.phone_number)>now(),false),
      'replyWindowEndsAt',luzion_private.operator_window_ends(w.phone_number))
    from public.luzion_whatsapp_leads w join public.cms_enquiries e on e.id=w.crm_enquiry_id where w.crm_enquiry_id=p_enquiry order by w.updated_at desc limit 1),
    (select jsonb_build_object('paused',operator_taken_over_at is not null,'followUp',true,'channel','web',
      'lastActor',(to_jsonb(e)->>'last_actor'),'lastResponder',(to_jsonb(e)->>'last_responder'),'conversationState',(to_jsonb(e)->>'conversation_state'))
    from public.luzion_web_chat_sessions w join public.cms_enquiries e on e.id=w.crm_enquiry_id where w.crm_enquiry_id=p_enquiry and w.expires_at>now() order by w.expires_at desc limit 1)) || jsonb_build_object('canOperate',exists(select 1 from public.cms_enquiries e where e.id=p_enquiry and
      (luzion_private.has_role('super','admin') or (luzion_private.has_role('commercial') and e.assigned_to=auth.uid()))));
end $$;

-- Only optional display metadata changes here. Ownership authorization is unchanged.
create or replace function public.cms_whatsapp_conversation_status(p_enquiry uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not exists(select 1 from public.cms_enquiries e where e.id=p_enquiry
    and (luzion_private.has_role('super','admin') or (luzion_private.has_role('commercial') and e.assigned_to=auth.uid()))) then
    raise exception 'Acesso recusado' using errcode='42501';
  end if;
  return coalesce((select jsonb_build_object('paused',operator_taken_over_at is not null,'followUp',handoff_at is not null,'phone',phone_number,'channel','whatsapp',
      'lastActor',(to_jsonb(e)->>'last_actor'),'lastResponder',(to_jsonb(e)->>'last_responder'),'conversationState',(to_jsonb(e)->>'conversation_state'),
      'replyWindowOpen',coalesce(luzion_private.operator_window_ends(w.phone_number)>now(),false),
      'replyWindowEndsAt',luzion_private.operator_window_ends(w.phone_number))
    from public.luzion_whatsapp_leads w join public.cms_enquiries e on e.id=w.crm_enquiry_id where w.crm_enquiry_id=p_enquiry order by w.updated_at desc limit 1),
    (select jsonb_build_object('paused',operator_taken_over_at is not null,'followUp',true,'channel','web',
      'lastActor',(to_jsonb(e)->>'last_actor'),'lastResponder',(to_jsonb(e)->>'last_responder'),'conversationState',(to_jsonb(e)->>'conversation_state'))
    from public.luzion_web_chat_sessions w join public.cms_enquiries e on e.id=w.crm_enquiry_id where w.crm_enquiry_id=p_enquiry and w.expires_at>now() order by w.expires_at desc limit 1));
end $$;
notify pgrst,'reload schema';
commit;
