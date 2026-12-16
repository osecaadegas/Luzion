begin;

create table public.cms_purchase_order_cost_profiles (
  order_id uuid primary key references public.cms_purchase_orders(id) on delete restrict,
  shipping_mode text not null default 'included' check(shipping_mode in ('included','separate')),
  discount_mode text not null default 'deduct' check(discount_mode in ('deduct','already_in_prices')),
  proforma_discount numeric(12,2) not null default 0 check(proforma_discount>=0),
  legalisation_per_vehicle_eur numeric(12,2) not null default 0 check(legalisation_per_vehicle_eur>=0),
  other_costs jsonb not null default '[]'::jsonb check(jsonb_typeof(other_costs)='array' and octet_length(other_costs::text)<12000),
  updated_at timestamptz not null default now(),
  updated_by uuid not null default auth.uid()
);
alter table public.cms_purchase_order_cost_profiles enable row level security;
revoke all on public.cms_purchase_order_cost_profiles from public,anon,authenticated;
grant select on public.cms_purchase_order_cost_profiles to authenticated;
create policy procurement_read on public.cms_purchase_order_cost_profiles for select to authenticated
  using ((select luzion_private.has_role('admin','super')));

create function luzion_private.validate_purchase_order_cost_profile(p_costs jsonb)
returns void language plpgsql set search_path='' as $$
declare item jsonb;
begin
  if jsonb_typeof(p_costs) is distinct from 'object' or
    p_costs->>'shipping_mode' not in ('included','separate') or
    p_costs->>'discount_mode' not in ('deduct','already_in_prices') or
    jsonb_typeof(p_costs->'other_costs') is distinct from 'array' or
    jsonb_array_length(p_costs->'other_costs')>30 or octet_length(p_costs::text)>16000 or
    coalesce((p_costs->>'proforma_discount')::numeric,-1)<0 or
    coalesce((p_costs->>'legalisation_per_vehicle_eur')::numeric,-1)<0 then
    raise exception 'Verifique os custos da encomenda.';
  end if;
  for item in select value from jsonb_array_elements(p_costs->'other_costs') loop
    if length(btrim(coalesce(item->>'description',''))) not between 1 and 150 or
      item->>'unit' not in ('order','vehicle') or
      coalesce((item->>'amount_eur')::numeric,-1) not between 0 and 9999999999 then
      raise exception 'Verifique a descrição, o valor e a unidade dos custos adicionais.';
    end if;
  end loop;
end $$;
revoke all on function luzion_private.validate_purchase_order_cost_profile(jsonb) from public,anon,authenticated;

create function luzion_private.store_purchase_order_cost_profile(p_order uuid,p_costs jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform luzion_private.validate_purchase_order_cost_profile(p_costs);
  insert into public.cms_purchase_order_cost_profiles(order_id,shipping_mode,discount_mode,proforma_discount,
    legalisation_per_vehicle_eur,other_costs,updated_by)
    values(p_order,p_costs->>'shipping_mode',p_costs->>'discount_mode',
      (p_costs->>'proforma_discount')::numeric,(p_costs->>'legalisation_per_vehicle_eur')::numeric,
      p_costs->'other_costs',auth.uid())
    on conflict(order_id) do update set shipping_mode=excluded.shipping_mode,discount_mode=excluded.discount_mode,
      proforma_discount=excluded.proforma_discount,legalisation_per_vehicle_eur=excluded.legalisation_per_vehicle_eur,
      other_costs=excluded.other_costs,updated_by=excluded.updated_by,updated_at=now();
end $$;
revoke all on function luzion_private.store_purchase_order_cost_profile(uuid,jsonb) from public,anon,authenticated;

create or replace function public.cms_save_purchase_order(p_id uuid,p_version integer,p_order jsonb,p_lines jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare part jsonb; item public.cms_supplier_parts%rowtype; previous_parts jsonb; previous_cost jsonb;
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
  select jsonb_agg(to_jsonb(p)) into previous_parts from public.cms_purchase_order_parts p where order_id=p_id;
  select to_jsonb(o) into previous_cost from public.cms_purchase_orders o where id=p_id;
  if p_order ? 'parts' and (jsonb_typeof(p_order->'parts')<>'array' or jsonb_array_length(p_order->'parts')>250) then
    raise exception 'Lista de peças inválida.';
  end if;
  if p_order ? 'cost_profile' then
    perform luzion_private.validate_purchase_order_cost_profile(p_order->'cost_profile');
    if p_order->'cost_profile'->>'shipping_mode'='included' and coalesce((p_order->>'shipping')::numeric,0)<>0 then
      raise exception 'O transporte incluído não pode ser cobrado novamente.';
    end if;
    if p_order->'cost_profile'->>'discount_mode'='already_in_prices' and coalesce((p_order->>'discount')::numeric,0)<>0 then
      raise exception 'O desconto já incluído nos preços não pode ser subtraído novamente.';
    end if;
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
  if p_order ? 'cost_profile' then perform luzion_private.store_purchase_order_cost_profile(p_id,p_order->'cost_profile'); end if;
  return p_id;
end $$;

create function public.cms_update_purchase_order_costs(p_id uuid,p_version integer,p_values jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare current_order public.cms_purchase_orders%rowtype;
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  select * into current_order from public.cms_purchase_orders where id=p_id for update;
  if not found or current_order.version is distinct from p_version or current_order.deleted_at is not null then
    raise exception 'Reabra a encomenda antes de corrigir os custos.';
  end if;
  if jsonb_typeof(p_values) is distinct from 'object' or not p_values ? 'cost_profile' then
    raise exception 'Verifique os custos da encomenda.';
  end if;
  perform luzion_private.validate_purchase_order_cost_profile(p_values->'cost_profile');
  if p_values->'cost_profile'->>'shipping_mode'='included' and coalesce((p_values->>'shipping')::numeric,0)<>0 then
    raise exception 'O transporte incluído não pode ser cobrado novamente.';
  end if;
  if p_values->'cost_profile'->>'discount_mode'='already_in_prices' and coalesce((p_values->>'discount')::numeric,0)<>0 then
    raise exception 'O desconto já incluído nos preços não pode ser subtraído novamente.';
  end if;
  update public.cms_purchase_orders set
    discount=coalesce((p_values->>'discount')::numeric,0),shipping=(p_values->>'shipping')::numeric,
    expenses=coalesce((p_values->>'expenses')::numeric,0),
    eur_rate=case when currency='EUR' then 1 else (p_values->>'eur_rate')::numeric end,
    insurance=coalesce((p_values->>'insurance')::numeric,0),duties=coalesce((p_values->>'duties')::numeric,0),
    taxes=coalesce((p_values->>'taxes')::numeric,0),homologation_cost=coalesce((p_values->>'homologation_cost')::numeric,0),
    recoverable_vat=coalesce((p_values->>'recoverable_vat')::numeric,0),
    container_cost_eur=coalesce((p_values->>'container_cost_eur')::numeric,0),
    per_vehicle_cost_eur=coalesce((p_values->>'per_vehicle_cost_eur')::numeric,0),
    version=version+1,updated_at=now() where id=p_id;
  perform luzion_private.store_purchase_order_cost_profile(p_id,p_values->'cost_profile');
  insert into public.cms_purchase_order_history(order_id,actor,action,old_status,new_status,details)
    values(p_id,auth.uid(),'costs_updated',current_order.status,current_order.status,
      jsonb_build_object('previous_costs',to_jsonb(current_order),'new_costs',p_values));
end $$;
revoke all on function public.cms_update_purchase_order_costs(uuid,integer,jsonb) from public,anon;
grant execute on function public.cms_update_purchase_order_costs(uuid,integer,jsonb) to authenticated;
commit;
