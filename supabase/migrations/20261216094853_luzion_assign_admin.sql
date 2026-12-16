create or replace function public.cms_set_staff_access(p_account text,p_role text,p_enabled boolean,p_name text) returns void
language plpgsql security definer set search_path='' as $$
declare account uuid; is_super boolean:=luzion_private.has_role('super');
begin
  if not (is_super or luzion_private.has_role('admin')) or
    (not is_super and p_role not in ('admin','commercial','editor','analyst')) then
    raise exception 'Acesso recusado.' using errcode='42501';
  end if;
  if btrim(p_account) ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    select id into account from auth.users where id=btrim(p_account)::uuid;
  else
    select id into account from auth.users where lower(email)=lower(btrim(p_account)) and email_confirmed_at is not null;
  end if;
  if account is null then raise exception 'A conta deve estar registada. Para pesquisa por email, confirme primeiro o endereço.'; end if;
  if p_role='admin' and not is_super and not exists(
    select 1 from auth.users where id=account and email_confirmed_at is not null
  ) then raise exception 'Confirme primeiro o endereço de email da conta.' using errcode='42501'; end if;
  insert into public.cms_users(user_id,role,enabled,display_name) values(account,p_role,p_enabled,nullif(btrim(p_name),''))
  on conflict(user_id) do update set role=excluded.role,enabled=excluded.enabled,display_name=excluded.display_name
  where is_super or cms_users.role in ('commercial','editor','analyst');
  if not found then raise exception 'Apenas um superadministrador pode alterar este papel.' using errcode='42501'; end if;
end $$;
