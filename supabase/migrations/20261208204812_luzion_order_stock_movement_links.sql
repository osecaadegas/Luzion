alter table public.cms_stock_history
  add column order_id uuid references public.cms_purchase_orders on delete restrict,
  add column receipt_id uuid references public.cms_purchase_order_receipts on delete restrict;
create index cms_stock_history_order on public.cms_stock_history(order_id,occurred_at desc) where order_id is not null;

create function luzion_private.tag_received_vehicle() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  perform set_config('luzion.purchase_order_id',coalesce(new.order_id::text,''),true);
  perform set_config('luzion.purchase_receipt_id',coalesce(new.receipt_id::text,''),true);
  return new;
end $$;
revoke all on function luzion_private.tag_received_vehicle() from public,anon,authenticated;
create trigger cms_received_vehicle_stock_context before insert on public.cms_received_vehicles
  for each row execute function luzion_private.tag_received_vehicle();

create or replace function luzion_private.log_product_stock() returns trigger
language plpgsql security definer set search_path = '' as $$
declare previous integer; reserved bigint; sale_key uuid; adjustment_reason text;
  order_key uuid; receipt_key uuid;
begin
  if tg_op='UPDATE' then previous:=old.stock_quantity; end if;
  if previous is not distinct from new.stock_quantity then return new; end if;
  select coalesce(sum(quantity),0) into reserved from public.cms_reservations
    where product_id=new.id and status='active';
  if reserved>coalesce(new.stock_quantity,0) then
    raise exception 'O stock não pode ficar abaixo das unidades reservadas.';
  end if;
  sale_key:=nullif(current_setting('luzion.sale_id',true),'')::uuid;
  adjustment_reason:=nullif(current_setting('luzion.stock_reason',true),'');
  if tg_op='UPDATE' then
    order_key:=nullif(current_setting('luzion.purchase_order_id',true),'')::uuid;
    receipt_key:=nullif(current_setting('luzion.purchase_receipt_id',true),'')::uuid;
  end if;
  insert into public.cms_stock_history(product_id,actor,before_quantity,after_quantity,sale_id,reason,order_id,receipt_id)
    values (new.id,auth.uid(),previous,new.stock_quantity,sale_key,adjustment_reason,order_key,receipt_key);
  return new;
end $$;
