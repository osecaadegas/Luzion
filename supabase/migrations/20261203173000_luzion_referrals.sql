begin;

create table public.cms_affiliates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users on delete set null,
  email text not null unique check (email=lower(btrim(email)) and length(email) between 5 and 254),
  name text not null check (length(btrim(name)) between 1 and 150),
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.cms_referral_codes (
  id uuid primary key default gen_random_uuid(),
  affiliate_id uuid not null references public.cms_affiliates on delete restrict,
  campaign_id uuid references public.cms_campaigns on delete restrict,
  code text not null unique check (code ~ '^[A-Z0-9][A-Z0-9-]{2,39}$'),
  destination text not null default '/produtos/' check (destination ~ '^/([a-z0-9][a-z0-9-]*/){0,12}$'
    and destination !~ '^/(admin|api|assets|account|parceiros|r|media)(/|$)'),
  platform text not null default '' check (length(platform)<=60),
  product_id text references public.cms_products on delete restrict,
  category_id text references public.cms_categories on delete restrict,
  rate numeric(12,2) not null check (rate>=0),
  overrides jsonb not null default '{}' check (jsonb_typeof(overrides)='object'),
  tiers jsonb not null default '{}' check (jsonb_typeof(tiers)='object'),
  discount numeric(12,2) check (discount>0),
  existing_customers boolean not null default false,
  window_days integer not null default 90 check (window_days between 1 and 180),
  starts_on date not null default ((now() at time zone 'Europe/Lisbon')::date),
  ends_on date check (ends_on>=starts_on),
  status text not null default 'active' check (status in ('active','inactive','archived')),
  notes text not null default '' check (length(notes)<=1000),
  revision integer not null default 1,
  updated_at timestamptz not null default now()
);
create index cms_referral_codes_affiliate on public.cms_referral_codes(affiliate_id);
create table public.cms_referral_visits (
  id uuid primary key default gen_random_uuid(),
  code_id uuid not null references public.cms_referral_codes on delete restrict,
  visitor_id uuid not null,
  customer_id uuid references auth.users on delete set null,
  landing text not null check (length(landing)<=250),
  source text check (length(source)<=200),
  utm jsonb not null default '{}',
  clicked_at timestamptz not null default now(),
  expires_at timestamptz not null,
  unique(code_id,visitor_id)
);
create index cms_referral_visits_customer on public.cms_referral_visits(customer_id,clicked_at);
create table public.cms_referral_clicks (
  id uuid primary key,
  visit_id uuid not null references public.cms_referral_visits on delete cascade,
  clicked_at timestamptz not null default now()
);
create index cms_referral_clicks_period on public.cms_referral_clicks(clicked_at,visit_id);
create table public.cms_customer_profiles (
  user_id uuid primary key references auth.users on delete cascade,
  name text not null default '' check (length(name)<=150),
  phone text not null default '' check (length(phone)<=80)
);
create table public.cms_customer_favourites (
  user_id uuid not null references auth.users on delete cascade,
  product_id text not null references public.cms_products on delete cascade,
  primary key(user_id,product_id)
);
alter table public.cms_enquiries add column customer_id uuid references auth.users on delete set null,
  add column referral_code_id uuid references public.cms_referral_codes on delete restrict,
  add column referral_visit_id uuid references public.cms_referral_visits on delete set null,
  add column referral_at timestamptz,
  add column referral_reference uuid unique;
create index cms_enquiries_referral_code on public.cms_enquiries(referral_code_id,created_at);
create index cms_enquiries_customer_id on public.cms_enquiries(customer_id,created_at);
alter table public.cms_sales add column completed_at timestamptz,
  add column customer_id uuid references auth.users on delete set null,
  add column referral_code_id uuid references public.cms_referral_codes on delete restrict,
  add column vehicle_ref text check (length(vehicle_ref)<=80),
  add column financing_status text not null default 'not_applicable' check (financing_status in ('not_applicable','pending','approved','declined')),
  add column delivery_status text not null default 'pending' check (delivery_status in ('pending','scheduled','delivered')),
  add constraint cms_completed_sales_paid check (completed_at is null or payment_status='paid');
create index cms_sales_referral on public.cms_sales(referral_code_id,completed_at);
create table public.cms_referral_references (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid not null references public.cms_referral_visits on delete cascade,
  product_id text references public.cms_products on delete set null,
  enquiry_id uuid unique references public.cms_enquiries on delete set null,
  created_at timestamptz not null default now()
);
create table public.cms_affiliate_payouts (
  id uuid primary key default gen_random_uuid(),
  affiliate_id uuid not null references public.cms_affiliates on delete restrict,
  reference text not null check (length(btrim(reference)) between 1 and 150),
  receipt_path text,
  amount numeric(17,2) not null check (amount>0),
  recorded_by uuid references auth.users on delete set null,
  paid_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  unique(affiliate_id,reference)
);
create table public.cms_affiliate_commissions (
  sale_id uuid primary key references public.cms_sales on delete restrict,
  affiliate_id uuid not null references public.cms_affiliates on delete restrict,
  code_id uuid not null references public.cms_referral_codes on delete restrict,
  agreement_revision integer not null,
  unit_rate numeric(12,2) not null check (unit_rate>=0),
  units integer not null check (units>0),
  amount numeric(17,2) not null,
  revenue numeric(17,2) not null,
  gross_profit numeric(17,2) not null,
  stage text not null default 'pending' check (stage in ('pending','review','approved','scheduled','paid','rejected','reversed')),
  payout_id uuid references public.cms_affiliate_payouts on delete restrict,
  created_at timestamptz not null default now()
);
create index cms_commissions_affiliate on public.cms_affiliate_commissions(affiliate_id,created_at);
create table public.cms_affiliate_adjustments (
  id uuid primary key,
  sale_id uuid not null references public.cms_affiliate_commissions on delete restrict,
  units integer not null check (units>0),
  commission numeric(17,2) not null check (commission>=0),
  revenue numeric(17,2) not null check (revenue>=0),
  profit_reduction numeric(17,2) not null,
  reason text not null check (length(btrim(reason)) between 3 and 500),
  recovery_payout_id uuid references public.cms_affiliate_payouts on delete restrict,
  created_at timestamptz not null default now()
);
create index cms_referral_adjustments_sale on public.cms_affiliate_adjustments(sale_id);

do $$
declare relation text;
begin
  foreach relation in array array['cms_affiliates','cms_referral_codes','cms_referral_visits','cms_referral_clicks',
    'cms_customer_profiles','cms_customer_favourites','cms_referral_references','cms_affiliate_payouts',
    'cms_affiliate_commissions','cms_affiliate_adjustments']
  loop
    execute format('alter table public.%I enable row level security',relation);
    execute format('revoke all on public.%I from public,anon,authenticated',relation);
    if relation in ('cms_affiliates','cms_referral_codes','cms_affiliate_payouts','cms_affiliate_commissions','cms_affiliate_adjustments') then
      execute format('create trigger cms_audit_change after insert or update on public.%I for each row execute function luzion_private.audit_change()',relation);
    end if;
  end loop;
end $$;

alter table public.cms_users drop constraint cms_users_role_check;
alter table public.cms_users add constraint cms_users_role_check
  check (role in ('super','admin','manager','commercial','editor','analyst','affiliate_manager','finance_manager'));
alter table public.cms_enquiries drop constraint cms_enquiries_status_check;
alter table public.cms_enquiries add constraint cms_enquiries_status_check
  check (status in ('new','contacted','qualified','test_drive','proposal','finance','negotiation','won','lost'));

create function luzion_private.referral_management() returns boolean language sql stable set search_path='' as $$
  select luzion_private.has_role('super','admin','affiliate_manager')
$$;
create function luzion_private.referral_finance() returns boolean language sql stable set search_path='' as $$
  select luzion_private.has_role('super','admin','finance_manager')
$$;
create function luzion_private.referral_code_active(c public.cms_referral_codes) returns boolean language sql stable set search_path='' as $$
  select c.status='active' and c.starts_on<=(now() at time zone 'Europe/Lisbon')::date
    and (c.ends_on is null or c.ends_on>=(now() at time zone 'Europe/Lisbon')::date)
    and exists(select 1 from public.cms_affiliates a where a.id=c.affiliate_id and a.enabled)
$$;
create function luzion_private.referral_eligible(c public.cms_referral_codes,p_product text) returns boolean
language sql stable set search_path='' as $$
  with recursive ancestry(id,parent_id) as (
    select cat.id,cat.parent_id from public.cms_products p join public.cms_categories cat on cat.id=p.category_id where p.id=p_product
    union all select cat.id,cat.parent_id from public.cms_categories cat join ancestry a on a.parent_id=cat.id
  )
  select (c.product_id is null or c.product_id=p_product)
    and (c.category_id is null or c.category_id in (select id from ancestry))
$$;

create function public.cms_save_affiliate(p_id uuid,p_name text,p_email text,p_enabled boolean) returns uuid
language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
  if not luzion_private.referral_management() then raise exception 'Acesso recusado' using errcode='42501'; end if;
  if lower(btrim(p_email)) !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Indique um email válido.'; end if;
  if p_id is null then
    insert into public.cms_affiliates(name,email,enabled) values(btrim(p_name),lower(btrim(p_email)),p_enabled) returning id into result;
  else
    update public.cms_affiliates set name=btrim(p_name),email=lower(btrim(p_email)),enabled=p_enabled,
      user_id=case when email=lower(btrim(p_email)) then user_id end
      where id=p_id returning id into result;
  end if;
  return result;
end $$;

create function public.cms_save_referral_code(p_id uuid,p_values jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare item public.cms_referral_codes; existing public.cms_referral_codes; result uuid; override record;
begin
  if not luzion_private.referral_management() then raise exception 'Acesso recusado' using errcode='42501'; end if;
  item:=jsonb_populate_record(null::public.cms_referral_codes,p_values);
  item.code:=upper(btrim(item.code));
  item.overrides:=coalesce(item.overrides,'{}');
  item.tiers:=coalesce(item.tiers,'{}');
  item.existing_customers:=coalesce(item.existing_customers,false);
  for override in select * from jsonb_each(item.overrides) loop
    if jsonb_typeof(override.value)<>'number' or (override.value::text)::numeric not between 0 and 9999999999.99
      or not exists(select 1 from public.cms_products p where p.id=override.key and luzion_private.referral_eligible(item,p.id)) then
      raise exception 'Cada comissão especial deve ter um produto elegível e um valor válido.';
    end if;
  end loop;
  for override in select * from jsonb_each(item.tiers) loop
    if override.key !~ '^[1-9][0-9]{0,4}$' or jsonb_typeof(override.value)<>'number'
      or (override.value::text)::numeric not between 0 and 9999999999.99 then
      raise exception 'Cada escalão deve ter uma quantidade mínima e um valor válidos.';
    end if;
  end loop;
  if p_id is null then
    insert into public.cms_referral_codes(affiliate_id,campaign_id,code,destination,platform,product_id,category_id,rate,overrides,
      tiers,discount,existing_customers,window_days,starts_on,ends_on,status,notes)
    values(item.affiliate_id,item.campaign_id,item.code,item.destination,item.platform,item.product_id,item.category_id,item.rate,item.overrides,
      item.tiers,item.discount,item.existing_customers,item.window_days,item.starts_on,item.ends_on,item.status,item.notes) returning id into result;
  else
    select * into existing from public.cms_referral_codes where id=p_id for update;
    if not found or existing.revision is distinct from item.revision then raise exception 'Este código foi alterado. Atualize os dados.'; end if;
    if existing.affiliate_id<>item.affiliate_id then raise exception 'Crie um novo código para outro parceiro.'; end if;
    update public.cms_referral_codes set campaign_id=item.campaign_id,code=item.code,destination=item.destination,platform=item.platform,
      product_id=item.product_id,category_id=item.category_id,rate=item.rate,overrides=item.overrides,tiers=item.tiers,
      discount=item.discount,existing_customers=item.existing_customers,window_days=item.window_days,
      starts_on=item.starts_on,ends_on=item.ends_on,status=item.status,notes=item.notes,revision=revision+1,updated_at=now()
      where id=p_id returning id into result;
  end if;
  return result;
end $$;

create function public.cms_resolve_referral(p_code text) returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('code',c.code,'destination',c.destination,'discount',
    case when luzion_private.referral_code_active(c) then c.discount end,'status',
    case when luzion_private.referral_code_active(c) then 'active'
      when c.ends_on<(now() at time zone 'Europe/Lisbon')::date then 'expired' else 'inactive' end)
  from public.cms_referral_codes c where c.code=upper(btrim(p_code))
$$;
create function public.cms_record_referral(p_code text,p_visitor uuid,p_selected uuid,p_landing text,p_source text,p_utm jsonb,p_event uuid default gen_random_uuid())
returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.cms_referral_codes; selected public.cms_referral_visits; result uuid;
begin
  select * into c from public.cms_referral_codes where code=upper(btrim(p_code));
  if not found or not luzion_private.referral_code_active(c) then return null; end if;
  select * into selected from public.cms_referral_visits where id=p_selected and visitor_id=p_visitor and expires_at>now();
  insert into public.cms_referral_visits(code_id,visitor_id,landing,source,utm,expires_at)
  values(c.id,p_visitor,left(p_landing,250),left(p_source,200),p_utm,now()+make_interval(days=>c.window_days))
  on conflict(code_id,visitor_id) do update set clicked_at=now(),expires_at=excluded.expires_at,landing=excluded.landing,
    source=excluded.source,utm=excluded.utm,customer_id=null
    where public.cms_referral_visits.expires_at<=now() returning id into result;
  if result is null then select id into result from public.cms_referral_visits where code_id=c.id and visitor_id=p_visitor; end if;
  insert into public.cms_referral_clicks(id,visit_id) values(p_event,result) on conflict(id) do nothing;
  return jsonb_build_object('id',coalesce(selected.id,result),'code',coalesce(
    (select code from public.cms_referral_codes where id=selected.code_id),c.code),
    'max_age',greatest(1,extract(epoch from coalesce(selected.expires_at,(select expires_at from public.cms_referral_visits where id=result))-now())::int));
end $$;

create function public.cms_bind_referral(p_visit uuid,p_customer uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare visit public.cms_referral_visits; account record; for_existing boolean;
begin
  select email,created_at into account from auth.users where id=p_customer for update;
  if not found then return false; end if;
  select * into visit from public.cms_referral_visits where id=p_visit and expires_at>now() for update;
  if not found or (visit.customer_id is not null and visit.customer_id<>p_customer) then return false; end if;
  if visit.customer_id=p_customer then return true; end if;
  select existing_customers into for_existing from public.cms_referral_codes where id=visit.code_id;
  if (not for_existing and (account.created_at<visit.clicked_at
    or exists(select 1 from public.cms_enquiries where lower(email)=lower(account.email) and created_at<visit.clicked_at)))
    or exists(select 1 from public.cms_referral_visits where customer_id=p_customer)
    or exists(select 1 from public.cms_referral_codes c join public.cms_affiliates a on a.id=c.affiliate_id
      where c.id=visit.code_id and (a.user_id=p_customer or a.email=lower(account.email))) then return false; end if;
  update public.cms_referral_visits set customer_id=p_customer where id=p_visit;
  return true;
end $$;

create function luzion_private.attach_referral(p_lead uuid,p_code text,p_visit uuid,p_reason text,p_manual boolean)
returns void language plpgsql set search_path='' as $$
declare enquiry public.cms_enquiries; prior public.cms_enquiries; c public.cms_referral_codes; visit public.cms_referral_visits;
begin
  select * into enquiry from public.cms_enquiries where id=p_lead for update;
  if not found then raise exception 'Contacto indisponível.'; end if;
  if enquiry.referral_code_id is not null and not p_manual then return; end if;
  if p_manual and exists(select 1 from public.cms_sales where lead_id=p_lead and completed_at is not null) then
    raise exception 'Uma venda concluída já fixou a atribuição deste contacto.';
  end if;
  if not p_manual and p_visit is not null then
    select * into visit from public.cms_referral_visits
      where (id=p_visit or (enquiry.customer_id is not null and customer_id=enquiry.customer_id))
        and expires_at>now() and (customer_id is null or customer_id=enquiry.customer_id)
      order by (customer_id is not null) desc,clicked_at limit 1;
    if enquiry.customer_id is not null and visit.customer_id is null then visit.id:=null; visit.code_id:=null; end if;
  end if;
  if not p_manual and (enquiry.customer_id is not null or visit.id is not null) then
    perform pg_advisory_xact_lock(hashtextextended(coalesce(enquiry.customer_id::text,visit.id::text),901));
    select * into prior from public.cms_enquiries e where e.id<>enquiry.id and e.referral_code_id is not null
      and ((enquiry.customer_id is not null and e.customer_id=enquiry.customer_id)
        or (visit.id is not null and e.referral_visit_id=visit.id and lower(e.email)=lower(enquiry.email)))
      order by e.referral_at,e.id limit 1;
  end if;
  if prior.referral_code_id is not null then
    select * into c from public.cms_referral_codes where id=prior.referral_code_id;
  end if;
  if c.id is null and visit.code_id is not null then
    select * into c from public.cms_referral_codes where id=visit.code_id;
  elsif c.id is null and nullif(btrim(p_code),'') is not null then
    select * into c from public.cms_referral_codes where code=upper(btrim(p_code));
    if not found or not luzion_private.referral_code_active(c) then raise exception 'Código de referência inválido, inativo ou expirado.'; end if;
  end if;
  if c.id is null then return; end if;
  if enquiry.product_id is not null and not luzion_private.referral_eligible(c,enquiry.product_id) then
    if visit.id is not null then return; end if;
    raise exception 'O código não é elegível para este produto.';
  end if;
  if exists(select 1 from public.cms_affiliates where id=c.affiliate_id and (user_id=enquiry.customer_id or email=lower(enquiry.email))) then
    if visit.id is not null then return; end if;
    raise exception 'O parceiro não pode referenciar a própria compra.';
  end if;
  if not p_manual and not c.existing_customers and prior.id is null and exists(select 1 from public.cms_enquiries previous where previous.id<>enquiry.id
    and previous.created_at<=coalesce(visit.clicked_at,enquiry.created_at)
    and ((enquiry.customer_id is not null and previous.customer_id=enquiry.customer_id)
      or (enquiry.email is not null and lower(previous.email)=lower(enquiry.email)))) then return; end if;
  update public.cms_enquiries set referral_code_id=c.id,referral_visit_id=coalesce(prior.referral_visit_id,visit.id),
    referral_at=coalesce(prior.referral_at,visit.clicked_at,now()),campaign_id=coalesce(c.campaign_id,campaign_id) where id=p_lead;
  insert into public.cms_audit(actor,entity,operation,previous,current) values(auth.uid(),'cms_referral_attribution','UPDATE',
    jsonb_build_object('code',enquiry.referral_code_id),jsonb_build_object('lead',p_lead,'code',c.id,'reason',p_reason));
end $$;

create function public.cms_referral_enquiry(p_row jsonb,p_code text,p_visit uuid,p_customer uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare item public.cms_enquiries; inserted uuid;
begin
  item:=jsonb_populate_record(null::public.cms_enquiries,p_row);
  insert into public.cms_enquiries(id,name,email,phone,company,message,details,product_id,campaign_id,source,customer_id)
  values(item.id,item.name,item.email,item.phone,item.company,item.message,item.details,item.product_id,item.campaign_id,item.source,p_customer)
  on conflict (id) do nothing returning id into inserted;
  if inserted is null then return false; end if;
  perform luzion_private.attach_referral(item.id,p_code,p_visit,'Pedido do website',false);
  return true;
end $$;

create function public.cms_reassign_referral(p_lead uuid,p_code text,p_reference uuid,p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare ref public.cms_referral_references;
begin
  if not luzion_private.referral_management() then raise exception 'Acesso recusado' using errcode='42501'; end if;
  if coalesce(length(btrim(p_reason)),0) not between 3 and 500 then raise exception 'Indique o motivo da revisão.'; end if;
  if p_reference is not null then
    select * into ref from public.cms_referral_references where id=p_reference for update;
    if not found or (ref.enquiry_id is not null and ref.enquiry_id<>p_lead) then raise exception 'Referência indisponível.'; end if;
    if ref.product_id is not null and exists(select 1 from public.cms_enquiries where id=p_lead and product_id<>ref.product_id) then
      raise exception 'A referência corresponde a outro produto.';
    end if;
    select code into p_code from public.cms_referral_codes where id=(select code_id from public.cms_referral_visits
      where id=ref.visit_id and expires_at>now());
    if p_code is null then raise exception 'A referência expirou.'; end if;
  end if;
  if nullif(btrim(p_code),'') is null then raise exception 'Indique um código ou uma referência.'; end if;
  perform luzion_private.attach_referral(p_lead,p_code,null,btrim(p_reason),true);
  if p_reference is not null then
    update public.cms_referral_references set enquiry_id=p_lead where id=p_reference;
    update public.cms_enquiries set referral_reference=p_reference where id=p_lead;
  end if;
end $$;

create function public.cms_referral_contact_reference(p_visit uuid,p_product text) returns uuid
language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
  if not exists(select 1 from public.cms_referral_visits where id=p_visit and expires_at>now()) then return null; end if;
  insert into public.cms_referral_references(visit_id,product_id)
  values(p_visit,(select id from public.cms_products where id=p_product and status='published'))
  returning id into result;
  return result;
end $$;

create function public.cms_prune_referral_events() returns void
language plpgsql security definer set search_path='' as $$
begin
  delete from public.cms_referral_clicks where clicked_at<now()-interval '400 days';
  delete from public.cms_referral_visits v where v.expires_at<now()-interval '400 days'
    and not exists(select 1 from public.cms_enquiries e where e.referral_visit_id=v.id);
  update public.cms_referral_visits set customer_id=null,utm='{}',source=null
    where expires_at<now()-interval '400 days' and (customer_id is not null or utm<>'{}' or source is not null);
end $$;
revoke all on function public.cms_prune_referral_events() from public,anon,authenticated;
grant execute on function public.cms_prune_referral_events() to service_role;

revoke all on function luzion_private.referral_management(),luzion_private.referral_finance(),
  luzion_private.referral_code_active(public.cms_referral_codes),luzion_private.referral_eligible(public.cms_referral_codes,text),
  luzion_private.attach_referral(uuid,text,uuid,text,boolean) from public,anon,authenticated;
revoke all on function public.cms_save_affiliate(uuid,text,text,boolean),public.cms_save_referral_code(uuid,jsonb),
  public.cms_resolve_referral(text),public.cms_record_referral(text,uuid,uuid,text,text,jsonb,uuid),public.cms_bind_referral(uuid,uuid),
  public.cms_referral_enquiry(jsonb,text,uuid,uuid),public.cms_reassign_referral(uuid,text,uuid,text),
  public.cms_referral_contact_reference(uuid,text) from public,anon,authenticated;
grant execute on function public.cms_save_affiliate(uuid,text,text,boolean),public.cms_save_referral_code(uuid,jsonb),
  public.cms_reassign_referral(uuid,text,uuid,text) to authenticated;
grant execute on function public.cms_resolve_referral(text),public.cms_record_referral(text,uuid,uuid,text,text,jsonb,uuid),
  public.cms_bind_referral(uuid,uuid),public.cms_referral_enquiry(jsonb,text,uuid,uuid),public.cms_referral_contact_reference(uuid,text) to service_role;

commit;
