begin;

-- Each team member can keep their existing personal monthly target on any device.
create table if not exists public.cms_sales_goals (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  goal_month date not null check (extract(day from goal_month) = 1),
  units integer not null check (units between 1 and 100000),
  primary key(user_id,goal_month)
);
alter table public.cms_sales_goals enable row level security;
revoke all on public.cms_sales_goals from public, anon, authenticated;
grant select,insert,update on public.cms_sales_goals to authenticated;
do $policy$
begin
  if not exists (select from pg_policies where schemaname='public' and tablename='cms_sales_goals' and policyname='own_sales_goals') then
    create policy own_sales_goals on public.cms_sales_goals to authenticated
      using (user_id=(select auth.uid()) and (select luzion_private.has_role('admin','super','analyst')))
      with check (user_id=(select auth.uid()) and (select luzion_private.has_role('admin','super','analyst')));
  end if;
end
$policy$;

-- The original report remains the source of the KPIs and all existing drill-downs.
-- Restricted tables stay private. Analysts see grouped units, never staff or partner details.
create or replace function luzion_private.sales_breakdown(p_from date,p_until date,p_category text,
  p_supplier uuid,p_channel text,p_affiliate uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare manager boolean:=luzion_private.has_role('admin','super'); overview jsonb; breakdown jsonb;
begin
  if auth.uid() is null or not (manager or luzion_private.has_role('analyst'))
    or (not manager and (p_supplier is not null or p_affiliate is not null)) then
    raise exception 'Acesso recusado' using errcode='42501';
  end if;
  overview:=public.cms_admin_overview(p_from,p_until,p_category,p_supplier,p_channel,p_affiliate);
  with recursive categories(id) as (
    select id from public.cms_categories where id=p_category
    union select c.id from public.cms_categories c join categories p on p.id=c.parent_id
  ), sales as materialized (
    select s.quantity,s.net_revenue,s.gross_profit,s.financing_status,s.product_id,p.name,
      coalesce(campaign.channel,e.source,'__direct__') as channel,
      case when manager then s.salesperson end as salesperson
    from public.cms_sales s
    join public.cms_products p on p.id=s.product_id
    left join public.cms_enquiries e on e.id=s.lead_id
    left join public.cms_campaigns campaign on campaign.id=coalesce(s.campaign_id,e.campaign_id)
    left join public.cms_affiliate_commissions c on c.sale_id=s.id
    left join public.cms_referral_codes r on r.id=e.referral_code_id
    where s.sold_on between p_from and p_until
      and (p_category is null or s.category_id in (select id from categories))
      and (p_supplier is null or exists(select from public.cms_supplier_models m where m.product_id=s.product_id and m.supplier_id=p_supplier))
      and (p_channel is null or coalesce(campaign.channel,e.source,'__direct__')=p_channel)
      and (p_affiliate is null or coalesce(c.affiliate_id,r.affiliate_id)=p_affiliate)
  )
  select jsonb_build_object(
    'byChannel',coalesce((select jsonb_agg(x order by units desc,label) from (
      select channel label,sum(quantity) units,sum(net_revenue) revenue from sales group by channel
    ) x),'[]'),
    'byProduct',coalesce((select jsonb_agg(x order by units desc,label) from (
      select name label,sum(quantity) units,sum(net_revenue) revenue,sum(gross_profit) profit from sales group by product_id,name
    ) x),'[]'),
    'byEmployee',case when manager then coalesce((select jsonb_agg(x order by units desc,label) from (
      select case when s.salesperson is null then 'Sem comercial'
        else coalesce(nullif(btrim(u.display_name),''),'Colaborador '||left(s.salesperson::text,8)) end label,
        sum(s.quantity) units,sum(s.net_revenue) revenue,sum(s.gross_profit) profit
      from sales s left join public.cms_users u on u.user_id=s.salesperson group by s.salesperson,u.display_name
    ) x),'[]') end,
    'financing',coalesce((select jsonb_object_agg(financing_status,total) from (
      select financing_status,count(*) total from sales group by financing_status
    ) x),'{}'),
    'partnerOptions',case when manager then coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name,id)
      from public.cms_affiliates),'[]') end
  ) into breakdown;
  return overview||breakdown;
end $$;

create or replace function public.cms_sales_breakdown(p_from date,p_until date,p_category text default null,
  p_supplier uuid default null,p_channel text default null,p_affiliate uuid default null)
returns jsonb language sql stable security invoker set search_path='' as $$
  select luzion_private.sales_breakdown(p_from,p_until,p_category,p_supplier,p_channel,p_affiliate)
$$;
revoke all on function public.cms_sales_breakdown(date,date,text,uuid,text,uuid),
  luzion_private.sales_breakdown(date,date,text,uuid,text,uuid) from public,anon;
grant execute on function public.cms_sales_breakdown(date,date,text,uuid,text,uuid),
  luzion_private.sales_breakdown(date,date,text,uuid,text,uuid) to authenticated;

-- A dedicated team-only aggregate avoids deriving commissions from the 500 most recent sales.
create or replace function luzion_private.partner_performance(p_start date,p_end date,p_affiliate uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare report jsonb; ranking jsonb; start_at timestamptz; end_at timestamptz;
begin
  if auth.uid() is null or not (luzion_private.referral_management() or luzion_private.referral_finance()) then
    raise exception 'Acesso recusado' using errcode='42501';
  end if;
  report:=public.cms_affiliate_report(p_start,p_end,p_affiliate);
  start_at:=p_start::timestamp at time zone 'Europe/Lisbon';
  end_at:=(p_end+1)::timestamp at time zone 'Europe/Lisbon';
  with codes as (
    select c.affiliate_id,array_agg(distinct c.code order by c.code) codes,count(e.id) leads
    from public.cms_referral_codes c left join public.cms_enquiries e on e.referral_code_id=c.id
      and e.created_at>=start_at and e.created_at<end_at
    where p_affiliate is null or c.affiliate_id=p_affiliate
    group by c.affiliate_id
  ), sales as (
    select x.affiliate_id,count(*) filter(where x.units>coalesce(adj.units,0)) sales,
      sum(case when x.stage='rejected' then 0 else x.amount-coalesce(adj.commission,0) end) commissions
    from public.cms_affiliate_commissions x join public.cms_sales s on s.id=x.sale_id
    left join lateral (select sum(units) units,sum(commission) commission
      from public.cms_affiliate_adjustments where sale_id=x.sale_id) adj on true
    where s.completed_at>=start_at and s.completed_at<end_at and (p_affiliate is null or x.affiliate_id=p_affiliate)
    group by x.affiliate_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'label',a.name,'codes',coalesce(c.codes,'{}'),
    'leads',coalesce(c.leads,0),'sales',coalesce(s.sales,0),'commissions',coalesce(s.commissions,0))
    order by coalesce(s.sales,0) desc,coalesce(c.leads,0) desc,a.name,a.id),'[]') into ranking
  from public.cms_affiliates a left join codes c on c.affiliate_id=a.id left join sales s on s.affiliate_id=a.id
  where p_affiliate is null or a.id=p_affiliate;
  return report||jsonb_build_object('partnerRanking',ranking);
end $$;
create or replace function public.cms_partner_performance(p_start date,p_end date,p_affiliate uuid default null)
returns jsonb language sql stable security invoker set search_path='' as $$
  select luzion_private.partner_performance(p_start,p_end,p_affiliate)
$$;
revoke all on function public.cms_partner_performance(date,date,uuid),
  luzion_private.partner_performance(date,date,uuid) from public,anon;
grant execute on function public.cms_partner_performance(date,date,uuid),
  luzion_private.partner_performance(date,date,uuid) to authenticated;
commit;
