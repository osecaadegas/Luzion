begin;
create function public.cms_account_directory()
returns table(user_id uuid,email text,display_name text,role text,enabled boolean,
  joined_at timestamptz,requested boolean,email_confirmed boolean)
language plpgsql stable security definer set search_path='' as $$
begin
  if not luzion_private.has_role('super','admin') then
    raise exception 'Acesso recusado.' using errcode='42501';
  end if;
  return query select a.id,a.email::text,
    coalesce(s.display_name,left(coalesce(a.raw_user_meta_data->>'full_name',a.raw_user_meta_data->>'name'),120)),
    s.role,coalesce(s.enabled,false),a.created_at,r.user_id is not null,a.email_confirmed_at is not null
    from auth.users a left join public.cms_users s on s.user_id=a.id
    left join luzion_private.staff_access_requests r on r.user_id=a.id
    where a.last_sign_in_at is not null or s.user_id is not null or r.user_id is not null
    order by a.created_at desc nulls last,a.id;
end $$;
revoke all on function public.cms_account_directory() from public,anon;
grant execute on function public.cms_account_directory() to authenticated;
commit;
