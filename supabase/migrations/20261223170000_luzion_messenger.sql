begin;
alter table public.cms_enquiries add column if not exists messenger_page_id text;
alter table public.cms_enquiries add column if not exists messenger_sender_id text;
alter table public.cms_enquiries drop constraint if exists cms_enquiry_contact_required;
alter table public.cms_enquiries add constraint cms_enquiry_contact_required check(email is not null or length(btrim(coalesce(phone,'')))>=5 or coalesce((source='messenger' and messenger_page_id ~ '^[0-9]{5,32}$' and messenger_sender_id ~ '^[0-9]{5,32}$'),false));
alter table public.cms_enquiries drop constraint if exists cms_enquiries_qualification_source_check;
alter table public.cms_enquiries add constraint cms_enquiries_qualification_source_check check(qualification_source in ('web','whatsapp','messenger'));
create unique index if not exists cms_enquiries_messenger_identity on public.cms_enquiries(messenger_page_id,messenger_sender_id) where messenger_page_id is not null and messenger_sender_id is not null;
create table public.luzion_messenger_conversations(
 page_id text not null check(page_id ~ '^[0-9]{5,32}$'),sender_id text not null check(sender_id ~ '^[0-9]{5,32}$'),
 enquiry_id uuid not null unique references public.cms_enquiries(id) on delete cascade,
 chat_context jsonb not null default '{}',last_customer_at timestamptz not null,
 paused_at timestamptz,handoff_at timestamptz,processing_message text,processing_at timestamptz,
 primary key(page_id,sender_id)
);
create table public.luzion_messenger_messages(
 page_id text not null,sender_id text not null,message_id text not null check(length(message_id) between 1 and 512),
 direction text not null check(direction in ('inbound','operator')),body text not null check(length(body)<=4000),
 received_at timestamptz not null,created_at timestamptz not null default clock_timestamp(),
 state text not null default 'received' check(state in ('received','generating','sending','sent','ignored','failed')),
 reply_body text,external_id text,sent_at timestamptz,
 primary key(page_id,message_id),foreign key(page_id,sender_id) references public.luzion_messenger_conversations(page_id,sender_id) on delete cascade
);
create index messenger_history on public.luzion_messenger_messages(page_id,sender_id,created_at desc);
alter table public.luzion_messenger_conversations enable row level security;
alter table public.luzion_messenger_messages enable row level security;
revoke all on public.luzion_messenger_conversations,public.luzion_messenger_messages from public,anon,authenticated;
grant all on public.luzion_messenger_conversations,public.luzion_messenger_messages to service_role;

create function public.luzion_messenger_receive(p_page text,p_sender text,p_mid text,p_body text,p_at timestamptz) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare c public.luzion_messenger_conversations; m public.luzion_messenger_messages; e uuid;
begin
 if p_at<now()-interval '10 minutes' or p_at>now()+interval '2 minutes' then return jsonb_build_object('state','stale');end if;
 perform pg_advisory_xact_lock(hashtextextended(p_page||':'||p_sender,0));
 select * into c from public.luzion_messenger_conversations where page_id=p_page and sender_id=p_sender for update;
 if not found then
  insert into public.cms_enquiries(name,source,message,messenger_page_id,messenger_sender_id,qualification_source,details)
   values('Cliente Messenger','messenger',left(case when length(p_body)>=2 then p_body else '[Mensagem Messenger]' end,4000),p_page,p_sender,'messenger',jsonb_build_object('channel','messenger')) returning id into e;
  insert into public.luzion_messenger_conversations(page_id,sender_id,enquiry_id,last_customer_at) values(p_page,p_sender,e,p_at) returning * into c;
 end if;
 insert into public.luzion_messenger_messages(page_id,sender_id,message_id,direction,body,received_at) values(p_page,p_sender,p_mid,'inbound',left(p_body,4000),p_at) on conflict do nothing;
 select * into m from public.luzion_messenger_messages where page_id=p_page and message_id=p_mid;
 if m.sender_id<>p_sender then return jsonb_build_object('state','duplicate');end if;
 update public.cms_enquiries set customer_reply_at=greatest(customer_reply_at,p_at) where id=c.enquiry_id;
 update public.luzion_messenger_conversations set last_customer_at=greatest(last_customer_at,p_at) where page_id=p_page and sender_id=p_sender;
 if c.paused_at is not null then
  update public.luzion_messenger_messages set state='ignored' where page_id=p_page and message_id=p_mid and state in ('received','generating');
  return jsonb_build_object('state','paused','enquiryId',c.enquiry_id);end if;
 if m.state in ('sending','sent','ignored','failed') then return jsonb_build_object('state','duplicate');end if;
 if c.processing_message is not null and c.processing_at>now()-interval '2 minutes' then return jsonb_build_object('state','busy');end if;
 update public.luzion_messenger_conversations set processing_message=p_mid,processing_at=now() where page_id=p_page and sender_id=p_sender;
 update public.luzion_messenger_messages set state='generating' where page_id=p_page and message_id=p_mid;
 return jsonb_build_object('state','claimed','enquiryId',c.enquiry_id,'context',c.chat_context);
end $$;

create function public.luzion_messenger_begin_send(p_page text,p_sender text,p_mid text,p_body text,p_context jsonb,p_handoff boolean default false) returns boolean
language plpgsql security invoker set search_path='' as $$
declare c public.luzion_messenger_conversations; at timestamptz;
begin
 select * into c from public.luzion_messenger_conversations where page_id=p_page and sender_id=p_sender for update;
 if not found or c.paused_at is not null or c.processing_message is distinct from p_mid or c.last_customer_at<now()-interval '24 hours' then return false;end if;
 select created_at into at from public.luzion_messenger_messages where page_id=p_page and message_id=p_mid and state='generating';
 if at is null then return false;end if;
 if exists(select 1 from public.luzion_messenger_messages where page_id=p_page and sender_id=p_sender and direction='inbound' and created_at>at) then
  update public.luzion_messenger_messages set state='ignored' where page_id=p_page and message_id=p_mid;
  update public.luzion_messenger_conversations set processing_message=null,processing_at=null where page_id=p_page and sender_id=p_sender;
  return false;
 end if;
 update public.luzion_messenger_messages set state='sending',reply_body=left(p_body,2000) where page_id=p_page and message_id=p_mid;
 update public.luzion_messenger_conversations set chat_context=p_context,handoff_at=case when p_handoff then now() else handoff_at end,
   paused_at=case when p_handoff then now() else paused_at end where page_id=p_page and sender_id=p_sender;
 return true;
end $$;
create function public.luzion_messenger_finish(p_page text,p_sender text,p_mid text,p_external text,p_success boolean) returns void
language plpgsql security invoker set search_path='' as $$
begin
 update public.luzion_messenger_messages set state=case when p_success then 'sent' else 'failed' end,external_id=p_external,sent_at=case when p_success then now() end where page_id=p_page and message_id=p_mid and state='sending';
 update public.luzion_messenger_conversations set processing_message=null,processing_at=null,paused_at=case when not p_success then now() else paused_at end where page_id=p_page and sender_id=p_sender and processing_message=p_mid;
 if p_success then update public.cms_enquiries set marta_reply_at=now() where id=(select enquiry_id from public.luzion_messenger_conversations where page_id=p_page and sender_id=p_sender);end if;
end $$;
create function public.luzion_messenger_retry_generation(p_page text,p_sender text,p_mid text) returns void
language plpgsql security invoker set search_path='' as $$
begin
 update public.luzion_messenger_messages set state='received' where page_id=p_page and message_id=p_mid and state='generating';
 update public.luzion_messenger_conversations set processing_message=null,processing_at=null where page_id=p_page and sender_id=p_sender and processing_message=p_mid and not exists(select 1 from public.luzion_messenger_messages where page_id=p_page and message_id=p_mid and state='sending');
end $$;
create function public.luzion_messenger_echo(p_page text,p_sender text,p_mid text,p_body text,p_at timestamptz) returns void
language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from public.luzion_messenger_conversations where page_id=p_page and sender_id=p_sender for update;
 if not found then return;end if;
 if exists(select 1 from public.luzion_messenger_messages where page_id=p_page and external_id=p_mid) then return;end if;
 insert into public.luzion_messenger_messages(page_id,sender_id,message_id,direction,body,received_at,state) values(p_page,p_sender,p_mid,'operator',left(p_body,4000),p_at,'ignored') on conflict do nothing;
 update public.luzion_messenger_messages set state='ignored' where page_id=p_page and sender_id=p_sender and state='generating';
 update public.luzion_messenger_conversations set paused_at=now(),processing_message=null,processing_at=null where page_id=p_page and sender_id=p_sender;
end $$;

create function luzion_private.messenger_conversation_status(p_enquiry uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not luzion_private.has_role('super','admin','commercial') then raise exception 'Acesso recusado' using errcode='42501';end if;
 return (select jsonb_build_object('channel','messenger','paused',c.paused_at is not null,'followUp',c.handoff_at is not null,
 'canOperate',luzion_private.has_role('super','admin') or coalesce(e.assigned_to=auth.uid(),false),'replyWindowOpen',c.last_customer_at>now()-interval '24 hours','replyWindowEndsAt',c.last_customer_at+interval '24 hours')
 from public.luzion_messenger_conversations c join public.cms_enquiries e on e.id=c.enquiry_id where c.enquiry_id=p_enquiry);
end $$;
create or replace function public.cms_shared_conversation_status(p_enquiry uuid) returns jsonb
language sql stable security invoker set search_path='' as $$select coalesce(luzion_private.messenger_conversation_status(p_enquiry),luzion_private.shared_conversation_status(p_enquiry))$$;
create function public.cms_set_messenger_paused(p_enquiry uuid,p_paused boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not coalesce((luzion_private.messenger_conversation_status(p_enquiry)->>'canOperate')::boolean,false) then raise exception 'Acesso recusado' using errcode='42501';end if;
 if p_paused then update public.luzion_messenger_messages set state='ignored' where state='generating' and (page_id,sender_id)=(select page_id,sender_id from public.luzion_messenger_conversations where enquiry_id=p_enquiry);end if;
 update public.luzion_messenger_conversations set paused_at=case when p_paused then now() end,processing_message=case when p_paused then null else processing_message end,processing_at=case when p_paused then null else processing_at end where enquiry_id=p_enquiry;
end $$;
revoke all on function luzion_private.messenger_conversation_status(uuid) from public,anon;
grant execute on function luzion_private.messenger_conversation_status(uuid) to authenticated;
revoke all on function public.cms_set_messenger_paused(uuid,boolean) from public,anon;
grant execute on function public.cms_set_messenger_paused(uuid,boolean) to authenticated;
revoke all on function public.luzion_messenger_receive(text,text,text,text,timestamptz),public.luzion_messenger_begin_send(text,text,text,text,jsonb,boolean),public.luzion_messenger_finish(text,text,text,text,boolean),public.luzion_messenger_retry_generation(text,text,text),public.luzion_messenger_echo(text,text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.luzion_messenger_receive(text,text,text,text,timestamptz),public.luzion_messenger_begin_send(text,text,text,text,jsonb,boolean),public.luzion_messenger_finish(text,text,text,text,boolean),public.luzion_messenger_retry_generation(text,text,text),public.luzion_messenger_echo(text,text,text,text,timestamptz) to service_role;
create function public.luzion_messenger_operator_reserve(p_enquiry uuid,p_user uuid,p_mid text,p_body text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare c public.luzion_messenger_conversations;
begin
 select * into c from public.luzion_messenger_conversations where enquiry_id=p_enquiry for update;
 if not found or c.paused_at is null or not exists(select 1 from public.cms_users u join public.cms_enquiries e on e.id=p_enquiry where u.user_id=p_user and u.enabled and (u.role in ('admin','super') or (u.role='commercial' and e.assigned_to=p_user))) then return jsonb_build_object('state','denied');end if;
 if c.last_customer_at<=now()-interval '24 hours' then return jsonb_build_object('state','expired');end if;
 insert into public.luzion_messenger_messages(page_id,sender_id,message_id,direction,body,received_at,state) values(c.page_id,c.sender_id,p_mid,'operator',p_body,now(),'sending') on conflict do nothing;
 if not found then return jsonb_build_object('state','duplicate');end if;
 return jsonb_build_object('state','claimed','page',c.page_id,'sender',c.sender_id);
end $$;
create function public.luzion_messenger_operator_finish(p_page text,p_mid text,p_external text,p_success boolean) returns void
language plpgsql security invoker set search_path='' as $$
begin
 update public.luzion_messenger_messages set state=case when p_success then 'sent' else 'failed' end,external_id=p_external,sent_at=case when p_success then now() end where page_id=p_page and message_id=p_mid and direction='operator' and state='sending';
end $$;
revoke all on function public.luzion_messenger_operator_reserve(uuid,uuid,text,text),public.luzion_messenger_operator_finish(text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.luzion_messenger_operator_reserve(uuid,uuid,text,text),public.luzion_messenger_operator_finish(text,text,text,boolean) to service_role;
commit;
