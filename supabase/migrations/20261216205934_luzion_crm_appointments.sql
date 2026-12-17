begin;

-- A data e a hora representam a hora local da equipa em Portugal continental.
create table if not exists public.cms_crm_appointments (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.cms_enquiries(id) on delete cascade,
  kind text not null check (kind in ('visit','test_drive')),
  scheduled_on date not null check (isfinite(scheduled_on)),
  starts_at time not null check (starts_at < time '24:00'),
  place text not null default '' check (length(place)<=180),
  status text not null default 'scheduled' check (status in ('scheduled','done','cancelled')),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists cms_one_active_appointment on public.cms_crm_appointments(lead_id,kind)
  where status='scheduled';
create index if not exists cms_appointments_agenda on public.cms_crm_appointments(scheduled_on,starts_at)
  where status='scheduled';
create index if not exists cms_appointments_history on public.cms_crm_appointments(lead_id,created_at desc);
create index if not exists cms_appointments_creator on public.cms_crm_appointments(created_by);
alter table public.cms_crm_appointments enable row level security;
revoke all on public.cms_crm_appointments from public,anon,authenticated;
grant select,insert(lead_id,kind,scheduled_on,starts_at,place),
  update(scheduled_on,starts_at,place,status) on public.cms_crm_appointments to authenticated;

-- A visibilidade segue a política já instalada em cms_enquiries, mesmo após reatribuição.
do $policy$
begin
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='cms_crm_appointments' and policyname='cms_appointments_team') then
    create policy cms_appointments_team on public.cms_crm_appointments for all to authenticated
      using (exists(select 1 from public.cms_enquiries e where e.id=lead_id))
      with check (exists(select 1 from public.cms_enquiries e where e.id=lead_id));
  end if;
  -- Mantém as marcações concluídas e canceladas no histórico sem permitir reabri-las.
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='cms_crm_appointments' and policyname='cms_appointments_active') then
    create policy cms_appointments_active on public.cms_crm_appointments as restrictive for update to authenticated
      using (status='scheduled') with check (true);
  end if;
end
$policy$;

-- O invocador só pode agregar contactos que já consegue ler, sem expor o histórico da conversa.
create or replace function public.cms_contact_day()
returns jsonb language sql stable security invoker set search_path='' as $day$
with calendar as (select (now() at time zone 'Europe/Lisbon')::date as today),
leads as materialized (
  select id,name,status,follow_up,phone,product_id,created_at,location_zone,details->>'data_preferida' as preferred,
    details->>'horario_preferido' as slot
  from public.cms_enquiries
), ranked as (
  select id,name,status,phone,product_id,location_zone,follow_up,
    row_number() over(partition by status order by follow_up nulls last, created_at desc,id) as pos
  from leads where status<>'lost'
), agenda as (
  select e.id,e.name,a.kind,a.scheduled_on::text as day,to_char(a.starts_at,'HH24:MI') as slot,a.place
  from public.cms_crm_appointments a join leads e on a.lead_id=e.id
  where a.status='scheduled' and a.scheduled_on >= (select today from calendar)
  union all
  select e.id,e.name,'test_drive',e.preferred,e.slot,null
  from leads e where e.status='test_drive' and e.preferred ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    and pg_input_is_valid(e.preferred,'date')
    and e.preferred >= (select today::text from calendar)
    and not exists(select 1 from public.cms_crm_appointments a where a.lead_id=e.id and a.kind='test_drive')
)
select jsonb_build_object(
  'total',count(*),'active',count(*) filter(where status not in ('won','lost')),
  'today',count(*) filter(where follow_up=(select today from calendar) and status not in ('won','lost')),
  'due',count(*) filter(where follow_up<=(select today from calendar) and status not in ('won','lost')),
  'pipeline',coalesce((select jsonb_object_agg(status,n) from (select status,count(*) n from leads group by status) s),'{}'),
  'cards',coalesce((select jsonb_agg(r order by pos,status) from ranked r where pos<=3),'[]'),
  'tasks',coalesce((select jsonb_agg(t order by follow_up,id) from (
      select id,name,follow_up from leads where follow_up<=(select today from calendar) and status not in ('won','lost')
      order by follow_up,id limit 8) t),'[]'),
  'testDrives',(select count(*) from agenda where kind='test_drive'),
  'agenda',coalesce((select jsonb_agg(a order by day,slot,id,kind) from (
      select * from agenda order by day,slot,id,kind limit 30) a),'[]')
) from leads;
$day$;
revoke all on function public.cms_contact_day() from public,anon;
grant execute on function public.cms_contact_day() to authenticated;
commit;
