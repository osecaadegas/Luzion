begin;

-- Auth emails are private. Only staff who can manage access may see this directory.
create function public.cms_staff_directory()
returns table(user_id uuid,email text,display_name text,role text,enabled boolean)
language plpgsql stable security definer set search_path='' as $$
begin
  if not exists (
    select 1 from public.cms_users actor
    where actor.user_id=auth.uid() and actor.enabled and actor.role in ('super','admin')
  ) then
    raise exception 'Acesso recusado.' using errcode='42501';
  end if;
  return query
    select staff.user_id,account.email::text,staff.display_name,staff.role,staff.enabled
    from public.cms_users staff
    left join auth.users account on account.id=staff.user_id
    order by coalesce(account.email,staff.display_name,staff.user_id::text);
end $$;

revoke all on function public.cms_staff_directory() from public,anon;
grant execute on function public.cms_staff_directory() to authenticated;

commit;
