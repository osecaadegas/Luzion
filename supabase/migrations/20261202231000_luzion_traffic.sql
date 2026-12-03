create table public.cms_traffic_visits (
  visit_id uuid primary key,
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  entry_path text not null check (entry_path ~ '^/([a-z0-9-]+/){0,12}$' and length(entry_path) <= 500),
  source_host text check (length(source_host) <= 200 and source_host ~ '^[a-z0-9.-]+$'),
  country text check (country ~ '^[A-Z]{2}$'),
  region text check (length(region) <= 100),
  city text check (length(city) <= 100),
  device text not null check (device in ('mobile','tablet','desktop','unknown')),
  page_views integer not null default 1 check (page_views between 1 and 20000)
);

create index cms_traffic_by_start on public.cms_traffic_visits (started_at desc, visit_id desc);
alter table public.cms_traffic_visits enable row level security;
revoke all on public.cms_traffic_visits from public, anon, authenticated;
grant select on public.cms_traffic_visits to authenticated;
grant select,insert,update,delete on public.cms_traffic_visits to service_role;
create policy cms_traffic_admin_read on public.cms_traffic_visits for select to authenticated
  using ((select luzion_private.has_role('super','admin')));

create function public.cms_record_visit(
  p_id uuid, p_path text, p_source text, p_country text, p_region text, p_city text, p_device text
) returns void language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.cms_traffic_visits (visit_id,entry_path,source_host,country,region,city,device)
    values (p_id,p_path,p_source,p_country,p_region,p_city,p_device)
    on conflict (visit_id) do update
      set page_views = least(public.cms_traffic_visits.page_views + 1,20000), last_seen_at = now()
      where public.cms_traffic_visits.last_seen_at >= now() - interval '24 hours';
  if exists (select 1 from public.cms_traffic_visits where started_at < now() - interval '90 days')
    and pg_catalog.pg_try_advisory_xact_lock(76842190) then
    delete from public.cms_traffic_visits where started_at < now() - interval '90 days';
  end if;
end;
$$;

revoke all on function public.cms_record_visit(uuid,text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.cms_record_visit(uuid,text,text,text,text,text,text) to service_role;

create function public.cms_traffic_report(p_days integer, p_page integer, p_device text default null)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/Lisbon')::date;
  first_day date;
  previous_from timestamptz;
  current_from timestamptz;
  result jsonb;
begin
  if not luzion_private.has_role('super','admin') then
    raise exception 'Permission denied' using errcode = '42501';
  end if;
  if p_days is null or p_days not in (7,30,90) or p_page is null or p_page not between 0 and 1000000
    or (p_device is not null and p_device not in ('mobile','tablet','desktop','unknown')) then
    raise exception 'Invalid report parameters' using errcode = '22023';
  end if;
  first_day := today - (p_days - 1);
  current_from := first_day::timestamp at time zone 'Europe/Lisbon';
  previous_from := (first_day - p_days)::timestamp at time zone 'Europe/Lisbon';
  with traffic as materialized (
    select * from public.cms_traffic_visits
    where started_at >= current_from and started_at <= now()
      and started_at >= now() - interval '90 days'
      and (p_device is null or device = p_device)
  ), daily as (
    select (started_at at time zone 'Europe/Lisbon')::date as day, count(*) as count
    from traffic group by 1
  ), locations as (
    select country, region, city, count(*) as count
    from traffic group by 1,2,3 order by count desc,country,region,city limit 10
  ), origins as (
    select source_host as label, count(*) as count from traffic group by 1 order by count desc,label limit 10
  ), devices as (
    select device as label, count(*) as count from traffic group by 1 order by count desc,label
  ), recent as (
    select started_at, entry_path, source_host, country, region, city, device, page_views
    from traffic order by started_at desc,visit_id desc limit 25 offset (p_page::bigint * 25)
  )
  select jsonb_build_object(
    'total',(select count(*) from traffic),
    'pageViews',(select coalesce(sum(page_views),0) from traffic),
    'previous',case when p_days <= 30 then (
      select count(*) from public.cms_traffic_visits where started_at >= previous_from
      and started_at <= (((now() at time zone 'Europe/Lisbon') - make_interval(days => p_days)) at time zone 'Europe/Lisbon')
      and (p_device is null or device = p_device)
    ) end,
    'locations',coalesce((select jsonb_agg(locations order by count desc,country,region,city) from locations),'[]'),
    'origins',coalesce((select jsonb_agg(origins order by count desc,label) from origins),'[]'),
    'devices',coalesce((select jsonb_agg(devices order by count desc,label) from devices),'[]'),
    'daily',(select jsonb_agg(jsonb_build_object('date',first_day + offset_day,'count',coalesce(daily.count,0)) order by offset_day)
      from generate_series(0,p_days - 1) as offset_day left join daily on daily.day = first_day + offset_day),
    'visits',coalesce((select jsonb_agg(recent) from recent),'[]')
  ) into result;
  return result;
end;
$$;

revoke all on function public.cms_traffic_report(integer,integer,text) from public, anon, authenticated;
grant execute on function public.cms_traffic_report(integer,integer,text) to authenticated;
