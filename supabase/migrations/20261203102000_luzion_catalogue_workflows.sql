begin;

create table public.cms_product_redirects (
  slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug)<=100),
  product_id text not null references public.cms_products on delete cascade
);
alter table public.cms_product_redirects enable row level security;
revoke all on public.cms_product_redirects from public,anon,authenticated;
grant select on public.cms_product_redirects to anon,authenticated;
create policy cms_public_redirect on public.cms_product_redirects for select
  using (exists(select 1 from public.cms_products p where p.id=product_id
    and p.status='published' and luzion_private.category_visible(p.category_id)));

create function luzion_private.remember_product_slug() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op='UPDATE' and old.slug=new.slug then return new; end if;
  perform pg_advisory_xact_lock(52670321);
  if exists(select 1 from public.cms_product_redirects where slug=new.slug and product_id<>new.id) then
    raise exception 'Este endereço pertence ao histórico de outro produto.';
  end if;
  if tg_op='UPDATE' then
    delete from public.cms_product_redirects where slug=new.slug and product_id=new.id;
    insert into public.cms_product_redirects(slug,product_id) values(old.slug,old.id);
  end if;
  return new;
end $$;
revoke all on function luzion_private.remember_product_slug() from public;
create trigger cms_remember_slug before insert or update of slug on public.cms_products
  for each row execute function luzion_private.remember_product_slug();

create function public.cms_remove_draft(p_id text,p_updated_at timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  perform 1 from public.cms_products where id=p_id and updated_at=p_updated_at and status='draft' for update;
  if not found then raise exception 'Só é possível eliminar um rascunho atual.'; end if;
  if exists(select 1 from public.cms_enquiries where product_id=p_id)
    or exists(select 1 from public.cms_stock_history where product_id=p_id)
    or exists(select 1 from public.cms_sales where product_id=p_id)
    or exists(select 1 from public.cms_reservations where product_id=p_id)
    or exists(select 1 from public.cms_analytics_events where product_id=p_id)
    or exists(select 1 from public.cms_product_redirects where product_id=p_id)
    or exists(select 1 from public.cms_audit where entity='cms_products' and
      ((current->>'id'=p_id and current->>'status'='published') or (previous->>'id'=p_id and previous->>'status'='published'))) then
    raise exception 'O produto tem histórico comercial ou de publicação. Arquive-o para preservar esse histórico.';
  end if;
  delete from public.cms_products where id=p_id;
end $$;
revoke all on function public.cms_remove_draft(text,timestamptz) from public,anon;
grant execute on function public.cms_remove_draft(text,timestamptz) to authenticated;

create function public.cms_find_products(p_search text,p_category text,p_status text,p_stock text,p_sort text,p_page integer)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with recursive tree(id,parents) as (
    select id,array[id] from public.cms_categories where id=p_category
    union all
    select c.id,t.parents || c.id from public.cms_categories c join tree t on c.parent_id=t.id where not c.id=any(t.parents)
  ), matches as (
    select p.* from public.cms_products p
    where (p_category is null or p.category_id in (select id from tree))
      and (p_status is null or p.status=p_status)
      and (p_stock is null or (p_stock='available' and p.stock_quantity>0)
        or (p_stock='empty' and p.stock_quantity=0) or (p_stock='unknown' and p.stock_quantity is null))
      and (nullif(btrim(p_search),'') is null or strpos(lower(concat_ws(' ',p.name,p.model,p.sku)),lower(left(btrim(p_search),150)))>0)
  ), ranked as (
    select matches.*,row_number() over(order by case when p_sort='updated_at' then updated_at end desc,
      case when p_sort='price' then case when price_mode='promotion' then promotional_price
        when price_mode in ('fixed','from') then price end end nulls last,name,id) as position
    from matches
  ), page as (
    select * from ranked order by position limit 20 offset (greatest(0,least(p_page,100000))::bigint*20)
  )
  select jsonb_build_object('total',(select count(*) from matches),
    'items',coalesce((select jsonb_agg(to_jsonb(page)-'position' order by position) from page),'[]'))
  where luzion_private.has_role('admin','super','editor','commercial')
$$;
revoke all on function public.cms_find_products(text,text,text,text,text,integer) from public,anon;
grant execute on function public.cms_find_products(text,text,text,text,text,integer) to authenticated;

create function public.cms_catalogue_metrics(p_products text[] default '{}',p_categories text[] default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb; since timestamptz:=now()-interval '30 days';
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  if cardinality(p_products)>50 or cardinality(p_categories)>50 then raise exception 'Demasiados produtos ou categorias.'; end if;
  with products as (
    select p.id,(select count(*) from public.cms_analytics_events e where e.product_id=p.id and e.event='product_view' and e.occurred_at>=since) as views,
      (select count(*) from public.cms_enquiries l where l.product_id=p.id and l.created_at>=since) as leads
    from public.cms_products p where p.id=any(p_products)
  ), categories as (
    select c.id,(select count(*) from public.cms_analytics_events e where e.category_id=c.id and e.event='category_view' and e.occurred_at>=since) as views,
      (select count(*) from public.cms_enquiries l join public.cms_products p on p.id=l.product_id
        where p.category_id=c.id and l.created_at>=since) as leads,
      (select count(*) from public.cms_products p where p.category_id=c.id) as products
    from public.cms_categories c where c.id=any(p_categories)
  )
  select jsonb_build_object('products',coalesce((select jsonb_agg(products) from products),'[]'),
    'categories',coalesce((select jsonb_agg(categories) from categories),'[]')) into result;
  return result;
end $$;
revoke all on function public.cms_catalogue_metrics(text[],text[]) from public,anon;
grant execute on function public.cms_catalogue_metrics(text[],text[]) to authenticated;

create function public.cms_reorder_categories(p_ids text[]) returns void
language plpgsql security invoker set search_path = '' as $$
declare sibling_parent text; expected integer;
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  if coalesce(cardinality(p_ids),0) not between 1 and 200 then raise exception 'Lista de categorias inválida.'; end if;
  perform pg_advisory_xact_lock(5270781);
  select parent_id into sibling_parent from public.cms_categories where id=p_ids[1];
  if not found then raise exception 'Categoria indisponível.'; end if;
  select count(*) into expected from public.cms_categories where parent_id is not distinct from sibling_parent;
  if expected<>cardinality(p_ids) or expected<>(select count(*) from public.cms_categories
    where id=any(p_ids) and parent_id is not distinct from sibling_parent) then raise exception 'A lista de categorias mudou. Volte a abrir a página.'; end if;
  update public.cms_categories c set display_order=(x.position-1)*10
    from unnest(p_ids) with ordinality as x(id,position) where c.id=x.id;
end $$;
revoke all on function public.cms_reorder_categories(text[]) from public,anon;
grant execute on function public.cms_reorder_categories(text[]) to authenticated;

create function public.cms_save_product_form(p_data jsonb,p_expected timestamptz,p_cost numeric) returns text
language plpgsql security invoker set search_path = '' as $$
declare item public.cms_products;
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  item:=jsonb_populate_record(null::public.cms_products,p_data);
  if p_expected is null then
    insert into public.cms_products(id,category_id,slug,name,model,sku,status,price_mode,price,promotional_price,vat_included,stock_quantity,
      availability,featured,display_order,data)
    values(item.id,item.category_id,item.slug,item.name,item.model,item.sku,item.status,item.price_mode,item.price,item.promotional_price,
      item.vat_included,item.stock_quantity,item.availability,item.featured,item.display_order,item.data);
  else
    update public.cms_products set category_id=item.category_id,slug=item.slug,name=item.name,model=item.model,sku=item.sku,status=item.status,
      price_mode=item.price_mode,price=item.price,promotional_price=item.promotional_price,vat_included=item.vat_included,
      stock_quantity=item.stock_quantity,availability=item.availability,featured=item.featured,display_order=item.display_order,data=item.data
      where id=item.id and updated_at=p_expected;
    if not found then raise exception 'O produto foi alterado. Volte a abrir a ficha.'; end if;
  end if;
  if p_cost is not null or exists(select 1 from public.cms_product_operations where product_id=item.id) then
    insert into public.cms_product_operations(product_id,unit_cost) values(item.id,p_cost)
      on conflict (product_id) do update set unit_cost=excluded.unit_cost;
  end if;
  return item.id;
end $$;
revoke all on function public.cms_save_product_form(jsonb,timestamptz,numeric) from public,anon;
grant execute on function public.cms_save_product_form(jsonb,timestamptz,numeric) to authenticated;

create policy cms_business_manager on public.cms_settings for update to authenticated
  using (id='business' and (select luzion_private.has_role('admin')))
  with check (id='business' and (select luzion_private.has_role('admin')));
create policy cms_storage_page_hero_read on storage.objects for select to anon,authenticated
  using (bucket_id='luzion-derivatives' and exists(
    select 1 from public.cms_pages where published->>'heroImageStorage'=storage.objects.name
  ));
alter table public.cms_categories add constraint cms_category_new_reserved_routes
  check (parent_id is not null or slug not in ('api','media','robots','sitemap')) not valid;

commit;
