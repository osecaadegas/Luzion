begin;

create function public.cms_admin_overview(p_from date,p_until date,p_category text default null,
  p_supplier uuid default null,p_channel text default null,p_affiliate uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
  manager boolean:=luzion_private.has_role('admin','super');
  today date:=(now() at time zone 'Europe/Lisbon')::date;
  start_at timestamptz;
  end_at timestamptz;
begin
  if not (manager or luzion_private.has_role('analyst')) or
    (not manager and (p_supplier is not null or p_affiliate is not null)) then
    raise exception 'Acesso recusado' using errcode='42501';
  end if;
  if p_from is null or p_until is null or p_until<p_from or p_until>today or p_until-p_from>365
    or length(p_channel)>500 or length(p_category)>100 then
    raise exception 'Selecione um período válido de até 366 dias.';
  end if;
  start_at:=p_from::timestamp at time zone 'Europe/Lisbon';
  end_at:=(p_until+1)::timestamp at time zone 'Europe/Lisbon';
  with recursive categories(id) as (
    select id from public.cms_categories where id=p_category
    union all select c.id from public.cms_categories c join categories p on p.id=c.parent_id
  ), supplier_products as materialized (
    select distinct product_id from public.cms_supplier_models where supplier_id=p_supplier and product_id is not null
  ), scoped_products as materialized (
    select id,name,stock_quantity from public.cms_products p
    where (p_category is null or p.category_id in (select id from categories))
      and (p_supplier is null or p.id in (select product_id from supplier_products))
  ), leads as materialized (
    select e.id,e.name,e.status,e.source,e.follow_up,e.created_at,e.product_id,
      e.referral_code_id
    from public.cms_enquiries e left join public.cms_referral_codes r on r.id=e.referral_code_id
    left join public.cms_campaigns campaign on campaign.id=e.campaign_id
    where (p_category is null and p_supplier is null or e.product_id in (select id from scoped_products))
      and (p_channel is null or coalesce(campaign.channel,e.source)=p_channel)
      and (p_affiliate is null or r.affiliate_id=p_affiliate)
  ), period_leads as materialized (
    select * from leads where created_at>=start_at and created_at<end_at
  ), sales as materialized (
    select s.id,s.lead_id,s.sold_on,s.quantity,s.net_revenue,s.vat_amount,s.gross_profit,s.payment_status,s.product_id,
      c.affiliate_id,c.stage,c.amount,s.completed_at
    from public.cms_sales s left join public.cms_enquiries e on e.id=s.lead_id
    left join public.cms_campaigns campaign on campaign.id=coalesce(s.campaign_id,e.campaign_id)
    left join public.cms_affiliate_commissions c on c.sale_id=s.id
    left join public.cms_referral_codes r on r.id=e.referral_code_id
    where s.sold_on between p_from and p_until
      and (p_category is null or s.category_id in (select id from categories))
      and (p_supplier is null or s.product_id in (select product_id from supplier_products))
      and (p_channel is null or coalesce(campaign.channel,e.source,'__direct__')=p_channel)
      and (p_affiliate is null or coalesce(c.affiliate_id,r.affiliate_id)=p_affiliate)
  ), affiliate_ledger as materialized (
    select s.*,coalesce(a.units,0) reversed,coalesce(a.amount,0) reversed_amount
    from sales s left join lateral (
      select sum(units) units,sum(commission) amount
      from public.cms_affiliate_adjustments where sale_id=s.id
    ) a on true where manager and s.affiliate_id is not null and s.completed_at is not null
  ), orders as materialized (
    select o.id,o.number,o.supplier_snapshot->>'name' supplier,o.status,o.expected_date
    from public.cms_purchase_orders o where manager
      and o.status in ('pending_approval','ready','sent','quotation','confirmed','deposit','production','ready_shipping','shipped','customs')
      and (p_supplier is null or o.supplier_id=p_supplier)
      and (p_category is null or exists(select from public.cms_purchase_order_items i
        join public.cms_supplier_models m on m.id=i.model_id
        join scoped_products p on p.id=m.product_id where i.order_id=o.id and i.quantity>0))
  ), available as materialized (
    select sum(greatest(0,p.stock_quantity-coalesce(r.held,0))) value
    from scoped_products p left join lateral (
      select sum(quantity) held from public.cms_reservations where product_id=p.id and status='active'
    ) r on true where manager and stock_quantity is not null
  )
  select jsonb_build_object(
    'gross',(select coalesce(sum(net_revenue+vat_amount),0) from sales),
    'net',(select coalesce(sum(net_revenue),0) from sales),
    'profit',(select coalesce(sum(gross_profit),0) from sales),
    'units',(select coalesce(sum(quantity),0) from sales),
    'pendingSales',(select count(*) from sales where payment_status in ('pending','partial')),
    'newLeads',(select count(*) from period_leads),
    'activeLeads',(select count(*) from leads where status not in ('won','lost')),
    'converted',(select count(distinct l.id) from period_leads l join sales s on s.lead_id=l.id),
    'stock',(select value from available),
    'pendingOrders',case when manager then (select count(*) from orders) end,
    'affiliateSales',case when manager then (select count(*) from affiliate_ledger where quantity>reversed) end,
    'commissions',case when manager then (select coalesce(sum(amount-reversed_amount),0)
      from affiliate_ledger where stage in ('pending','review','approved','scheduled')) end,
    'daily',coalesce((select jsonb_agg(x order by day) from
      (select sold_on as day,sum(net_revenue) as revenue,sum(quantity) as units from sales group by 1) x),'[]'),
    'models',coalesce((select jsonb_agg(x order by units desc,label) from
      (select p.name label,sum(s.quantity) units from sales s join public.cms_products p on p.id=s.product_id
        group by p.id,p.name order by units desc,label limit 8) x),'[]'),
    'sources',coalesce((select jsonb_agg(x order by value desc,label) from
      (select source label,count(*) value from period_leads group by 1 order by value desc,label limit 8) x),'[]'),
    'pipeline',coalesce((select jsonb_object_agg(status,value) from
      (select status,count(*) value from leads group by 1) x),'{}'),
    'affiliates',coalesce((select jsonb_agg(x order by units desc,label) from
      (select a.name label,sum(s.quantity-s.reversed) units from affiliate_ledger s join public.cms_affiliates a on a.id=s.affiliate_id
        group by a.id,a.name having sum(s.quantity-s.reversed)>0 order by units desc,label limit 8) x),'[]'),
    'deliveries',coalesce((select jsonb_agg(x order by expected_date,number) from
      (select * from orders where expected_date is not null order by expected_date,number limit 6) x),'[]'),
    'tasks',coalesce((select jsonb_agg(x order by follow_up,id) from
      (select id,name,follow_up from leads where manager and follow_up<=today and status not in ('won','lost')
        order by follow_up,id limit 6) x),'[]'),
    'activity',coalesce((select jsonb_agg(x order by sold_on desc,id) from
      (select s.id,s.sold_on,s.quantity,p.name from sales s join public.cms_products p on p.id=s.product_id
        order by s.sold_on desc,s.id limit 6) x),'[]')
  ) into result;
  return result;
end $$;

create function public.cms_admin_channels()
returns text[] language plpgsql stable security definer set search_path='' as $$
begin
  if not luzion_private.has_role('admin','super','analyst') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  return coalesce((select array_agg(source order by source) from (
    select source from public.cms_enquiries where btrim(source)<>'' and campaign_id is null
    union select channel from public.cms_campaigns
    order by 1 limit 150
  ) x),'{}');
end $$;

revoke all on function public.cms_admin_overview(date,date,text,uuid,text,uuid),public.cms_admin_channels() from public,anon;
grant execute on function public.cms_admin_overview(date,date,text,uuid,text,uuid),public.cms_admin_channels() to authenticated;

create function public.cms_move_lead_stage(p_id uuid,p_previous text,p_stage text)
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.cms_enquiries set status=p_stage where id=p_id and status=p_previous and
    (luzion_private.has_role('admin','super') or (assigned_to=auth.uid() and luzion_private.has_role('commercial')));
  if not found then raise exception 'O contacto já foi atualizado ou está indisponível. Recarregue o quadro.'; end if;
end $$;

alter table public.cms_received_vehicles add column storage_location text
  check(length(storage_location)<=100);
create function public.cms_set_vehicle_locations(p_serials text[],p_location text)
returns integer language plpgsql security definer set search_path='' as $$
declare updated integer;
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  if coalesce(cardinality(p_serials),0) not between 1 and 100 or length(p_location)>100 then
    raise exception 'Selecione até 100 unidades e indique uma localização válida.';
  end if;
  update public.cms_received_vehicles set storage_location=nullif(btrim(p_location),'') where serial=any(p_serials);
  get diagnostics updated=row_count;
  if updated<>cardinality(p_serials) then raise exception 'Uma das unidades já não está disponível.'; end if;
  return updated;
end $$;

create function public.cms_admin_inventory_units(p_search text default '',p_page integer default 0)
returns jsonb language sql stable security invoker set search_path='' as $$
  with units as materialized (
    select v.serial,v.received_at,v.storage_location,v.product_id,i.snapshot->>'model' model,
      i.snapshot->>'colour_name' colour,i.configuration->>'interior' interior,i.unit_price,o.currency,
      o.supplier_snapshot->>'name' supplier,o.number,o.id order_id,p.name,p.price,p.price_mode,p.promotional_price,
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
create index cms_sales_vehicle_ref_normalized on public.cms_sales(product_id,upper(btrim(vehicle_ref)))
  where completed_at is not null and vehicle_ref is not null;
create trigger procurement_location_audit after update of storage_location on public.cms_received_vehicles
for each row execute function luzion_private.audit_change();

revoke all on function public.cms_move_lead_stage(uuid,text,text),public.cms_set_vehicle_locations(text[],text),
  public.cms_admin_inventory_units(text,integer) from public,anon;
grant execute on function public.cms_move_lead_stage(uuid,text,text),public.cms_set_vehicle_locations(text[],text),
  public.cms_admin_inventory_units(text,integer) to authenticated;

create table public.cms_lead_proposals (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.cms_enquiries on delete cascade,
  product_id text references public.cms_products on delete set null,
  recipient text not null,
  product_name text not null,
  quantity integer not null check(quantity between 1 and 1000),
  unit_net numeric(12,2) not null check(unit_net between 0 and 9999999999),
  vat_rate numeric(5,2) not null check(vat_rate between 0 and 100),
  valid_until date not null,
  terms text not null default '' check(length(terms)<=3000),
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now()
);
create index cms_lead_proposals_lead on public.cms_lead_proposals(lead_id,created_at desc,id);
alter table public.cms_lead_proposals enable row level security;
revoke all on public.cms_lead_proposals from public,anon,authenticated;
grant select on public.cms_lead_proposals to authenticated;
create policy lead_proposal_read on public.cms_lead_proposals for select to authenticated using (
  (select luzion_private.has_role('admin','super')) or
  ((select luzion_private.has_role('commercial')) and exists(
    select from public.cms_enquiries e where e.id=lead_id and e.assigned_to=(select auth.uid())
  ))
);

create function public.cms_make_lead_proposal(p_id uuid,p_lead uuid,p_product text,p_quantity integer,
  p_unit_net numeric,p_vat_rate numeric,p_valid_until date,p_terms text)
returns uuid language plpgsql security definer set search_path='' as $$
declare manager boolean:=luzion_private.has_role('admin','super'); recipient_name text; model_name text;
  today date:=(now() at time zone 'Europe/Lisbon')::date;
begin
  select name into recipient_name from public.cms_enquiries where id=p_lead
    and (manager or (assigned_to=auth.uid() and luzion_private.has_role('commercial')));
  if not found then raise exception 'Acesso recusado' using errcode='42501'; end if;
  select name into model_name from public.cms_products where id=p_product and status<>'archived' and (manager or status='published');
  if not found then raise exception 'Selecione um produto disponível.'; end if;
  if p_valid_until is null or p_valid_until<today or p_valid_until>today+366 then
    raise exception 'A validade da proposta deve ficar entre hoje e os próximos 366 dias.';
  end if;
  insert into public.cms_lead_proposals(id,lead_id,product_id,recipient,product_name,quantity,unit_net,vat_rate,valid_until,terms,created_by)
    values(p_id,p_lead,p_product,recipient_name,model_name,p_quantity,p_unit_net,p_vat_rate,p_valid_until,coalesce(p_terms,''),auth.uid());
  return p_id;
end $$;
revoke all on function public.cms_make_lead_proposal(uuid,uuid,text,integer,numeric,numeric,date,text) from public,anon;
grant execute on function public.cms_make_lead_proposal(uuid,uuid,text,integer,numeric,numeric,date,text) to authenticated;
commit;
