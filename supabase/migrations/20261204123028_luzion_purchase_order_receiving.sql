begin;

create table public.cms_purchase_order_receipts (
  id uuid primary key,
  order_id uuid not null references public.cms_purchase_orders on delete restrict,
  received_by uuid not null,
  received_at timestamptz not null default now(),
  entry jsonb not null check(jsonb_typeof(entry)='object' and octet_length(entry::text)<=18000),
  unique(order_id,id)
);

alter table public.cms_received_vehicles
  add column receipt_id uuid,
  add column received_configuration jsonb check(jsonb_typeof(received_configuration)='object'),
  add foreign key(order_id,receipt_id) references public.cms_purchase_order_receipts(order_id,id) on delete restrict;
create index cms_received_vehicles_receipt on public.cms_received_vehicles(order_id,receipt_id) where receipt_id is not null;

create table public.cms_received_parts (
  receipt_id uuid primary key,
  order_id uuid not null,
  ordered_part_id uuid not null,
  received_part_id uuid not null references public.cms_supplier_parts on delete restrict,
  quantity integer not null check(quantity between 1 and 100000),
  snapshot jsonb not null check(jsonb_typeof(snapshot)='object'),
  foreign key(order_id,receipt_id) references public.cms_purchase_order_receipts(order_id,id) on delete restrict,
  foreign key(order_id,ordered_part_id) references public.cms_purchase_order_parts(order_id,part_id) on delete restrict
);
create index cms_received_parts_order_line on public.cms_received_parts(order_id,ordered_part_id);
create index cms_received_parts_stock on public.cms_received_parts(received_part_id);

alter table public.cms_purchase_order_receipts enable row level security;
alter table public.cms_received_parts enable row level security;
revoke all on public.cms_purchase_order_receipts,public.cms_received_parts from public,anon,authenticated;
grant select on public.cms_purchase_order_receipts,public.cms_received_parts to authenticated;
create policy procurement_read on public.cms_purchase_order_receipts for select to authenticated
  using ((select luzion_private.has_role('admin','super')));
create policy procurement_read on public.cms_received_parts for select to authenticated
  using ((select luzion_private.has_role('admin','super')));

create function luzion_private.purchase_order_has_pending_receipts(p_order uuid)
returns boolean language sql stable set search_path='' as $$
  select exists (
    select from public.cms_purchase_order_items i where i.order_id=p_order and i.quantity>(
      select count(*) from public.cms_received_vehicles v where v.order_id=i.order_id and v.position=i.position)
  ) or exists (
    select from public.cms_purchase_order_parts i where i.order_id=p_order and i.quantity>(
      select coalesce(sum(r.quantity),0) from public.cms_received_parts r
      where r.order_id=i.order_id and r.ordered_part_id=i.part_id)
  )
$$;
revoke all on function luzion_private.purchase_order_has_pending_receipts(uuid) from public,anon,authenticated;

-- Protect partial check-ins from old screens that still mark an entire order as delivered.
create function luzion_private.guard_partial_order_receipt()
returns trigger language plpgsql set search_path='' as $$
begin
  if new.status='received' and old.status in ('shipped','customs')
    and exists(select from public.cms_purchase_order_receipts where order_id=old.id)
    and luzion_private.purchase_order_has_pending_receipts(old.id) then
    raise exception 'Ainda há material por receber. Registe a entrada a partir da receção da encomenda.';
  end if;
  return new;
end $$;
revoke all on function luzion_private.guard_partial_order_receipt() from public,anon,authenticated;
create trigger procurement_guard_partial_receipt before update of status on public.cms_purchase_orders
  for each row execute function luzion_private.guard_partial_order_receipt();

create function luzion_private.receive_purchase_order(p_order uuid,p_version integer,p_receipt uuid,p_entry jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare
  order_row public.cms_purchase_orders%rowtype;
  existing public.cms_purchase_order_receipts%rowtype;
  line public.cms_purchase_order_items%rowtype;
  model public.cms_supplier_models%rowtype;
  part_line public.cms_purchase_order_parts%rowtype;
  part public.cms_supplier_parts%rowtype;
  serials text[];
  product text;
  units integer;
  inventory_category text:=nullif(btrim(p_entry->>'category'),'');
  location text:=nullif(btrim(p_entry->>'location'),'');
  actual_colour text:=nullif(btrim(p_entry->>'colour'),'');
  actual_interior text:=nullif(btrim(p_entry->>'interior'),'');
  actual_notes text:=nullif(btrim(p_entry->>'configuration'),'');
  reason text:=nullif(btrim(p_entry->>'reason'),'');
  next_status text;
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  if p_receipt is null or jsonb_typeof(p_entry) is distinct from 'object' or octet_length(p_entry::text)>18000
    or coalesce(length(reason),0)>1000 or coalesce(length(location),0)>100
    or coalesce(length(actual_colour),0)>180 or coalesce(length(actual_interior),0)>180
    or coalesce(length(actual_notes),0)>1000 then
    raise exception 'Verifique os dados da receção.';
  end if;
  select * into order_row from public.cms_purchase_orders where id=p_order for update;
  if not found then raise exception 'Encomenda indisponível.'; end if;
  select * into existing from public.cms_purchase_order_receipts where id=p_receipt;
  if found then
    if existing.order_id=p_order and existing.entry=p_entry then return; end if;
    raise exception 'Referência de receção já utilizada.';
  end if;
  if order_row.version is distinct from p_version then raise exception 'A encomenda foi atualizada. Volte a abri-la antes de receber material.'; end if;
  if order_row.status not in ('shipped','customs','received','completed') then
    raise exception 'A receção está disponível após a expedição.';
  end if;
  insert into public.cms_purchase_order_receipts(id,order_id,received_by,entry)
    values(p_receipt,p_order,auth.uid(),p_entry);

  if p_entry->>'kind'='vehicles' then
    if jsonb_typeof(p_entry->'serials') is distinct from 'array' then raise exception 'Indique os VIN ou chassis recebidos.'; end if;
    select array_agg(upper(btrim(value))) into serials from jsonb_array_elements_text(p_entry->'serials');
    units:=coalesce(cardinality(serials),0);
    if units not between 1 and 100 or exists(select from unnest(serials) s where s is null or length(s) not between 3 and 100)
      or units<>(select count(distinct s) from unnest(serials) s) then
      raise exception 'Indique de 1 a 100 VIN ou chassis válidos, sem duplicados.';
    end if;
    select * into line from public.cms_purchase_order_items where order_id=p_order and position=(p_entry->>'position')::integer;
    if not found or units>line.quantity-(select count(*) from public.cms_received_vehicles where order_id=p_order and position=line.position) then
      raise exception 'A quantidade recebida ultrapassa as unidades em falta nesta linha.';
    end if;
    select * into model from public.cms_supplier_models
      where id=coalesce(nullif(p_entry->>'model_id','')::uuid,line.model_id) and supplier_id=order_row.supplier_id for update;
    if not found then raise exception 'Selecione um modelo do mesmo fornecedor.'; end if;
    if (model.id<>line.model_id or actual_colour is not null or actual_interior is not null or actual_notes is not null) and reason is null then
      raise exception 'Indique o motivo da diferença em relação à encomenda.';
    end if;
    product:=coalesce(case when model.id=line.model_id then line.snapshot->>'product_id' end,model.product_id);
    if product is null then
      if inventory_category is null then raise exception 'Escolha a categoria para o novo produto de inventário.'; end if;
      product:='supplier-'||model.id::text;
      insert into public.cms_products(id,slug,category_id,name,model,status,stock_quantity,data)
        values(product,product,inventory_category,model.name,model.reference,'draft',0,
          jsonb_build_object('brand',model.manufacturer,'specs','{}'::jsonb));
      update public.cms_supplier_models set product_id=product where id=model.id;
    end if;
    begin
      insert into public.cms_received_vehicles(serial,order_id,position,product_id,received_by,storage_location,receipt_id,received_configuration)
      select s,p_order,line.position,product,auth.uid(),location,p_receipt,jsonb_strip_nulls(jsonb_build_object(
        'model',case when model.id=line.model_id then line.snapshot->>'model' else model.name end,
        'reference',case when model.id=line.model_id then line.snapshot->>'reference' else model.reference end,
        'substituted',model.id<>line.model_id,
        'colour',actual_colour,'interior',actual_interior,'configuration',actual_notes,'reason',reason))
      from unnest(serials) s order by s;
    exception when unique_violation then
      raise exception 'Pelo menos um dos VIN ou chassis já deu entrada no inventário.';
    end;
    update public.cms_products set stock_quantity=coalesce(stock_quantity,0)+units where id=product;
  elsif p_entry->>'kind'='parts' then
    if order_row.status not in ('shipped','customs') then
      raise exception 'As peças de entregas já dadas como recebidas foram tratadas pelo processo anterior.';
    end if;
    units:=(p_entry->>'quantity')::integer;
    select * into part_line from public.cms_purchase_order_parts where order_id=p_order and part_id=(p_entry->>'ordered_part_id')::uuid;
    if not found or units is null or units<1 or units>part_line.quantity-(select coalesce(sum(quantity),0) from public.cms_received_parts
      where order_id=p_order and ordered_part_id=part_line.part_id) then
      raise exception 'A quantidade recebida ultrapassa as peças em falta nesta linha ou é inválida.';
    end if;
    select * into part from public.cms_supplier_parts
      where id=coalesce(nullif(p_entry->>'part_id','')::uuid,part_line.part_id) and supplier_id=order_row.supplier_id for update;
    if not found then raise exception 'Selecione uma peça do mesmo fornecedor.'; end if;
    if part.id<>part_line.part_id and reason is null then raise exception 'Indique o motivo da troca de peça.'; end if;
    insert into public.cms_received_parts(receipt_id,order_id,ordered_part_id,received_part_id,quantity,snapshot)
      values(p_receipt,p_order,part_line.part_id,part.id,units,jsonb_build_object('reference',part.reference,'name',part.name,'reason',reason));
    update public.cms_supplier_parts set stock=stock+units where id=part.id;
  else
    raise exception 'Tipo de material inválido.';
  end if;

  next_status:=order_row.status;
  if next_status in ('shipped','customs') and not luzion_private.purchase_order_has_pending_receipts(p_order) then
    next_status:='received';
  end if;
  update public.cms_purchase_orders set status=next_status,version=version+1,updated_at=now(),
    received_at=case when next_status<>order_row.status then now() else received_at end where id=p_order;
  insert into public.cms_purchase_order_history(order_id,actor,action,old_status,new_status,details)
    values(p_order,auth.uid(),'receipt',order_row.status,next_status,
      jsonb_build_object('receipt_id',p_receipt,'kind',p_entry->>'kind','quantity',units,'reason',reason));
end $$;

revoke all on function luzion_private.receive_purchase_order(uuid,integer,uuid,jsonb) from public,anon;
grant execute on function luzion_private.receive_purchase_order(uuid,integer,uuid,jsonb) to authenticated;
create function public.cms_receive_purchase_order(p_order uuid,p_version integer,p_receipt uuid,p_entry jsonb)
returns void language sql security invoker set search_path='' as $$
  select luzion_private.receive_purchase_order(p_order,p_version,p_receipt,p_entry)
$$;
revoke all on function public.cms_receive_purchase_order(uuid,integer,uuid,jsonb) from public,anon;
grant execute on function public.cms_receive_purchase_order(uuid,integer,uuid,jsonb) to authenticated;

create or replace function public.cms_admin_inventory_units(p_search text default '',p_page integer default 0)
returns jsonb language sql stable security invoker set search_path='' as $$
  with units as materialized (
    select v.serial,v.received_at,v.storage_location,v.product_id,
      coalesce(v.received_configuration->>'model',i.snapshot->>'model') model,
      coalesce(v.received_configuration->>'colour',case when v.received_configuration->>'substituted' is distinct from 'true'
        then coalesce(i.snapshot->>'colour_name',i.snapshot->>'colour_reference',
          jsonb_path_query_first(i.snapshot,'$.supplier_options[*] ? (@.slot == "exterior").name') #>> '{}') end) colour,
      coalesce(v.received_configuration->>'interior',case when v.received_configuration->>'substituted' is distinct from 'true'
        then coalesce(jsonb_path_query_first(i.snapshot,'$.supplier_options[*] ? (@.slot == "interior").name') #>> '{}',
          nullif(i.configuration->>'interior','')) end) interior,
      v.received_configuration->>'configuration' configuration,v.received_configuration->>'reason' discrepancy,
      i.unit_price,o.currency,o.supplier_snapshot->>'name' supplier,o.number,o.id order_id,p.name,p.price,p.price_mode,p.promotional_price,
      exists(select from public.cms_sales s where s.product_id=v.product_id and s.completed_at is not null
        and upper(btrim(s.vehicle_ref))=v.serial) sold
    from public.cms_received_vehicles v join public.cms_purchase_order_items i on i.order_id=v.order_id and i.position=v.position
    join public.cms_purchase_orders o on o.id=v.order_id join public.cms_products p on p.id=v.product_id
    where luzion_private.has_role('admin','super') and length(coalesce(p_search,''))<=100 and (
      strpos(lower(v.serial),lower(coalesce(p_search,'')))>0 or strpos(lower(p.name),lower(coalesce(p_search,'')))>0
      or strpos(lower(coalesce(v.storage_location,'')),lower(coalesce(p_search,'')))>0
    )
  )
  select jsonb_build_object('total',(select count(*) from units),
    'items',coalesce((select jsonb_agg(x order by received_at desc,serial) from
      (select * from units order by received_at desc,serial limit 25 offset (greatest(0,least(p_page,100000))::bigint*25)) x),'[]'))
$$;

create or replace function public.cms_supplier_parts_on_order(p_supplier uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  select coalesce(jsonb_object_agg(part_id,units),'{}')
  from (
    select p.part_id,sum(p.quantity-coalesce(received.units,0)) units
    from public.cms_purchase_order_parts p join public.cms_purchase_orders o on o.id=p.order_id
    left join lateral (
      select sum(r.quantity) units from public.cms_received_parts r where r.order_id=p.order_id and r.ordered_part_id=p.part_id
    ) received on true
    where o.supplier_id=p_supplier and o.status in ('sent','confirmed','deposit','production','ready_shipping','shipped','customs')
    group by p.part_id having sum(p.quantity-coalesce(received.units,0))>0
  ) totals
$$;

commit;
