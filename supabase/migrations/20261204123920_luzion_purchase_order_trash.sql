begin;

alter table public.cms_purchase_orders add column deleted_at timestamptz
  check(deleted_at is null or status in ('draft','cancelled'));
create index cms_purchase_orders_deleted on public.cms_purchase_orders(created_at desc,id) where deleted_at is not null;

create function luzion_private.guard_deleted_purchase_order()
returns trigger language plpgsql set search_path='' as $$
begin
  if old.deleted_at is not null and new.deleted_at is not null then
    raise exception 'Restaure a encomenda antes de a alterar.';
  end if;
  return new;
end $$;
revoke all on function luzion_private.guard_deleted_purchase_order() from public,anon,authenticated;
create trigger procurement_guard_deleted_order before update on public.cms_purchase_orders
  for each row execute function luzion_private.guard_deleted_purchase_order();

create function luzion_private.set_purchase_order_deleted(p_id uuid,p_version integer,p_deleted boolean)
returns void language plpgsql security definer set search_path='' as $$
declare current_order public.cms_purchase_orders%rowtype;
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  select * into current_order from public.cms_purchase_orders where id=p_id for update;
  if not found or current_order.version is distinct from p_version then
    raise exception 'A encomenda foi atualizada. Volte a abrir a lista antes de continuar.';
  end if;
  if p_deleted is null or current_order.status not in ('draft','cancelled') then
    raise exception 'Só é possível eliminar ou restaurar rascunhos e encomendas canceladas.';
  end if;
  if p_deleted=(current_order.deleted_at is not null) then return; end if;
  update public.cms_purchase_orders set deleted_at=case when p_deleted then now() end,
    updated_at=now(),version=version+1 where id=p_id;
  insert into public.cms_purchase_order_history(order_id,actor,action,old_status,new_status)
    values(p_id,auth.uid(),case when p_deleted then 'deleted' else 'restored' end,current_order.status,current_order.status);
end $$;
revoke all on function luzion_private.set_purchase_order_deleted(uuid,integer,boolean) from public,anon;
grant execute on function luzion_private.set_purchase_order_deleted(uuid,integer,boolean) to authenticated;

create function public.cms_set_purchase_order_deleted(p_id uuid,p_version integer,p_deleted boolean)
returns void language sql security invoker set search_path='' as $$
  select luzion_private.set_purchase_order_deleted(p_id,p_version,p_deleted)
$$;
revoke all on function public.cms_set_purchase_order_deleted(uuid,integer,boolean) from public,anon;
grant execute on function public.cms_set_purchase_order_deleted(uuid,integer,boolean) to authenticated;

create or replace function public.cms_procurement_report(p_from date,p_to date,p_supplier uuid default null)
returns jsonb language sql stable security invoker set search_path='' as $$
  with orders as materialized (
    select * from public.cms_purchase_orders
    where deleted_at is null and luzion_private.has_role('super','admin') and order_date between p_from and p_to
      and (p_supplier is null or supplier_id=p_supplier)
  ), items as materialized (
    select o.status,o.currency,o.supplier_id,o.order_date,i.model_id,i.quantity,i.unit_price,i.snapshot
    from orders o join public.cms_purchase_order_items i on i.order_id=o.id where i.quantity>0
  ), invoice as (
    select o.id,o.currency,o.discount,o.shipping,o.expenses, bool_and(i.unit_price is not null) as all_priced,
      sum(i.quantity*i.unit_price) as subtotal
    from orders o join public.cms_purchase_order_items i on i.order_id=o.id and i.quantity>0
    where o.status in ('confirmed','deposit','production','ready_shipping','shipped','received','completed')
    group by o.id,o.currency,o.discount,o.shipping,o.expenses
  )
  select jsonb_build_object(
    'total',(select count(*) from orders),
    'drafts',(select count(*) from orders where status='draft'),
    'pending',(select count(*) from orders where status in ('pending_approval','ready','sent','quotation')),
    'ordered',(select coalesce(sum(quantity),0) from items where status in ('confirmed','deposit','production','ready_shipping','shipped')),
    'production',(select coalesce(sum(quantity),0) from items where status='production'),
    'transit',(select coalesce(sum(quantity),0) from items where status='shipped'),
    'cost',coalesce((select jsonb_agg(x order by currency) from (
      select currency,sum(subtotal-discount+shipping+expenses) filter (where all_priced and shipping is not null) as known_total,
        count(*) filter (where not all_priced or shipping is null) as incomplete from invoice group by currency) x),'[]'),
    'models',coalesce((select jsonb_agg(x order by units desc,model) from (
      select snapshot->>'model' as model,snapshot->>'reference' as reference,currency,sum(quantity) as units,
        round(sum(quantity*unit_price)/nullif(sum(quantity) filter (where unit_price is not null),0),2) as average
      from items where status in ('confirmed','deposit','production','ready_shipping','shipped','received','completed') group by 1,2,3) x),'[]'),
    'colours',coalesce((select jsonb_agg(x order by units desc,reference) from (
      select snapshot->>'model' as model,snapshot->>'colour_reference' as reference,sum(quantity) as units from items
      where status in ('confirmed','deposit','production','ready_shipping','shipped','received','completed') and snapshot->>'colour_reference' is not null
      group by 1,2 order by units desc limit 50) x),'[]'),
    'suppliers',coalesce((select jsonb_agg(x order by orders desc,name) from (
      select supplier_snapshot->>'name' as name,count(*) as orders,
        count(*) filter(where received_at is not null and expected_date is not null) as measured,
        count(*) filter(where (received_at at time zone 'Europe/Lisbon')::date<=expected_date) as on_time
      from orders group by supplier_id,1) x),'[]'),
    'months',coalesce((select jsonb_agg(x order by month) from (
      select to_char(order_date,'YYYY-MM') as month,count(*) as orders from orders group by 1) x),'[]'),
    'years',coalesce((select jsonb_agg(x order by year) from (
      select extract(year from order_date) as year,count(*) as orders from orders group by 1) x),'[]')
  )
$$;

commit;
