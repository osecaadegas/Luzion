begin;

create table public.luzion_web_chat_sessions (
  session_key text primary key check (session_key ~ '^[0-9a-f]{64}$'),
  revision integer not null check (revision > 0),
  last_turn uuid not null,
  history jsonb not null check (jsonb_typeof(history) = 'array' and jsonb_array_length(history) <= 12),
  answer jsonb not null check (jsonb_typeof(answer) = 'object'),
  expires_at timestamptz not null default now() + interval '24 hours'
);
create index luzion_web_chat_expiry on public.luzion_web_chat_sessions(expires_at);
alter table public.luzion_web_chat_sessions enable row level security;
revoke all on public.luzion_web_chat_sessions from public, anon, authenticated;
grant select, insert, update, delete on public.luzion_web_chat_sessions to service_role;

create function public.luzion_save_web_chat_turn(p_key text,p_revision integer,p_turn uuid,p_history jsonb,p_answer jsonb)
returns boolean language plpgsql set search_path = '' as $$
begin
  if p_revision=0 then
    delete from public.luzion_web_chat_sessions where session_key=p_key and expires_at<=now();
    delete from public.luzion_web_chat_sessions where session_key in (
      select session_key from public.luzion_web_chat_sessions where expires_at<=now()
      order by expires_at limit 50 for update skip locked
    );
    insert into public.luzion_web_chat_sessions(session_key,revision,last_turn,history,answer)
      values(p_key,1,p_turn,p_history,p_answer) on conflict(session_key) do nothing;
  else
    update public.luzion_web_chat_sessions set revision=p_revision+1,last_turn=p_turn,history=p_history,
      answer=p_answer,expires_at=now()+interval '24 hours' where session_key=p_key and revision=p_revision and expires_at>now();
  end if;
  return found;
end $$;
revoke all on function public.luzion_save_web_chat_turn(text,integer,uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.luzion_save_web_chat_turn(text,integer,uuid,jsonb,jsonb) to service_role;

alter table public.luzion_whatsapp_leads add column operator_taken_over_at timestamptz;

create function public.luzion_whatsapp_claim_reply(p_phone text,p_message text) returns text
language plpgsql security definer set search_path = '' as $$
declare taken_over timestamptz; cutoff timestamptz:=now()-interval '2 minutes';
begin
  select operator_taken_over_at into taken_over from public.luzion_whatsapp_leads where phone_number=p_phone for update;
  if not found or taken_over is not null then return 'done'; end if;
  if exists(select 1 from public.luzion_whatsapp_messages where phone_number=p_phone and message_id<>p_message
    and direction='inbound' and replied_at is null and processing_started_at>=cutoff) then return 'busy'; end if;
  update public.luzion_whatsapp_messages set processing_started_at=now()
    where phone_number=p_phone and message_id=p_message and direction='inbound' and replied_at is null
      and (processing_started_at is null or processing_started_at<cutoff);
  if found then return 'claimed'; end if;
  return 'done';
end $$;
revoke all on function public.luzion_whatsapp_claim_reply(text,text) from public,anon,authenticated;
grant execute on function public.luzion_whatsapp_claim_reply(text,text) to service_role;

create function public.cms_whatsapp_conversation_status(p_enquiry uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists(select 1 from public.cms_enquiries e where e.id=p_enquiry
    and (luzion_private.has_role('super','admin') or (luzion_private.has_role('commercial') and e.assigned_to=auth.uid()))) then
    raise exception 'Acesso recusado' using errcode='42501';
  end if;
  return (select jsonb_build_object('paused',operator_taken_over_at is not null,'followUp',handoff_at is not null,'phone',phone_number)
    from public.luzion_whatsapp_leads where crm_enquiry_id=p_enquiry order by updated_at desc limit 1);
end $$;

create function public.cms_take_over_whatsapp_conversation(p_enquiry uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.cms_whatsapp_conversation_status(p_enquiry);
  update public.luzion_whatsapp_leads set operator_taken_over_at=coalesce(operator_taken_over_at,now()),updated_at=now()
    where crm_enquiry_id=p_enquiry;
  if not found then raise exception 'Não há uma conversa WhatsApp ligada a este contacto.'; end if;
end $$;

create function public.cms_release_whatsapp_conversation(p_enquiry uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.cms_whatsapp_conversation_status(p_enquiry);
  update public.luzion_whatsapp_leads set operator_taken_over_at=null,automation_resumed_at=now(),updated_at=now()
    where crm_enquiry_id=p_enquiry and operator_taken_over_at is not null;
  if not found then raise exception 'O assistente já está disponível para esta conversa.'; end if;
end $$;

revoke all on function public.cms_whatsapp_conversation_status(uuid),public.cms_take_over_whatsapp_conversation(uuid),public.cms_release_whatsapp_conversation(uuid) from public,anon;
grant execute on function public.cms_whatsapp_conversation_status(uuid),public.cms_take_over_whatsapp_conversation(uuid),public.cms_release_whatsapp_conversation(uuid) to authenticated;

-- New contacts from ordinary conversations should not create a staff reminder.
create or replace function luzion_private.schedule_whatsapp_handoff() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.source='whatsapp' and new.details->>'whatsapp_assistant'='true' and new.follow_up is null then
    if tg_op='INSERT' and new.details ? 'tipo_pedido' then
      new.follow_up := (now() at time zone 'Europe/Lisbon')::date;
    elsif tg_op='UPDATE' and new.status='qualified' and old.status is distinct from new.status then
      new.follow_up := (now() at time zone 'Europe/Lisbon')::date;
    end if;
  end if;
  return new;
end $$;

create function luzion_private.remind_whatsapp_follow_up() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.handoff_at is null and new.handoff_at is not null and new.crm_enquiry_id is not null then
    update public.cms_enquiries set follow_up=(now() at time zone 'Europe/Lisbon')::date
      where id=new.crm_enquiry_id and follow_up is null and status not in ('won','lost');
  end if;
  return new;
end $$;
revoke all on function luzion_private.remind_whatsapp_follow_up() from public,anon,authenticated;
create trigger luzion_whatsapp_follow_up after update of handoff_at on public.luzion_whatsapp_leads
  for each row execute function luzion_private.remind_whatsapp_follow_up();

commit;
