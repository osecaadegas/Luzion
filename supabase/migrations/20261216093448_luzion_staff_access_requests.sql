begin;
create table luzion_private.staff_access_requests (
  user_id uuid primary key references auth.users(id) on delete cascade,
  requested_at timestamptz not null default now()
);
alter table luzion_private.staff_access_requests enable row level security;
create function public.cms_request_staff_access() returns void
language sql security definer set search_path='' as $$
  insert into luzion_private.staff_access_requests(user_id)
  select a.id from auth.users a where a.id=auth.uid() and a.email_confirmed_at is not null
    and not exists(select from public.cms_users s where s.user_id=a.id)
  on conflict do nothing
$$;
create function public.cms_staff_pending_access()
returns table(user_id uuid,email text,display_name text,role text,enabled boolean)
language plpgsql stable security definer set search_path='' as $$
begin
  if not luzion_private.has_role('super','admin') then
    raise exception 'Acesso recusado.' using errcode='42501';
  end if;
  return query select a.id,a.email::text,
    left(coalesce(a.raw_user_meta_data->>'full_name',a.raw_user_meta_data->>'name'),120),null::text,false
    from luzion_private.staff_access_requests r join auth.users a on a.id=r.user_id
    where a.email_confirmed_at is not null and not exists(select from public.cms_users s where s.user_id=a.id)
    order by r.requested_at desc;
end $$;
revoke all on function public.cms_request_staff_access(),public.cms_staff_pending_access() from public,anon;
grant execute on function public.cms_request_staff_access(),public.cms_staff_pending_access() to authenticated;
commit;
