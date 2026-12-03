begin;

create table public.cms_vehicle_configurations (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.cms_products on delete restrict,
  exterior text not null check (length(btrim(exterior)) between 1 and 80),
  interior text not null check (length(btrim(interior)) between 1 and 80),
  stock_quantity integer not null check (stock_quantity >= 0),
  unique (product_id,id)
);
create unique index cms_vehicle_configuration_colours on public.cms_vehicle_configurations
  (product_id,lower(exterior),lower(interior));
alter table public.cms_vehicle_configurations enable row level security;
revoke all on public.cms_vehicle_configurations from public,anon,authenticated;
grant select on public.cms_vehicle_configurations to authenticated;
create policy cms_vehicle_configuration_read on public.cms_vehicle_configurations for select to authenticated
  using ((select luzion_private.has_role('admin','super')));

alter table public.cms_reservations add column configuration_id uuid,
  add foreign key (product_id,configuration_id) references public.cms_vehicle_configurations(product_id,id);
alter table public.cms_sales add column configuration_id uuid, add column exterior text, add column interior text,
  add foreign key (product_id,configuration_id) references public.cms_vehicle_configurations(product_id,id),
  add constraint cms_sale_configuration_snapshot check ((configuration_id is null and exterior is null and interior is null)
    or (configuration_id is not null and exterior is not null and interior is not null));

create function luzion_private.configuration_available(p_product text,p_configuration uuid,p_total integer) returns bigint
language sql stable set search_path = '' as $$
  select case when p_configuration is null then
    coalesce(p_total,0) - coalesce((select sum(stock_quantity) from public.cms_vehicle_configurations where product_id=p_product),0)
  else coalesce((select stock_quantity from public.cms_vehicle_configurations where product_id=p_product and id=p_configuration),0) end
  - coalesce((select sum(quantity) from public.cms_reservations where product_id=p_product and status='active'
    and configuration_id is not distinct from p_configuration),0)
$$;
revoke all on function luzion_private.configuration_available(text,uuid,integer) from public,anon,authenticated;

create function luzion_private.protect_allocated_stock() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if luzion_private.configuration_available(new.id,null,new.stock_quantity)<0 then
    raise exception 'O stock total não pode ficar abaixo das unidades atribuídas a combinações ou das unidades reservadas.';
  end if;
  return new;
end $$;
revoke all on function luzion_private.protect_allocated_stock() from public,anon,authenticated;
create trigger cms_protect_allocated_stock before update of stock_quantity on public.cms_products
  for each row execute function luzion_private.protect_allocated_stock();

create function public.cms_save_vehicle_configuration(p_product text,p_id uuid,p_exterior text,p_interior text,p_quantity integer,p_expected integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare total integer; previous integer:=0; result uuid; exterior_label text; interior_label text;
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  select stock_quantity into total from public.cms_products where id=p_product for update;
  if not found then raise exception 'Produto indisponível.'; end if;
  if p_quantity is null or p_quantity<0 then raise exception 'Indique uma quantidade válida.'; end if;
  if p_id is not null then
    select stock_quantity into previous from public.cms_vehicle_configurations where id=p_id and product_id=p_product;
    if not found or previous is distinct from p_expected then raise exception 'O stock foi alterado. Volte a abrir o inventário.'; end if;
    if luzion_private.configuration_available(p_product,p_id,total) + p_quantity - previous < 0 then
      raise exception 'A quantidade não pode ficar abaixo das unidades reservadas para esta combinação.';
    end if;
  end if;
  if luzion_private.configuration_available(p_product,null,total) + previous - p_quantity < 0 then
    raise exception 'As unidades atribuídas excedem o stock total disponível. Atualize primeiro o stock físico do produto.';
  end if;
  if p_id is null then
    exterior_label:=btrim(p_exterior); interior_label:=btrim(p_interior);
    if coalesce(length(exterior_label),0) not between 1 and 80 or coalesce(length(interior_label),0) not between 1 and 80 then
      raise exception 'Indique a cor exterior e o interior.';
    end if;
    if exists(select 1 from public.cms_vehicle_configurations where product_id=p_product
      and lower(exterior)=lower(exterior_label) and lower(interior)=lower(interior_label)) then
      raise exception 'Esta combinação já existe. Edite a quantidade da combinação na lista.';
    end if;
    insert into public.cms_vehicle_configurations(product_id,exterior,interior,stock_quantity)
      values(p_product,exterior_label,interior_label,p_quantity) returning id into result;
  else
    update public.cms_vehicle_configurations set stock_quantity=p_quantity where id=p_id returning id into result;
  end if;
  return result;
end $$;
revoke all on function public.cms_save_vehicle_configuration(text,uuid,text,text,integer,integer) from public,anon;
grant execute on function public.cms_save_vehicle_configuration(text,uuid,text,text,integer,integer) to authenticated;
create trigger cms_vehicle_configuration_audit after insert or update on public.cms_vehicle_configurations
  for each row execute function luzion_private.audit_change();

create function public.cms_configuration_sales_report(p_start date,p_end date,p_product text default null,p_category text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare report jsonb;
begin
  if not luzion_private.has_role('admin','super','analyst') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  if p_start is null or p_end is null or p_end<p_start or p_end-p_start>365
    or p_end>(now() at time zone 'Europe/Lisbon')::date then raise exception 'Período inválido. Escolha até 366 dias.'; end if;
  with recursive categories(id) as (
    select id from public.cms_categories where id=p_category
    union all select c.id from public.cms_categories c join categories on c.parent_id=categories.id
  ), scoped as materialized (
    select s.product_id,p.name,s.configuration_id,s.exterior,s.interior,s.quantity,s.net_revenue
    from public.cms_sales s join public.cms_products p on p.id=s.product_id
    where s.sold_on between p_start and p_end and (p_product is null or s.product_id=p_product)
      and (p_category is null or s.category_id in (select id from categories))
      and exists(select 1 from public.cms_vehicle_configurations v where v.product_id=s.product_id)
  ), ranked as (
    select product_id,name,exterior,interior,count(*) as sales,sum(quantity) as units,sum(net_revenue) as revenue
    from scoped where configuration_id is not null group by product_id,name,exterior,interior
    order by units desc,revenue desc,name,exterior,interior limit 50
  )
  select jsonb_build_object('items',coalesce((select jsonb_agg(r order by r.units desc,r.revenue desc,r.name,r.exterior,r.interior) from ranked r),'[]'::jsonb),
    'configuredUnits',coalesce(sum(quantity) filter (where configuration_id is not null),0),
    'unassignedUnits',coalesce(sum(quantity) filter (where configuration_id is null),0)) into report from scoped;
  return report;
end $$;
revoke all on function public.cms_configuration_sales_report(date,date,text,text) from public,anon;
grant execute on function public.cms_configuration_sales_report(date,date,text,text) to authenticated;

create function public.cms_reserve_configured_stock(p_product text,p_quantity integer,p_lead uuid,p_configuration uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare stock integer; result uuid;
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  if p_quantity is null or p_quantity not between 1 and 100000 then raise exception 'Indique uma quantidade válida.'; end if;
  select stock_quantity into stock from public.cms_products where id=p_product for update;
  if stock is null or luzion_private.configuration_available(p_product,p_configuration,stock)<p_quantity then
    raise exception 'Stock disponível insuficiente para esta combinação.';
  end if;
  if p_lead is not null and not exists(select 1 from public.cms_enquiries where id=p_lead and (product_id=p_product or product_id is null)) then
    raise exception 'O pedido não corresponde ao produto.';
  end if;
  insert into public.cms_reservations(product_id,lead_id,quantity,created_by,configuration_id)
    values(p_product,p_lead,p_quantity,auth.uid(),p_configuration) returning id into result;
  return result;
end $$;

create function public.cms_register_configured_sale(
  p_id uuid,p_product text,p_lead uuid,p_campaign uuid,p_reservation uuid,p_sold_on date,
  p_quantity integer,p_unit_price numeric,p_discount numeric,p_vat numeric,p_cost numeric,p_additional numeric,p_payment text,
  p_salesperson uuid,p_configuration uuid
) returns uuid language plpgsql security definer set search_path = '' as $$
declare product record; lead record; reservation record; configuration record; cost numeric;
  sale_lead uuid:=p_lead; lead_campaign uuid;
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  if p_id is null or p_quantity is null or p_quantity not between 1 and 100000
    or p_sold_on is null or p_sold_on>(now() at time zone 'Europe/Lisbon')::date then
    raise exception 'Verifique a data e a quantidade da venda.';
  end if;
  if p_salesperson is not null and not exists(select 1 from public.cms_users where user_id=p_salesperson
    and enabled and role in ('super','admin','manager','commercial')) then raise exception 'O colaborador selecionado não está ativo.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
  if exists(select 1 from public.cms_sales where id=p_id) then return p_id; end if;
  select id,stock_quantity,category_id into product from public.cms_products where id=p_product for update;
  if not found or product.stock_quantity is null then raise exception 'Defina o stock antes de registar uma venda.'; end if;
  if p_reservation is not null then
    select * into reservation from public.cms_reservations where id=p_reservation and product_id=p_product and status='active';
    if not found or reservation.quantity<>p_quantity or reservation.configuration_id is distinct from p_configuration
      or (reservation.lead_id is not null and p_lead is not null and reservation.lead_id<>p_lead) then
      raise exception 'A reserva ativa tem de corresponder ao produto, pedido e quantidade.';
    end if;
    sale_lead:=coalesce(p_lead,reservation.lead_id);
    update public.cms_reservations set status='consumed',closed_at=now() where id=p_reservation;
  end if;
  if luzion_private.configuration_available(p_product,p_configuration,product.stock_quantity)<p_quantity then
    raise exception 'Stock disponível insuficiente para esta combinação.';
  end if;
  select exterior,interior into configuration from public.cms_vehicle_configurations
    where product_id=p_product and id=p_configuration;
  if p_configuration is not null then
    update public.cms_vehicle_configurations set stock_quantity=stock_quantity-p_quantity where id=p_configuration;
  end if;
  if sale_lead is not null then
    select * into lead from public.cms_enquiries where id=sale_lead for update;
    if not found or (lead.product_id is not null and lead.product_id<>p_product) then raise exception 'O pedido não corresponde ao produto.'; end if;
    if p_sold_on < (lead.created_at at time zone 'Europe/Lisbon')::date then raise exception 'A data de venda é anterior ao pedido.'; end if;
    lead_campaign:=lead.campaign_id;
  end if;
  select coalesce(p_cost,unit_cost) into cost from public.cms_product_operations where product_id=p_product;
  cost:=coalesce(p_cost,cost);
  if cost is null then raise exception 'Indique o custo de compra unitário.'; end if;
  insert into public.cms_sales(id,product_id,category_id,lead_id,campaign_id,reservation_id,salesperson,sold_on,
    quantity,unit_price_net,discount_net,vat_rate,unit_cost,additional_cost,payment_status,configuration_id,exterior,interior)
  values(p_id,p_product,product.category_id,sale_lead,coalesce(p_campaign,lead_campaign),
    p_reservation,coalesce(p_salesperson,auth.uid()),p_sold_on,p_quantity,p_unit_price,p_discount,p_vat,cost,p_additional,p_payment,p_configuration,configuration.exterior,configuration.interior);
  perform set_config('luzion.sale_id',p_id::text,true);
  update public.cms_products set stock_quantity=stock_quantity-p_quantity where id=p_product;
  perform set_config('luzion.sale_id','',true);
  if sale_lead is not null then update public.cms_enquiries set status='won' where id=sale_lead; end if;
  return p_id;
end $$;

revoke all on function public.cms_reserve_configured_stock(text,integer,uuid,uuid),
  public.cms_register_configured_sale(uuid,text,uuid,uuid,uuid,date,integer,numeric,numeric,numeric,numeric,numeric,text,uuid,uuid) from public,anon;
grant execute on function public.cms_reserve_configured_stock(text,integer,uuid,uuid),
  public.cms_register_configured_sale(uuid,text,uuid,uuid,uuid,date,integer,numeric,numeric,numeric,numeric,numeric,text,uuid,uuid) to authenticated;

create or replace function public.cms_reserve_stock(p_product text,p_quantity integer,p_lead uuid default null)
returns uuid language sql set search_path = '' as $$
  select public.cms_reserve_configured_stock(p_product,p_quantity,p_lead,null)
$$;

create or replace function public.cms_register_sale(
  p_id uuid,p_product text,p_lead uuid,p_campaign uuid,p_reservation uuid,p_sold_on date,
  p_quantity integer,p_unit_price numeric,p_discount numeric,p_vat numeric,p_cost numeric,p_additional numeric,p_payment text,
  p_salesperson uuid default null
) returns uuid language sql set search_path = '' as $$
  select public.cms_register_configured_sale(p_id,p_product,p_lead,p_campaign,p_reservation,p_sold_on,p_quantity,
    p_unit_price,p_discount,p_vat,p_cost,p_additional,p_payment,p_salesperson,null)
$$;

commit;
