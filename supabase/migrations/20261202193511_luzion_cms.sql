begin;
create schema if not exists luzion_private;
revoke all on schema luzion_private from public;
grant usage on schema luzion_private to anon, authenticated;

create table public.cms_users (
  user_id uuid primary key references auth.users on delete cascade,
  role text not null check (role in ('super','admin','commercial','editor')),
  enabled boolean not null default true
);
create function luzion_private.has_role(variadic roles text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.cms_users where user_id = auth.uid() and enabled and role = any(roles))
$$;
revoke all on function luzion_private.has_role(text[]) from public;
grant execute on function luzion_private.has_role(text[]) to anon, authenticated;

create table public.cms_categories (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9-]{0,99}$'),
  parent_id text references public.cms_categories on delete restrict,
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 100),
  name text not null check (length(btrim(name)) between 1 and 150),
  status text not null default 'draft' check (status in ('draft','published','archived')),
  display_order integer not null default 0,
  navigation boolean not null default true,
  homepage boolean not null default false,
  template_id text references public.cms_categories on delete restrict,
  data jsonb not null default '{}' check (jsonb_typeof(data) = 'object'),
  unique nulls not distinct (parent_id, slug)
);
create function luzion_private.valid_category() returns trigger language plpgsql
set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(5270781);
  if exists (
    with recursive parents(id, parent_id) as (
      select id, parent_id from public.cms_categories where id = new.parent_id
      union select c.id, c.parent_id from public.cms_categories c join parents p on p.parent_id = c.id
    ) select 1 from parents where id = new.id
  ) then raise exception 'Uma categoria não pode ser ascendente de si própria'; end if;
  if new.parent_id is null and new.slug in ('admin','assets','produtos','contactos','empresas','sobre-nos','assistencia','calculadora-poupanca','politica-privacidade','politica-cookies','termos-utilizacao','legalidades') then
    raise exception 'Endereço reservado';
  end if;
  return new;
end $$;
create trigger cms_category_validate before insert or update on public.cms_categories
for each row execute function luzion_private.valid_category();

create table public.cms_products (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9-]{0,99}$'),
  category_id text not null references public.cms_categories on delete restrict,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 100),
  name text not null check (length(btrim(name)) between 1 and 150),
  model text,
  sku text unique,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  price_mode text not null default 'request' check (price_mode in ('fixed','from','promotion','request','unavailable')),
  price numeric(12,2) check (price >= 0),
  promotional_price numeric(12,2) check (promotional_price >= 0 and promotional_price < price),
  vat_included boolean,
  stock_quantity integer check (stock_quantity >= 0),
  availability text,
  featured boolean not null default false,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  data jsonb not null default '{}' check (jsonb_typeof(data) = 'object'),
  check (price_mode not in ('fixed','from','promotion') or price is not null),
  check (price_mode <> 'promotion' or promotional_price is not null),
  check (status <> 'published' or length(btrim(coalesce(data->>'shortDescription',''))) > 0)
);
create index cms_products_category_status on public.cms_products (category_id,status,display_order,id);
create function luzion_private.touch_product() returns trigger language plpgsql
set search_path = '' as $$ begin new.updated_at := now(); return new; end $$;
create trigger cms_product_touch before update on public.cms_products for each row execute function luzion_private.touch_product();

create table public.cms_specifications (
  category_id text not null references public.cms_categories on delete restrict,
  key text not null check (key ~ '^[a-zA-Z][a-zA-Z0-9_]{0,79}$'),
  label text not null,
  group_name text not null default 'Características',
  value_type text not null default 'text' check (value_type in ('text','integer','decimal','boolean','choice','range','multiple')),
  unit text,
  choices text[] not null default '{}',
  display_order integer not null default 0,
  required boolean not null default false,
  filterable boolean not null default false,
  comparable boolean not null default true,
  card boolean not null default false,
  primary key (category_id,key)
);
create table public.cms_media (
  id uuid primary key default gen_random_uuid(),
  original_path text not null unique,
  display_path text not null unique,
  thumbnail_path text not null unique,
  alt text not null check (length(btrim(alt)) between 1 and 250),
  created_at timestamptz not null default now()
);
create table public.cms_pages (
  id text primary key,
  title text not null,
  published jsonb not null default '{}',
  draft jsonb not null default '{}'
);
create table public.cms_settings (
  id text primary key,
  data jsonb not null default '{}'
);
create table public.cms_partners (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('supplier','finance')),
  name text not null,
  private_data jsonb not null default '{}'
);
create table public.cms_enquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null check(length(name) between 2 and 150),
  email text not null check(length(email) between 3 and 254 and position('@' in email)>1),
  phone text check(length(phone)<=80),
  company text check(length(company)<=150),
  product_id text references public.cms_products on delete set null,
  source text not null check(length(source)<=500),
  message text not null check(length(message) between 2 and 5000),
  assigned_to uuid references public.cms_users on delete set null,
  status text not null default 'new' check(status in ('new','contacted','qualified','proposal','finance','negotiation','won','lost')),
  notes text not null default '',
  follow_up date,
  created_at timestamptz not null default now()
);
create index cms_enquiries_assigned on public.cms_enquiries(assigned_to,created_at desc);
create table public.cms_audit (
  id bigint generated always as identity primary key,
  actor uuid,
  entity text not null,
  operation text not null,
  previous jsonb,
  current jsonb,
  created_at timestamptz not null default now()
);
create function luzion_private.audit_change() returns trigger language plpgsql security definer
set search_path = '' as $$
begin
  insert into public.cms_audit(actor,entity,operation,previous,current)
  values(auth.uid(),tg_table_name,tg_op,case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return null;
end $$;
revoke all on function luzion_private.audit_change() from public;

do $$
declare t text;
begin
  foreach t in array array['cms_users','cms_categories','cms_products','cms_specifications','cms_media','cms_pages','cms_settings','cms_partners','cms_enquiries','cms_audit'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
    if t <> 'cms_audit' then
      execute format('grant insert, update on public.%I to authenticated',t);
    end if;
    if t not in ('cms_audit','cms_enquiries') then
      execute format('create trigger cms_audit_change after insert or update or delete on public.%I for each row execute function luzion_private.audit_change()',t);
    end if;
  end loop;
  foreach t in array array['cms_categories','cms_products','cms_specifications','cms_media','cms_pages','cms_partners'] loop
    execute format('create policy cms_admin_write on public.%I for all to authenticated using (luzion_private.has_role(''super'',''admin'')) with check (luzion_private.has_role(''super'',''admin''))',t);
  end loop;
end $$;

create function luzion_private.category_visible(category_key text) returns boolean
language sql stable security definer set search_path = '' as $$
  with recursive ancestry(id,parent_id,status) as (
    select id,parent_id,status from public.cms_categories where id = category_key
    union select c.id,c.parent_id,c.status from public.cms_categories c join ancestry a on a.parent_id=c.id
  )
  select coalesce(bool_and(status='published') and bool_or(parent_id is null),false) from ancestry
$$;
revoke all on function luzion_private.category_visible(text) from public;
grant execute on function luzion_private.category_visible(text) to anon, authenticated;

grant select on public.cms_categories,public.cms_products,public.cms_specifications,public.cms_settings to anon;
create policy cms_category_read on public.cms_categories for select using (
  (status='published' and luzion_private.category_visible(id)) or luzion_private.has_role('editor','commercial')
);
create policy cms_product_read on public.cms_products for select using (
  (status='published' and luzion_private.category_visible(category_id)) or luzion_private.has_role('editor','commercial')
);
create policy cms_spec_read on public.cms_specifications for select using (
  luzion_private.category_visible(category_id) or luzion_private.has_role('editor','commercial')
);
create policy cms_media_editor on public.cms_media for select to authenticated using (luzion_private.has_role('editor'));
create policy cms_media_add on public.cms_media for insert to authenticated with check (luzion_private.has_role('editor'));
create policy cms_members on public.cms_users for select to authenticated using (user_id = auth.uid() or luzion_private.has_role('super','admin'));
create policy cms_member_admin on public.cms_users for all to authenticated using (luzion_private.has_role('super')) with check (luzion_private.has_role('super'));
create policy cms_audit_admin on public.cms_audit for select to authenticated using (luzion_private.has_role('super'));
create policy cms_settings_read on public.cms_settings for select using (id='business' or luzion_private.has_role('super'));
create policy cms_settings_write on public.cms_settings for all to authenticated using (luzion_private.has_role('super')) with check (luzion_private.has_role('super'));
create policy cms_enquiry_read on public.cms_enquiries for select to authenticated using (
  luzion_private.has_role('super','admin') or (assigned_to=auth.uid() and luzion_private.has_role('commercial'))
);
create policy cms_enquiry_admin on public.cms_enquiries for update to authenticated using (luzion_private.has_role('super','admin')) with check (luzion_private.has_role('super','admin'));
revoke insert on public.cms_enquiries from authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values
 ('luzion-originals','luzion-originals',false,12000000,array['image/jpeg','image/png','image/webp']),
 ('luzion-derivatives','luzion-derivatives',false,3000000,array['image/webp'])
on conflict (id) do nothing;
create policy cms_storage_write on storage.objects for insert to authenticated
with check (bucket_id in ('luzion-originals','luzion-derivatives') and luzion_private.has_role('super','admin','editor'));
create policy cms_storage_staff_read on storage.objects for select to authenticated
using (bucket_id in ('luzion-originals','luzion-derivatives') and luzion_private.has_role('super','admin','editor'));
create policy cms_storage_published_read on storage.objects for select to anon, authenticated
using (bucket_id='luzion-derivatives' and exists (
  select 1 from public.cms_products p
  where p.status='published' and luzion_private.category_visible(p.category_id)
    and (p.data->'images') @> jsonb_build_array(jsonb_build_object('storagePath',storage.objects.name))
));
commit;
begin;
grant select(id,title,published) on public.cms_pages to anon;
create policy cms_pages_read on public.cms_pages for select using (true);
-- Draft content must not be readable by unapproved signed-in accounts.
revoke select on public.cms_pages from authenticated;
grant select(id,title,published) on public.cms_pages to authenticated;
create table public.cms_page_drafts (
  id text primary key references public.cms_pages on delete cascade,
  data jsonb not null default '{}'
);
alter table public.cms_page_drafts enable row level security;
revoke all on public.cms_page_drafts from public, anon, authenticated;
grant select,insert,update on public.cms_page_drafts to authenticated;
create policy cms_page_drafts_staff on public.cms_page_drafts for all to authenticated
using (luzion_private.has_role('super','admin','editor')) with check (luzion_private.has_role('super','admin','editor'));
create trigger cms_page_revision after update on public.cms_pages for each row execute function luzion_private.audit_change();
alter table public.cms_enquiries add column details jsonb not null default '{}';
grant select,insert on public.cms_enquiries to service_role;
commit;
create function public.cms_update_assigned_enquiry(enquiry_id uuid,new_status text,new_notes text,new_follow_up date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not luzion_private.has_role('commercial') or length(coalesce(new_notes,'')) > 10000 then
    raise exception 'Operação indisponível' using errcode='42501';
  end if;
  update public.cms_enquiries set status=new_status,notes=coalesce(new_notes,''),follow_up=new_follow_up
  where id=enquiry_id and assigned_to=auth.uid();
  if not found then raise exception 'Contacto indisponível' using errcode='42501'; end if;
end $$;
revoke all on function public.cms_update_assigned_enquiry(uuid,text,text,date) from public,anon;
grant execute on function public.cms_update_assigned_enquiry(uuid,text,text,date) to authenticated;
begin;
create function luzion_private.validate_specs() returns trigger
language plpgsql set search_path = '' as $$
declare definition record; field jsonb; template text;
begin
  if jsonb_typeof(coalesce(new.data->'specs','{}')) <> 'object' then raise exception 'Ficha técnica inválida'; end if;
  with recursive ancestry(id,parent_id,template_id,depth) as (
    select id,parent_id,template_id,0 from public.cms_categories where id=new.category_id
    union all select c.id,c.parent_id,c.template_id,a.depth+1 from public.cms_categories c join ancestry a on a.parent_id=c.id
  ) select coalesce((select template_id from ancestry where template_id is not null order by depth limit 1),
    (select id from ancestry where parent_id is null)) into template;
  for definition in select * from public.cms_specifications where category_id=template loop
    field := new.data->'specs'->definition.key;
    if field is null or field='null'::jsonb or field='""'::jsonb then
      if new.status='published' and definition.required then raise exception 'Especificação obrigatória: %',definition.label; end if;
      continue;
    end if;
    if definition.value_type='boolean' and jsonb_typeof(field) <> 'boolean' then raise exception 'Valor lógico inválido: %',definition.label;
    elsif definition.value_type in ('integer','decimal') then
      if jsonb_typeof(field)<>'number' then raise exception 'Valor numérico inválido: %',definition.label; end if;
      if definition.value_type='integer' and mod((field #>> '{}')::numeric,1)<>0 then raise exception 'Número inteiro obrigatório: %',definition.label; end if;
    elsif definition.value_type='text' and jsonb_typeof(field)<>'string' then raise exception 'Texto inválido: %',definition.label;
    elsif definition.value_type='choice' and not ((field #>> '{}')=any(definition.choices)) then raise exception 'Opção inválida: %',definition.label;
    elsif definition.value_type in ('range','multiple') then
      if jsonb_typeof(field)<>'array' then raise exception 'Lista inválida: %',definition.label; end if;
      if definition.value_type='range' then
        if jsonb_array_length(field)<>2 or jsonb_typeof(field->0)<>'number' or jsonb_typeof(field->1)<>'number' then
          raise exception 'Intervalo inválido: %',definition.label;
        end if;
        if (field->>0)::numeric>(field->>1)::numeric then raise exception 'Intervalo invertido: %',definition.label; end if;
      elsif exists(select 1 from jsonb_array_elements(field) v where jsonb_typeof(v)<>'string') then
        raise exception 'Lista de texto inválida: %',definition.label;
      end if;
    end if;
  end loop;
  return new;
end $$;
create trigger cms_product_specs before insert or update on public.cms_products for each row execute function luzion_private.validate_specs();

create function public.cms_save_editor_draft(product_key text, expected_update timestamptz, short_description text, full_description text, gallery jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not luzion_private.has_role('editor') or length(coalesce(short_description,''))>1000 or
     length(coalesce(full_description,''))>15000 or jsonb_typeof(gallery)<>'array' or jsonb_array_length(gallery)>30 then
    raise exception 'Dados de edição inválidos' using errcode='42501';
  end if;
  update public.cms_products set data=data || jsonb_build_object('shortDescription',short_description,'description',full_description,'images',gallery)
    where id=product_key and status='draft' and updated_at=expected_update;
  if not found then raise exception 'Rascunho indisponível ou alterado por outro colaborador'; end if;
end $$;
revoke all on function public.cms_save_editor_draft(text,timestamptz,text,text,jsonb) from public,anon;
grant execute on function public.cms_save_editor_draft(text,timestamptz,text,text,jsonb) to authenticated;

drop policy cms_storage_published_read on storage.objects;
create policy cms_storage_published_read on storage.objects for select to anon,authenticated
using (bucket_id='luzion-derivatives' and (
  exists (select 1 from public.cms_products p where p.status='published' and luzion_private.category_visible(p.category_id)
    and (p.data->'images' @> jsonb_build_array(jsonb_build_object('storagePath',storage.objects.name))
      or p.data->'images' @> jsonb_build_array(jsonb_build_object('thumbnailPath',storage.objects.name))))
  or exists(select 1 from public.cms_categories c where c.status='published' and luzion_private.category_visible(c.id) and c.data->>'imageStoragePath'=storage.objects.name)
));
commit;
