begin;

alter table public.luzion_whatsapp_leads
  add column commercial_contact_pending jsonb
    check (commercial_contact_pending is null or jsonb_typeof(commercial_contact_pending) = 'object');

create table public.luzion_whatsapp_commercial_notifications (
  inbound_message_id text primary key references public.luzion_whatsapp_messages(message_id) on delete cascade,
  phone_number text not null references public.luzion_whatsapp_leads(phone_number) on delete cascade,
  recipient_phone text,
  confirmed_interest text not null check (length(confirmed_interest) between 1 and 140),
  confirmed_model text check (confirmed_model is null or length(confirmed_model) <= 100),
  summary text not null check (length(summary) <= 500),
  status text not null check (status in ('sending','sent','failed')),
  error_code text check (error_code is null or error_code in ('configuration_missing','crm_capture_failed','provider_delivery_failed','provider_message_id_missing')),
  provider_message_id text,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  check (recipient_phone is null or recipient_phone ~ '^[0-9]{7,15}$')
);

alter table public.luzion_whatsapp_commercial_notifications enable row level security;
revoke all on public.luzion_whatsapp_commercial_notifications from public, anon, authenticated;
grant all on public.luzion_whatsapp_commercial_notifications to service_role;

create function public.luzion_whatsapp_claim_commercial_notification(
  p_inbound text,p_phone text,p_recipient text,p_interest text,p_model text,p_summary text
) returns text
language plpgsql security definer set search_path = '' as $$
declare existing_status text;
begin
  if p_phone !~ '^[0-9]{7,15}$' or coalesce(length(btrim(p_interest)),0)=0
    or (p_recipient is not null and p_recipient !~ '^[0-9]{7,15}$') then
    raise exception 'Dados de encaminhamento inválidos.';
  end if;
  insert into public.luzion_whatsapp_commercial_notifications(
    inbound_message_id,phone_number,recipient_phone,confirmed_interest,confirmed_model,summary,status
  ) values (p_inbound,p_phone,p_recipient,left(btrim(p_interest),140),nullif(left(btrim(p_model),100),''),left(btrim(p_summary),500),'sending')
  on conflict (inbound_message_id) do nothing;
  if found then return 'claimed'; end if;
  select status into existing_status from public.luzion_whatsapp_commercial_notifications where inbound_message_id=p_inbound;
  return coalesce(existing_status,'failed');
end $$;

create function public.luzion_whatsapp_complete_commercial_notification(
  p_inbound text,p_status text,p_provider_message_id text,p_error_code text
) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_status not in ('sent','failed') or (p_status='sent' and nullif(btrim(p_provider_message_id),'') is null)
    or (p_status='failed' and p_error_code not in ('configuration_missing','crm_capture_failed','provider_delivery_failed','provider_message_id_missing')) then
    raise exception 'Resultado de notificação inválido.';
  end if;
  update public.luzion_whatsapp_commercial_notifications set status=p_status,
    provider_message_id=case when p_status='sent' then p_provider_message_id else null end,
    error_code=case when p_status='failed' then p_error_code else null end,completed_at=now()
    where inbound_message_id=p_inbound and status='sending';
  return found;
end $$;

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
    commercial_contact_pending=case when p_result ? 'commercial_contact_pending'
      then case when jsonb_typeof(p_result->'commercial_contact_pending')='object' then p_result->'commercial_contact_pending' else null end
      else commercial_contact_pending end,
    handoff_at=case when p_result->>'handoff'='true' then coalesce(handoff_at,now()) else handoff_at end,
    last_customer_message_at=greatest(last_customer_message_at,p_customer_time),updated_at=now()
    where phone_number=p_phone;
end $$;

revoke all on function public.luzion_whatsapp_claim_commercial_notification(text,text,text,text,text,text),
  public.luzion_whatsapp_complete_commercial_notification(text,text,text,text) from public,anon,authenticated;
grant execute on function public.luzion_whatsapp_claim_commercial_notification(text,text,text,text,text,text),
  public.luzion_whatsapp_complete_commercial_notification(text,text,text,text) to service_role;

commit;
