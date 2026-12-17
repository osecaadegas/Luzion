begin;

-- Keep the original receipt ledger, serial PK and movement trigger. A checklist
-- VIN identifies an already accepted unit; it must never increment stock again.
-- Count a serial once and allow switching to a shared exterior option without
-- inheriting the old colour. Preserve grants, checks and signature. Abort
-- atomically on an unknown definition.
do $migration$
declare
  definition text := replace(pg_get_functiondef('public.cms_confirm_supplier_receipt(uuid,integer,uuid,jsonb)'::regprocedure),chr(13),'');
  before_count text := 'select already+count(*) into already from public.cms_received_vehicles v where v.order_id=p_order and v.position=line.position;';
  after_count text := 'select already+count(*) into already from public.cms_received_vehicles v where v.order_id=p_order and v.position=line.position
        and not exists(select 1 from public.cms_supplier_receipt_lines checked where checked.receipt_id=v.receipt_id and checked.kind=''vehicle'' and checked.position=v.position);';
  before_colour text := 'actual_colour:=coalesce(nullif(allocation->>''colour_id'','''')::uuid,line.colour_id);';
  after_colour text := 'actual_colour:=case when allocation->>''replace_colour''=''true'' then null
            else coalesce(nullif(allocation->>''colour_id'','''')::uuid,line.colour_id) end;';
begin
  after_count := replace(after_count,chr(13),'');
  after_colour := replace(after_colour,chr(13),'');
  if position(after_count in definition)>0 and position(after_colour in definition)>0 then return; end if;
  if (position(before_count in definition)=0 and position(after_count in definition)=0)
    or (position(before_colour in definition)=0 and position(after_colour in definition)=0) then
    raise exception 'Rever a versão de cms_confirm_supplier_receipt antes de ligar os VIN à checklist.';
  end if;
  execute replace(replace(definition,before_count,after_count),before_colour,after_colour);
end
$migration$;

-- Legacy entry points also take the order lock. Block a second physical entry
-- after quantity acceptance, even for old clients re-opening a completed order.
create or replace function luzion_private.guard_checklist_vehicle() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  perform 1 from public.cms_purchase_orders where id=new.order_id for update;
  if exists(select from public.cms_supplier_receipt_lines r
            where r.order_id=new.order_id and r.kind='vehicle' and r.position=new.position and r.accepted>0)
    and not exists(select from public.cms_supplier_receipt_lines r where r.receipt_id=new.receipt_id
                   and r.order_id=new.order_id and r.kind='vehicle' and r.position=new.position and r.accepted>0) then
    raise exception 'Esta linha já deu entrada pela checklist. Não repita o movimento de stock.';
  end if;
  return new;
end $$;
revoke all on function luzion_private.guard_checklist_vehicle() from public,anon,authenticated;
create or replace trigger cms_guard_checklist_vehicle before insert on public.cms_received_vehicles
for each row execute function luzion_private.guard_checklist_vehicle();

-- Run in the original RPC transaction. Never update cms_products here; that
-- belongs exclusively to cms_confirm_supplier_receipt and log_product_stock.
create or replace function luzion_private.link_checklist_serials() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  payload jsonb;
  line public.cms_purchase_order_items%rowtype;
  product text;
  source_model uuid;
  allocation public.cms_supplier_receipt_allocations%rowtype;
  source_colour text;
  exterior_label text;
  interior_label text;
  combination public.cms_vehicle_configurations%rowtype;
  actual_config jsonb;
  previous_order text:=coalesce(current_setting('luzion.purchase_order_id',true),'');
  previous_receipt text:=coalesce(current_setting('luzion.purchase_receipt_id',true),'');
begin
  select item into payload from public.cms_purchase_order_receipts r
    cross join lateral jsonb_array_elements(r.entry->'lines') item
    where r.id=new.receipt_id and r.order_id=new.order_id and item->>'kind'='vehicle'
      and item->>'position'=new.position::text;
  if not (payload ? 'serials' or payload ? 'combination') then return new; end if;
  if payload ? 'serials' and (jsonb_typeof(payload->'serials') is distinct from 'array' or jsonb_array_length(payload->'serials')<>new.accepted
    or exists(select from jsonb_array_elements(payload->'serials') s where jsonb_typeof(s)<>'string'
              or length(btrim(s #>> '{}')) not between 3 and 100)) then
    raise exception 'Indique um VIN ou chassis por veículo aceite.';
  end if;
  if jsonb_array_length(payload->'allocations')>1 then
    raise exception 'Confirme uma variante de cada vez para associar os VIN ou as cores.';
  end if;
  select * into line from public.cms_purchase_order_items where order_id=new.order_id and position=new.position;
  select * into allocation from public.cms_supplier_receipt_allocations
    where receipt_id=new.receipt_id and position=new.position and allocation_index=1;
  source_model:=coalesce(allocation.model_id,line.model_id);
  actual_config:=coalesce(allocation.configuration,line.configuration);
  select case when allocation.model_id is null then coalesce(line.snapshot->>'product_id',m.product_id)
    when source_model<>line.model_id then m.product_id else coalesce(nullif(m.product_id,''),nullif(line.snapshot->>'product_id','')) end
    into product from public.cms_supplier_models m where m.id=source_model;
  -- Optional allocation to the existing sales ledger. The original receipt
  -- already locked the product and increased its physical stock exactly once.
  if payload ? 'combination' then
    exterior_label:=btrim(payload#>>'{combination,exterior}');
    interior_label:=btrim(payload#>>'{combination,interior}');
    if jsonb_typeof(payload#>'{combination,exterior}') is distinct from 'string'
      or jsonb_typeof(payload#>'{combination,interior}') is distinct from 'string'
      or length(exterior_label) not between 1 and 80 or length(interior_label) not between 1 and 80 then
      raise exception 'Confirme as cores exterior e interior para as vendas.';
    end if;
    select * into combination from public.cms_vehicle_configurations c
      where c.product_id=product and lower(c.exterior)=lower(exterior_label) and lower(c.interior)=lower(interior_label);
    perform public.cms_save_vehicle_configuration(product,combination.id,exterior_label,interior_label,
      coalesce(combination.stock_quantity,0)+new.accepted,combination.stock_quantity);
  end if;
  if not (payload ? 'serials') then return new; end if;
  select c.name into source_colour from public.cms_supplier_colours c where c.id=allocation.colour_id;
  if allocation.model_id is not null then
    select coalesce(max(o.name),source_colour) into source_colour
      from public.cms_supplier_options o join public.cms_supplier_option_groups g on g.id=o.group_id
      join public.cms_supplier_models m on m.id=source_model and m.supplier_id=o.supplier_id
      where g.slot='exterior' and actual_config->'supplier_options' ? o.id::text;
  end if;
  begin
    insert into public.cms_received_vehicles(serial,order_id,position,product_id,received_by,receipt_id,
                                             storage_location,received_configuration)
      select upper(btrim(s)),new.order_id,new.position,product,auth.uid(),new.receipt_id,
        nullif(btrim(payload->>'location'),''),jsonb_strip_nulls(jsonb_build_object(
          'model',m.name,'colour',coalesce(exterior_label,source_colour),
          'interior',coalesce(interior_label,nullif(actual_config->>'interior','')),
          'configuration',nullif(actual_config->>'wheels',''),'reason',nullif(new.note,'')))
        from jsonb_array_elements_text(payload->'serials') s
        cross join public.cms_supplier_models m where m.id=source_model order by upper(btrim(s));
  exception when unique_violation then
    raise exception 'VIN ou chassis repetido. A receção não foi registada.';
  end;
  perform set_config('luzion.purchase_order_id',previous_order,true);
  perform set_config('luzion.purchase_receipt_id',previous_receipt,true);
  return new;
end $$;
revoke all on function luzion_private.link_checklist_serials() from public,anon,authenticated;
create or replace trigger cms_link_checklist_serials after insert on public.cms_supplier_receipt_lines
for each row when (new.kind='vehicle' and new.accepted>0)
execute function luzion_private.link_checklist_serials();

-- Separate name so a pre-migration installation cannot silently ignore VINs.
-- Replays use the existing receipt id + order lock + revision + JSON comparison.
create or replace function public.cms_confirm_supplier_checklist(p_order uuid,p_version integer,p_receipt uuid,p_entries jsonb)
returns void language plpgsql security invoker set search_path='' as $$
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  if p_version is null or octet_length(jsonb_build_object('kind','checklist','lines',p_entries)::text)>18000 then
    raise exception 'Divida a receção em lotes mais pequenos.';
  end if;
  perform public.cms_confirm_supplier_receipt(p_order,p_version,p_receipt,p_entries);
  if coalesce((select sum(accepted) from public.cms_supplier_receipt_lines
       where receipt_id=p_receipt and order_id=p_order and kind='vehicle'),0) <>
     coalesce((select sum(after_quantity-coalesce(before_quantity,0)) from public.cms_stock_history
       where receipt_id=p_receipt and order_id=p_order),0) then
    raise exception 'As unidades aceites não correspondem aos movimentos de stock. Receção cancelada.';
  end if;
end $$;
revoke all on function public.cms_confirm_supplier_checklist(uuid,integer,uuid,jsonb) from public,anon;
grant execute on function public.cms_confirm_supplier_checklist(uuid,integer,uuid,jsonb) to authenticated;

-- Same return type, privileges and RLS as the existing supplier parts indicator.
create or replace function public.cms_supplier_parts_on_order(p_supplier uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  select coalesce(jsonb_object_agg(part_id,units),'{}')
  from (
    select p.part_id,sum(greatest(0,p.quantity
      - coalesce((select sum(r.quantity) from public.cms_received_parts r
          where r.order_id=p.order_id and r.ordered_part_id=p.part_id),0)
      - coalesce((select sum(r.accepted) from public.cms_supplier_receipt_lines r
          where r.order_id=p.order_id and r.kind='part' and r.part_id=p.part_id),0))) units
    from public.cms_purchase_order_parts p join public.cms_purchase_orders o on o.id=p.order_id
    where o.supplier_id=p_supplier and o.deleted_at is null and o.status in
      ('processing','pending_approval','ready','sent','quotation','confirmed','deposit','production','ready_shipping','shipped','customs')
    group by p.part_id
  ) totals where units>0
$$;

commit;
