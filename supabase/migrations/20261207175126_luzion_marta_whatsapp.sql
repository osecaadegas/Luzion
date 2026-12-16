begin;

alter table public.luzion_whatsapp_leads
  add column chat_context jsonb not null default '{}'::jsonb
  check (jsonb_typeof(chat_context) = 'object');

create index luzion_whatsapp_replied_history_idx
  on public.luzion_whatsapp_messages (phone_number, replied_at desc)
  where replied_at is not null;

create or replace function public.luzion_whatsapp_complete_reply(p_phone text,p_inbound text,p_outbound text,p_reply text,
  p_name text,p_customer_time timestamptz,p_result jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.luzion_whatsapp_leads where phone_number=p_phone for update;
  update public.luzion_whatsapp_messages set replied_at=now(),processing_started_at=null
    where phone_number=p_phone and direction='inbound' and message_id=p_inbound and replied_at is null;
  if not found then return; end if;
  insert into public.luzion_whatsapp_messages(message_id,phone_number,direction,body,received_at,replied_at)
    values(p_outbound,p_phone,'outbound',p_reply,now(),now()) on conflict (message_id) do nothing;
  update public.luzion_whatsapp_leads set
    customer_name=coalesce(nullif(left(btrim(p_name),120),''),customer_name),
    status=coalesce(p_result->>'status',status),
    model_interest=coalesce(p_result->>'model_interest',model_interest),
    purchase_timing=coalesce(p_result->>'purchase_timing',purchase_timing),
    wants_quote=coalesce((p_result->>'wants_quote')::boolean,wants_quote),
    wants_test_drive=coalesce((p_result->>'wants_test_drive')::boolean,wants_test_drive),
    ready_to_buy=coalesce((p_result->>'ready_to_buy')::boolean,ready_to_buy),
    summary=coalesce(p_result->>'summary',summary),
    chat_context=case when jsonb_typeof(p_result->'chat_context')='object' then p_result->'chat_context' else chat_context end,
    handoff_at=case when p_result->>'handoff'='true' then coalesce(handoff_at,now()) else handoff_at end,
    last_customer_message_at=greatest(last_customer_message_at,p_customer_time),updated_at=now()
    where phone_number=p_phone;
end $$;

create or replace function public.cms_resume_whatsapp_assistant(p_enquiry uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists(select 1 from public.cms_enquiries e where e.id=p_enquiry and
    (luzion_private.has_role('super','admin') or (luzion_private.has_role('commercial') and e.assigned_to=auth.uid()))) then
    raise exception 'Acesso recusado' using errcode='42501';
  end if;
  update public.luzion_whatsapp_leads set handoff_at=null,automation_resumed_at=now(),status='information',wants_quote=false,
    wants_test_drive=false,ready_to_buy=false,model_interest=null,purchase_timing=null,summary='',chat_context='{}'::jsonb,updated_at=now()
    where crm_enquiry_id=p_enquiry and handoff_at is not null;
  if not found then raise exception 'O assistente já está disponível para esta conversa.'; end if;
end $$;

commit;
