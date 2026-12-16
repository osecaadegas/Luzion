begin;
create table public.cms_operator_replies (
  id uuid primary key,
  enquiry_id uuid not null references public.cms_enquiries(id) on delete cascade,
  operator_id uuid references auth.users(id) on delete set null,
  phone text not null,
  body text not null check (char_length(body) between 1 and 2000),
  sent_at timestamptz,
  external_id text
);
create index cms_operator_replies_history on public.cms_operator_replies(enquiry_id,phone,sent_at desc) where sent_at is not null;
alter table public.cms_operator_replies enable row level security;
revoke all on public.cms_operator_replies from public,anon,authenticated;
grant select,insert,update,delete on public.cms_operator_replies to service_role;
create function public.cms_claim_operator_reply(p_id uuid,p_enquiry uuid,p_user uuid,p_phone text,p_body text) returns text
language plpgsql set search_path='' as $$
begin
  if exists(select 1 from public.cms_operator_replies where id=p_id and enquiry_id=p_enquiry
    and operator_id=p_user and body=p_body and sent_at is not null) then return 'sent'; end if;
  perform 1 from public.luzion_whatsapp_leads where phone_number=p_phone and crm_enquiry_id=p_enquiry
    and operator_taken_over_at is not null for update;
  if not found or not exists(select 1 from public.luzion_whatsapp_messages where phone_number=p_phone
    and direction='inbound' and received_at>now()-interval '24 hours') then return 'closed'; end if;
  insert into public.cms_operator_replies(id,enquiry_id,operator_id,phone,body)
    values(p_id,p_enquiry,p_user,p_phone,p_body) on conflict(id) do nothing;
  if found then return 'claimed'; end if;
  return 'pending';
end $$;
revoke all on function public.cms_claim_operator_reply(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.cms_claim_operator_reply(uuid,uuid,uuid,text,text) to service_role;
commit;
