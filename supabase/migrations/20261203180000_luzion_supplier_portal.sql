begin;

create table public.cms_supplier_accounts (
  supplier_id uuid not null references public.cms_partners on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  email text not null,
  primary key (supplier_id,user_id)
);
create index cms_supplier_accounts_user on public.cms_supplier_accounts(user_id,supplier_id);

create table public.cms_supplier_order_files (
  order_id uuid primary key references public.cms_purchase_orders on delete cascade,
  path text not null unique,
  filename text not null check (filename ~ '^[A-Za-z0-9_-]+[.]xlsx$'),
  published_at timestamptz not null default now()
);

alter table public.cms_supplier_accounts enable row level security;
alter table public.cms_supplier_order_files enable row level security;
revoke all on public.cms_supplier_accounts, public.cms_supplier_order_files from public,anon,authenticated;
grant select on public.cms_supplier_accounts, public.cms_supplier_order_files to authenticated;

create policy supplier_accounts_admin on public.cms_supplier_accounts for select to authenticated
  using ((select luzion_private.has_role('super','admin')));
create policy supplier_order_files_admin on public.cms_supplier_order_files for select to authenticated
  using ((select luzion_private.has_role('super','admin')));

create trigger supplier_accounts_audit after insert or update or delete on public.cms_supplier_accounts
  for each row execute function luzion_private.audit_change();
create trigger supplier_order_files_audit after insert or update or delete on public.cms_supplier_order_files
  for each row execute function luzion_private.audit_change();

create function public.cms_set_staff_access(p_account text,p_role text,p_enabled boolean,p_name text) returns void
language plpgsql security definer set search_path='' as $$
declare account uuid; is_super boolean:=luzion_private.has_role('super');
begin
  if not (is_super or luzion_private.has_role('admin')) or
    (not is_super and p_role not in ('commercial','editor','analyst')) then
    raise exception 'Acesso recusado.' using errcode='42501';
  end if;
  if btrim(p_account) ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    select id into account from auth.users where id=btrim(p_account)::uuid;
  else
    select id into account from auth.users where lower(email)=lower(btrim(p_account)) and email_confirmed_at is not null;
  end if;
  if account is null then raise exception 'A conta deve estar registada. Para pesquisa por email, confirme primeiro o endereço.'; end if;
  insert into public.cms_users(user_id,role,enabled,display_name) values(account,p_role,p_enabled,nullif(btrim(p_name),''))
  on conflict(user_id) do update set role=excluded.role,enabled=excluded.enabled,display_name=excluded.display_name
  where is_super or cms_users.role in ('commercial','editor','analyst');
  if not found then raise exception 'Apenas um superadministrador pode alterar este papel.' using errcode='42501'; end if;
end $$;

create function public.cms_set_supplier_access(p_supplier uuid,p_email text,p_enabled boolean) returns void
language plpgsql security definer set search_path='' as $$
declare account uuid; address text:=lower(btrim(p_email));
begin
  if not coalesce(luzion_private.has_role('super','admin'),false) then
    raise exception 'Acesso recusado.' using errcode='42501';
  end if;
  if not exists(select 1 from public.cms_partners where id=p_supplier and kind='supplier') then
    raise exception 'Fornecedor indisponível.';
  end if;
  if p_enabled is true then
    select id into account from auth.users where lower(email)=address and email_confirmed_at is not null;
    if account is null then raise exception 'Peça ao fornecedor que entre primeiro com este email no portal e confirme o endereço.'; end if;
    insert into public.cms_supplier_accounts(supplier_id,user_id,email) values(p_supplier,account,address)
    on conflict(supplier_id,user_id) do update set email=excluded.email;
  else
    delete from public.cms_supplier_accounts where supplier_id=p_supplier and email=address;
  end if;
end $$;

create function luzion_private.supplier_account(p_supplier uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from public.cms_supplier_accounts a
    join auth.users u on u.id=a.user_id and u.email_confirmed_at is not null and lower(u.email)=a.email
    join public.cms_partners s on s.id=a.supplier_id and s.kind='supplier'
    where a.user_id=(select auth.uid()) and a.supplier_id=p_supplier and s.private_data->'active' is distinct from 'false'::jsonb
  )
$$;
revoke all on function luzion_private.supplier_account(uuid) from public,anon,authenticated;

create function public.cms_supplier_portal() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'enabled',exists(select 1 from public.cms_supplier_accounts a
      where a.user_id=(select auth.uid()) and luzion_private.supplier_account(a.supplier_id)),
    'orders',coalesce((select jsonb_agg(x order by x.order_date desc,x.number desc) from (
      select o.number,o.order_date,o.status,f.path,f.filename
      from public.cms_supplier_order_files f join public.cms_purchase_orders o on o.id=f.order_id
      where o.status not in ('draft','pending_approval','cancelled') and luzion_private.supplier_account(o.supplier_id)
    ) x),'[]'::jsonb))
$$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('luzion-supplier-orders','luzion-supplier-orders',false,52428800,
  array['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);

create function luzion_private.supplier_order_file_allowed(p_path text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.cms_supplier_order_files f
    join public.cms_purchase_orders o on o.id=f.order_id where f.path=p_path
      and o.status not in ('draft','pending_approval','cancelled') and luzion_private.supplier_account(o.supplier_id))
$$;
revoke all on function luzion_private.supplier_order_file_allowed(text) from public,anon;
grant execute on function luzion_private.supplier_order_file_allowed(text) to authenticated;

create policy supplier_order_file_read on storage.objects for select to authenticated using (
  bucket_id='luzion-supplier-orders' and ((select luzion_private.has_role('super','admin')) or luzion_private.supplier_order_file_allowed(name))
);
create policy supplier_order_file_upload on storage.objects for insert to authenticated with check (
  bucket_id='luzion-supplier-orders' and (select luzion_private.has_role('super','admin'))
);
create policy supplier_order_file_cleanup on storage.objects for delete to authenticated using (
  bucket_id='luzion-supplier-orders' and (select luzion_private.has_role('super','admin'))
  and not exists(select 1 from public.cms_supplier_order_files f where f.path=name)
);

create function public.cms_publish_supplier_order(p_order uuid,p_version integer,p_path text,p_filename text) returns text
language plpgsql security definer set search_path='' as $$
declare current_order public.cms_purchase_orders%rowtype; previous_path text;
begin
  if not coalesce(luzion_private.has_role('super','admin'),false) then
    raise exception 'Acesso recusado.' using errcode='42501';
  end if;
  select * into current_order from public.cms_purchase_orders where id=p_order for update;
  if not found or current_order.version is distinct from p_version then
    raise exception 'Reabra a encomenda antes de alterar a partilha.';
  end if;
  select path into previous_path from public.cms_supplier_order_files where order_id=p_order;
  if p_path is null then
    delete from public.cms_supplier_order_files where order_id=p_order;
  else
    if current_order.status in ('draft','pending_approval','cancelled') then
      raise exception 'A encomenda precisa de estar pronta a enviar para publicar o Excel.';
    end if;
    if p_path !~ ('^'||p_order||'/'||p_version||'/[0-9a-f-]{36}[.]xlsx$')
      or not exists(select 1 from storage.objects where bucket_id='luzion-supplier-orders' and name=p_path) then
      raise exception 'Ficheiro Excel indisponível.';
    end if;
    insert into public.cms_supplier_order_files(order_id,path,filename) values(p_order,p_path,p_filename)
    on conflict(order_id) do update set path=excluded.path,filename=excluded.filename,published_at=now();
  end if;
  return previous_path;
end $$;

revoke all on function public.cms_set_staff_access(text,text,boolean,text),public.cms_set_supplier_access(uuid,text,boolean),public.cms_supplier_portal(),
  public.cms_publish_supplier_order(uuid,integer,text,text) from public,anon;
grant execute on function public.cms_set_staff_access(text,text,boolean,text),public.cms_set_supplier_access(uuid,text,boolean),public.cms_supplier_portal(),
  public.cms_publish_supplier_order(uuid,integer,text,text) to authenticated;

commit;
