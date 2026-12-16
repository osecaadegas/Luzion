begin;

alter table public.cms_purchase_orders
  add column container_cost_eur numeric(12,2) not null default 0 check(container_cost_eur between 0 and 9999999999),
  add column per_vehicle_cost_eur numeric(12,2) not null default 0 check(per_vehicle_cost_eur between 0 and 9999999999);

create or replace function public.cms_save_purchase_order(p_id uuid,p_version integer,p_order jsonb,p_lines jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  part jsonb;
  item public.cms_supplier_parts%rowtype;
  previous_parts jsonb;
  previous_cost jsonb;
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
  select jsonb_agg(to_jsonb(p)) into previous_parts from public.cms_purchase_order_parts p where order_id=p_id;
  select to_jsonb(o) into previous_cost from public.cms_purchase_orders o where id=p_id;
  if p_order ? 'parts' and (jsonb_typeof(p_order->'parts')<>'array' or jsonb_array_length(p_order->'parts')>250) then
    raise exception 'Lista de peças inválida.';
  end if;
  perform luzion_private.cms_save_purchase_order(p_id,p_version,p_order,p_lines);
  update public.cms_purchase_orders set
    internal_notes=coalesce(p_order->>'internal_notes',previous_cost->>'internal_notes',''),
    costing_enabled=(p_order ? 'eur_rate') or coalesce((previous_cost->>'costing_enabled')::boolean,false),
    eur_rate=case when currency='EUR' then 1 when p_order ? 'eur_rate' then (p_order->>'eur_rate')::numeric
      when previous_cost->>'currency'=currency then (previous_cost->>'eur_rate')::numeric end,
    insurance=coalesce((p_order->>'insurance')::numeric,(previous_cost->>'insurance')::numeric,0),
    duties=coalesce((p_order->>'duties')::numeric,(previous_cost->>'duties')::numeric,0),
    taxes=coalesce((p_order->>'taxes')::numeric,(previous_cost->>'taxes')::numeric,0),
    homologation_cost=coalesce((p_order->>'homologation_cost')::numeric,(previous_cost->>'homologation_cost')::numeric,0),
    recoverable_vat=coalesce((p_order->>'recoverable_vat')::numeric,(previous_cost->>'recoverable_vat')::numeric,0),
    container_cost_eur=coalesce((p_order->>'container_cost_eur')::numeric,(previous_cost->>'container_cost_eur')::numeric,0),
    per_vehicle_cost_eur=coalesce((p_order->>'per_vehicle_cost_eur')::numeric,(previous_cost->>'per_vehicle_cost_eur')::numeric,0)
  where id=p_id;
  if p_order ? 'parts' then
    if jsonb_array_length(p_order->'parts')>0 and exists(
      select from public.cms_partners where id=(p_order->>'supplier_id')::uuid
      and coalesce(nullif(private_data->>'currency',''),'EUR')<>p_order->>'currency'
    ) then raise exception 'As peças utilizam a moeda do fornecedor.'; end if;
    delete from public.cms_purchase_order_parts where order_id=p_id;
    for part in select value from jsonb_array_elements(p_order->'parts') loop
      select * into item from public.cms_supplier_parts
      where id=(part->>'part_id')::uuid and supplier_id=(p_order->>'supplier_id')::uuid and active for share;
      if not found then raise exception 'Peça indisponível para este fornecedor.'; end if;
      insert into public.cms_purchase_order_parts values(p_id,item.id,(part->>'quantity')::integer,item.price,
        jsonb_build_object('reference',item.reference,'name',item.name,'image',item.image,'retail_price',item.retail_price));
    end loop;
    update public.cms_purchase_order_history set details=details||jsonb_build_object('previous_parts',previous_parts)
    where id=(select max(id) from public.cms_purchase_order_history where order_id=p_id);
  elsif previous_cost is not null and previous_cost->>'supplier_id'<>p_order->>'supplier_id' and previous_parts is not null then
    raise exception 'Remova as peças do fornecedor anterior.';
  end if;
  return p_id;
end $$;

commit;
