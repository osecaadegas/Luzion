begin;

alter table public.cms_traffic_visits add column visitor_id uuid;
alter table public.cms_traffic_visits add column campaign_id uuid references public.cms_campaigns on delete restrict;

create table public.cms_analytics_events (
  id uuid primary key,
  visit_id uuid not null references public.cms_traffic_visits on delete cascade,
  event text not null check (event in ('session_start','page_view','category_view','product_view','product_search','product_filter','whatsapp_click',
    'phone_click','email_click','contact_form_started','contact_form_submitted','financing_requested','test_drive_requested')),
  product_id text references public.cms_products on delete set null,
  category_id text references public.cms_categories on delete set null,
  path text not null check (length(path)<=500 and path ~ '^/([a-z0-9-]+/){0,12}$'),
  attribution jsonb not null default '{}' check (jsonb_typeof(attribution)='object' and octet_length(attribution::text)<=600),
  occurred_at timestamptz not null default now()
);
create index cms_events_date on public.cms_analytics_events(occurred_at,event);
create index cms_events_visit on public.cms_analytics_events(visit_id);
create index cms_events_product_date on public.cms_analytics_events(product_id,occurred_at) where product_id is not null;
alter table public.cms_analytics_events enable row level security;
revoke all on public.cms_analytics_events from public,anon,authenticated;
grant select,insert,delete on public.cms_analytics_events to service_role;

create function public.cms_ingest_event(
  p_event_id uuid,p_event text,p_id uuid,p_visitor uuid,p_entry text,p_path text,p_source text,
  p_country text,p_region text,p_city text,p_device text,p_attribution jsonb,p_product text,p_category text
) returns void language plpgsql security invoker set search_path = '' as $$
declare product_key text; category_key text; campaign_key uuid; entry_created boolean;
begin
  if p_event_id is null or p_id is null or p_visitor is null or p_event='session_start' then raise exception 'Evento inválido.'; end if;
  select id,category_id into product_key,category_key from public.cms_products
    where slug=p_product and status='published' and luzion_private.category_visible(category_id);
  if category_key is null and p_category is not null then
    select id into category_key from public.cms_categories where id=p_category and status='published' and luzion_private.category_visible(id);
  end if;
  if (p_event='product_view' and product_key is null) or (p_event='category_view' and category_key is null) then return; end if;
  select id into campaign_key from public.cms_campaigns
    where code=p_attribution->>'utm_campaign' and starts_on<=(now() at time zone 'Europe/Lisbon')::date
      and (ends_on is null or ends_on>=(now() at time zone 'Europe/Lisbon')::date);
  insert into public.cms_traffic_visits(visit_id,visitor_id,entry_path,source_host,country,region,city,device,campaign_id,page_views)
    values(p_id,p_visitor,p_entry,p_source,p_country,p_region,p_city,p_device,campaign_key,0)
    on conflict (visit_id) do nothing;
  entry_created:=found;
  if not entry_created and not exists(select 1 from public.cms_traffic_visits
    where visit_id=p_id and (visitor_id=p_visitor or visitor_id is null) and last_seen_at>=now()-interval '24 hours') then return; end if;
  insert into public.cms_analytics_events(id,visit_id,event,product_id,category_id,path,attribution)
    values(p_event_id,p_id,p_event,product_key,category_key,p_path,coalesce(p_attribution,'{}'))
    on conflict (id) do nothing;
  if found then
    update public.cms_traffic_visits set visitor_id=coalesce(visitor_id,p_visitor),last_seen_at=now(),
      page_views=least(page_views+case when p_event='page_view' then 1 else 0 end,20000)
      where visit_id=p_id;
    if entry_created then
      insert into public.cms_analytics_events(id,visit_id,event,product_id,category_id,path,attribution)
        values(gen_random_uuid(),p_id,'session_start',product_key,category_key,p_entry,coalesce(p_attribution,'{}'));
    end if;
  elsif entry_created then
    delete from public.cms_traffic_visits where visit_id=p_id;
  end if;
  if exists(select 1 from public.cms_traffic_visits where started_at<now()-interval '90 days')
    and pg_try_advisory_xact_lock(76842190) then
    delete from public.cms_traffic_visits where started_at<now()-interval '90 days';
  end if;
end $$;
alter table public.cms_traffic_visits drop constraint cms_traffic_visits_page_views_check;
alter table public.cms_traffic_visits add constraint cms_traffic_visits_page_views_check check (page_views between 0 and 20000);
grant usage on schema luzion_private to service_role;
grant execute on function luzion_private.category_visible(text) to service_role;
grant select on public.cms_products,public.cms_categories to service_role;
revoke all on function public.cms_ingest_event(uuid,text,uuid,uuid,text,text,text,text,text,text,text,jsonb,text,text)
  from public,anon,authenticated;
grant execute on function public.cms_ingest_event(uuid,text,uuid,uuid,text,text,text,text,text,text,text,jsonb,text,text)
  to service_role;

create function public.cms_business_report(p_start date,p_end date,p_product text default null,p_category text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb; first_at timestamptz; last_at timestamptz; prev_at timestamptz; prev_date date;
begin
  if not luzion_private.has_role('admin','super','analyst') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  if p_start is null or p_end is null or p_end<p_start or p_end-p_start>365 or p_end>(now() at time zone 'Europe/Lisbon')::date
    or (p_product is not null and length(p_product)>100) or (p_category is not null and length(p_category)>100) then raise exception 'Período inválido. Escolha até 366 dias.'; end if;
  prev_date:=p_start-(p_end-p_start+1);
  first_at:=p_start::timestamp at time zone 'Europe/Lisbon';
  last_at:=(p_end+1)::timestamp at time zone 'Europe/Lisbon';
  prev_at:=prev_date::timestamp at time zone 'Europe/Lisbon';
  with recursive category_scope(id) as (
    select id from public.cms_categories where id=p_category
    union all select c.id from public.cms_categories c join category_scope scope on c.parent_id=scope.id
  ), scoped_products as materialized (
    select id from public.cms_products where category_id in (select id from category_scope)
  ), recent_events as materialized (
    select e.*,v.visitor_id,v.campaign_id,v.source_host,v.device,v.country
    from public.cms_analytics_events e join public.cms_traffic_visits v on v.visit_id=e.visit_id
    where e.occurred_at>=prev_at and e.occurred_at<last_at and (p_product is null or e.product_id=p_product)
      and (p_category is null or e.category_id in (select id from category_scope))
  ), current_events as materialized (
    select * from recent_events where occurred_at>=first_at
  ), current_leads as materialized (
    select id,product_id,campaign_id,created_at from public.cms_enquiries
    where created_at>=first_at and created_at<last_at and (p_product is null or product_id=p_product) and (p_category is null or product_id in (select id from scoped_products))
  ), current_sales as materialized (
    select id,product_id,category_id,campaign_id,lead_id,sold_on,net_revenue,gross_profit
    from public.cms_sales where sold_on between p_start and p_end and (p_product is null or product_id=p_product)
      and (p_category is null or category_id in (select id from category_scope))
  ), daily_values as (
    select (occurred_at at time zone 'Europe/Lisbon')::date as day,count(*) as views,0::bigint as leads,0::numeric as revenue
      from current_events where event=case when p_product is null then 'page_view' else 'product_view' end group by 1
    union all
    select (created_at at time zone 'Europe/Lisbon')::date,0,count(*),0 from current_leads group by 1
    union all
    select sold_on,0,0,sum(net_revenue) from current_sales group by 1
  ), daily as (
    select p_start+i as day,coalesce(sum(x.views),0) as views,coalesce(sum(x.leads),0) as leads,coalesce(sum(x.revenue),0) as revenue
    from generate_series(0,p_end-p_start) as i left join daily_values x on x.day=p_start+i group by 1
  ), acquisition as (
    select coalesce(source_host,'Direto ou origem indisponível') as label,count(distinct visit_id) as value from current_events
    group by source_host order by value desc,label limit 12
  ), devices as (
    select device as label,count(distinct visit_id) as value from current_events group by device order by value desc
  ), countries as (
    select coalesce(country,'') as label,count(distinct visit_id) as value from current_events group by country order by value desc limit 12
  ), by_category as (
    select c.name as label,count(*) as value from current_sales s join public.cms_categories c on c.id=s.category_id
    group by c.id,c.name order by value desc,label limit 12
  ), by_campaign as (
    select c.id,c.name,c.code,c.actual_cost,c.starts_on,c.ends_on,
      (select count(distinct visit_id) from current_events where campaign_id=c.id) as sessions,
      (select count(*) from current_leads where campaign_id=c.id) as leads,
      (select count(*) from public.cms_enquiries where campaign_id=c.id and qualified_at>=first_at and qualified_at<last_at and (p_product is null or product_id=p_product) and (p_category is null or product_id in (select id from scoped_products))) as qualified,
      (select count(*) from current_sales where campaign_id=c.id) as sales,
      (select coalesce(sum(net_revenue),0) from current_sales where campaign_id=c.id) as revenue
      from public.cms_campaigns c where c.starts_on<=p_end and (c.ends_on is null or c.ends_on>=p_start)
  ), view_totals as (
    select product_id,count(*) as views from current_events where event='product_view' group by 1
  ), lead_totals as (
    select product_id,count(*) as leads from current_leads group by 1
  ), sale_totals as (
    select product_id,count(*) as sales,sum(net_revenue) as revenue,sum(gross_profit) as profit from current_sales group by 1
  ), products as (
    select p.id,p.name,p.slug,coalesce(v.views,0) as views,coalesce(l.leads,0) as leads,coalesce(s.sales,0) as sales,
      coalesce(s.revenue,0) as revenue,coalesce(s.profit,0) as profit
    from public.cms_products p left join view_totals v on v.product_id=p.id
      left join lead_totals l on l.product_id=p.id left join sale_totals s on s.product_id=p.id
    where v.views is not null or l.leads is not null or s.sales is not null
  )
  select jsonb_build_object(
    'visitors',(select count(distinct visitor_id) from current_events),
    'sessions',(select count(distinct visit_id) from current_events),
    'pageViews',(select count(*) from current_events where event='page_view'),
    'productViews',(select count(*) from current_events where event='product_view'),
    'contactClicks',(select count(*) from current_events where event in ('whatsapp_click','phone_click','email_click')),
    'formStarts',(select count(*) from current_events where event='contact_form_started'),
    'formSubmissions',(select count(*) from current_events where event='contact_form_submitted'),
    'leads',(select count(*) from current_leads),
    'qualified',(select count(*) from public.cms_enquiries where qualified_at>=first_at and qualified_at<last_at and (p_product is null or product_id=p_product) and (p_category is null or product_id in (select id from scoped_products))),
    'finance',(select count(*) from current_leads l join public.cms_enquiries e on e.id=l.id where e.details->>'tipo_pedido'='financiamento'),
    'testDrives',(select count(*) from current_leads l join public.cms_enquiries e on e.id=l.id where e.details->>'tipo_pedido'='test-drive'),
    'sales',(select count(*) from current_sales),
    'revenue',(select coalesce(sum(net_revenue),0) from current_sales),
    'profit',(select coalesce(sum(gross_profit),0) from current_sales),
    'averageOrder',(select avg(net_revenue) from current_sales),
    'leadDays',(select avg(s.sold_on-(l.created_at at time zone 'Europe/Lisbon')::date)
      from current_sales s join public.cms_enquiries l on l.id=s.lead_id),
    'linkedLeadsSold',(select count(distinct sale.lead_id) from current_leads l join public.cms_sales sale on sale.lead_id=l.id
      where sale.sold_on<=p_end and (p_product is null or sale.product_id=p_product)
      and (p_category is null or sale.category_id in (select id from category_scope))),
    'previous',jsonb_build_object(
      'sessions',(select count(distinct visit_id) from recent_events where occurred_at<first_at),
      'leads',(select count(*) from public.cms_enquiries where created_at>=prev_at and created_at<first_at and (p_product is null or product_id=p_product) and (p_category is null or product_id in (select id from scoped_products))),
      'sales',(select count(*) from public.cms_sales where sold_on>=prev_date and sold_on<p_start and (p_product is null or product_id=p_product) and (p_category is null or category_id in (select id from category_scope))),
      'revenue',(select coalesce(sum(net_revenue),0) from public.cms_sales where sold_on>=prev_date and sold_on<p_start and (p_product is null or product_id=p_product) and (p_category is null or category_id in (select id from category_scope)))),
    'daily',(select jsonb_agg(daily order by day) from daily),
    'acquisition',coalesce((select jsonb_agg(acquisition order by value desc,label) from acquisition),'[]'),
    'devices',coalesce((select jsonb_agg(devices order by value desc,label) from devices),'[]'),
    'countries',coalesce((select jsonb_agg(countries order by value desc,label) from countries),'[]'),
    'categories',coalesce((select jsonb_agg(by_category order by value desc,label) from by_category),'[]'),
    'campaigns',coalesce((select jsonb_agg(by_campaign order by sales desc,leads desc,name) from by_campaign),'[]'),
    'products',jsonb_build_object(
      'views',coalesce((select jsonb_agg(x) from (select * from products where views>0 order by views desc,name limit 12) x),'[]'),
      'leads',coalesce((select jsonb_agg(x) from (select * from products where leads>0 order by leads desc,name limit 12) x),'[]'),
      'sales',coalesce((select jsonb_agg(x) from (select * from products where sales>0 order by sales desc,name limit 12) x),'[]'),
      'margin',coalesce((select jsonb_agg(x) from (select *,round(100*profit/nullif(revenue,0),2) as margin from products
        where revenue>0 order by margin desc,name limit 12) x),'[]'))
  ) into result;
  return result;
end $$;
revoke all on function public.cms_business_report(date,date,text,text) from public,anon;
grant execute on function public.cms_business_report(date,date,text,text) to authenticated;

commit;
