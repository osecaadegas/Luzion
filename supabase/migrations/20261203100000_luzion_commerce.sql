begin;

alter table public.cms_users drop constraint cms_users_role_check;
alter table public.cms_users add constraint cms_users_role_check
  check (role in ('super','admin','manager','commercial','editor','analyst'));
alter table public.cms_users add column display_name text check (length(display_name) <= 120);
create function luzion_private.keep_last_super() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.role='super' and old.enabled then
    if tg_op='UPDATE' and new.role='super' and new.enabled then return new; end if;
    perform pg_advisory_xact_lock(5270782);
    if not exists(select 1 from public.cms_users where role='super' and enabled and user_id<>old.user_id) then
      raise exception 'Mantenha pelo menos um superadministrador ativo.';
    end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
revoke all on function luzion_private.keep_last_super() from public;
create trigger cms_keep_last_super before update of role,enabled or delete on public.cms_users
  for each row execute function luzion_private.keep_last_super();

create or replace function luzion_private.has_role(variadic roles text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.cms_users where user_id = auth.uid() and enabled
    and (role = any(roles) or (role = 'manager' and 'admin' = any(roles))))
$$;

create table public.cms_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 150),
  code text not null unique check (code ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
  channel text not null check (channel in ('paid','social','partner','email','organic','other')),
  partner text check (length(partner) <= 150),
  budget numeric(12,2) check (budget >= 0),
  actual_cost numeric(12,2) check (actual_cost >= 0),
  starts_on date not null,
  ends_on date check (ends_on >= starts_on)
);

alter table public.cms_enquiries alter column email drop not null;
alter table public.cms_enquiries add constraint cms_enquiry_contact_required
  check (email is not null or length(btrim(coalesce(phone,''))) >= 5);
alter table public.cms_enquiries add column campaign_id uuid references public.cms_campaigns on delete restrict,
  add column estimated_value numeric(12,2) check (estimated_value >= 0),
  add column qualified_at timestamptz;
create index cms_enquiries_period on public.cms_enquiries (created_at desc,id);
create index cms_enquiries_product on public.cms_enquiries (product_id,created_at desc);
create index cms_enquiries_campaign on public.cms_enquiries (campaign_id,created_at desc);
create index cms_enquiries_email on public.cms_enquiries (lower(email));
create index cms_enquiries_phone on public.cms_enquiries (phone);

create table public.cms_lead_activity (
  id bigint generated always as identity primary key,
  lead_id uuid not null references public.cms_enquiries on delete cascade,
  actor uuid references auth.users on delete set null,
  event text not null check (event in ('lead_created','lead_qualified','proposal_sent','stage_changed','follow_up_changed','assignment_changed','notes_changed')),
  stage text not null,
  occurred_at timestamptz not null default now()
);
create index cms_lead_activity_lead on public.cms_lead_activity (lead_id, occurred_at desc);
create index cms_lead_activity_event on public.cms_lead_activity (event, occurred_at);

create table public.cms_product_operations (
  product_id text primary key references public.cms_products on delete cascade,
  unit_cost numeric(12,2) check (unit_cost >= 0),
  low_stock integer not null default 0 check (low_stock >= 0)
);

create table public.cms_reservations (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.cms_products on delete restrict,
  lead_id uuid references public.cms_enquiries on delete set null,
  quantity integer not null check (quantity between 1 and 100000),
  status text not null default 'active' check (status in ('active','released','consumed')),
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create index cms_reservations_open on public.cms_reservations (product_id) where status='active';

create table public.cms_sales (
  id uuid primary key,
  product_id text not null references public.cms_products on delete restrict,
  category_id text not null references public.cms_categories on delete restrict,
  lead_id uuid references public.cms_enquiries on delete set null,
  campaign_id uuid references public.cms_campaigns on delete restrict,
  reservation_id uuid unique references public.cms_reservations on delete restrict,
  salesperson uuid references auth.users on delete set null,
  sold_on date not null,
  quantity integer not null check (quantity between 1 and 100000),
  unit_price_net numeric(12,2) not null check (unit_price_net >= 0),
  discount_net numeric(12,2) not null check (discount_net >= 0 and discount_net <= unit_price_net * quantity),
  vat_rate numeric(5,2) not null check (vat_rate between 0 and 100),
  unit_cost numeric(12,2) not null check (unit_cost >= 0),
  additional_cost numeric(12,2) not null check (additional_cost >= 0),
  payment_status text not null check (payment_status in ('pending','partial','paid')),
  net_revenue numeric(17,2) generated always as (unit_price_net * quantity - discount_net) stored,
  vat_amount numeric(17,2) generated always as (round((unit_price_net * quantity - discount_net) * vat_rate / 100,2)) stored,
  gross_profit numeric(17,2) generated always as (unit_price_net * quantity - discount_net - unit_cost * quantity - additional_cost) stored,
  created_at timestamptz not null default now()
);
create index cms_sales_date on public.cms_sales (sold_on desc,id);
create index cms_sales_campaign on public.cms_sales (campaign_id,sold_on);
create index cms_sales_lead on public.cms_sales (lead_id);

create table public.cms_stock_history (
  id bigint generated always as identity primary key,
  product_id text not null references public.cms_products on delete restrict,
  actor uuid references auth.users on delete set null,
  before_quantity integer,
  after_quantity integer,
  sale_id uuid references public.cms_sales on delete restrict,
  occurred_at timestamptz not null default now()
);
create index cms_stock_history_product on public.cms_stock_history (product_id,occurred_at desc);

do $$
declare t text;
begin
  foreach t in array array['cms_campaigns','cms_lead_activity','cms_product_operations','cms_reservations','cms_sales','cms_stock_history'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
  end loop;
  foreach t in array array['cms_campaigns','cms_product_operations'] loop
    execute format('grant insert,update on public.%I to authenticated',t);
    execute format('create policy commerce_manage on public.%I for all to authenticated
      using ((select luzion_private.has_role(''admin'',''super'')))
      with check ((select luzion_private.has_role(''admin'',''super'')))',t);
    execute format('create trigger commerce_audit after insert or update on public.%I
      for each row execute function luzion_private.audit_change()',t);
  end loop;
end $$;
grant select on public.cms_campaigns to service_role;
create policy campaigns_team_read on public.cms_campaigns for select to authenticated
  using ((select luzion_private.has_role('commercial')));
create policy stock_history_read on public.cms_stock_history for select to authenticated
  using ((select luzion_private.has_role('admin','super')));
create policy reservations_read on public.cms_reservations for select to authenticated
  using ((select luzion_private.has_role('admin','super')));
create policy sales_read on public.cms_sales for select to authenticated
  using ((select luzion_private.has_role('admin','super')));
create policy lead_activity_read on public.cms_lead_activity for select to authenticated
  using (exists (select 1 from public.cms_enquiries where id=lead_id));

grant insert (name,email,phone,company,product_id,source,message,assigned_to,campaign_id,estimated_value,follow_up)
  on public.cms_enquiries to authenticated;
create policy cms_manual_lead on public.cms_enquiries for insert to authenticated with check (
  source in ('telefone','whatsapp','loja','email','outro') and status='new'
  and ((select luzion_private.has_role('admin','super'))
    or ((select luzion_private.has_role('commercial')) and assigned_to=(select auth.uid())))
);

create function luzion_private.lead_timeline() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op='INSERT' then
    insert into public.cms_lead_activity(lead_id,actor,event,stage)
      values (new.id,auth.uid(),'lead_created',new.status);
  else
    if old.status is distinct from new.status then
      insert into public.cms_lead_activity(lead_id,actor,event,stage) values
        (new.id,auth.uid(),case when new.status='qualified' then 'lead_qualified'
         when new.status='proposal' then 'proposal_sent' else 'stage_changed' end,new.status);
    end if;
    if old.follow_up is distinct from new.follow_up then
      insert into public.cms_lead_activity(lead_id,actor,event,stage) values (new.id,auth.uid(),'follow_up_changed',new.status);
    end if;
    if old.assigned_to is distinct from new.assigned_to then
      insert into public.cms_lead_activity(lead_id,actor,event,stage) values (new.id,auth.uid(),'assignment_changed',new.status);
    end if;
    if old.notes is distinct from new.notes then
      insert into public.cms_lead_activity(lead_id,actor,event,stage) values (new.id,auth.uid(),'notes_changed',new.status);
    end if;
  end if;
  return new;
end $$;
revoke all on function luzion_private.lead_timeline() from public;
create trigger cms_lead_timeline after insert or update on public.cms_enquiries
  for each row execute function luzion_private.lead_timeline();

create function luzion_private.set_lead_qualification() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.qualified_at := old.qualified_at;
  if new.qualified_at is null and new.status='qualified' then new.qualified_at := now(); end if;
  return new;
end $$;
create trigger cms_lead_qualification before update on public.cms_enquiries
  for each row execute function luzion_private.set_lead_qualification();

create function luzion_private.log_product_stock() returns trigger
language plpgsql security definer set search_path = '' as $$
declare previous integer; reserved bigint; sale_key uuid;
begin
  if tg_op='UPDATE' then previous:=old.stock_quantity; end if;
  if previous is not distinct from new.stock_quantity then return new; end if;
  select coalesce(sum(quantity),0) into reserved from public.cms_reservations
    where product_id=new.id and status='active';
  if reserved>coalesce(new.stock_quantity,0) then
    raise exception 'O stock não pode ficar abaixo das unidades reservadas.';
  end if;
  sale_key:=nullif(current_setting('luzion.sale_id',true),'')::uuid;
  insert into public.cms_stock_history(product_id,actor,before_quantity,after_quantity,sale_id)
    values (new.id,auth.uid(),previous,new.stock_quantity,sale_key);
  return new;
end $$;
revoke all on function luzion_private.log_product_stock() from public;
create trigger cms_stock_log after insert or update of stock_quantity on public.cms_products
  for each row execute function luzion_private.log_product_stock();

create trigger cms_reservations_audit after insert or update on public.cms_reservations
  for each row execute function luzion_private.audit_change();
create trigger cms_sales_audit after insert or update on public.cms_sales
  for each row execute function luzion_private.audit_change();

create function public.cms_reserve_stock(p_product text,p_quantity integer,p_lead uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare stock integer; reserved bigint; result uuid;
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  if p_quantity is null or p_quantity not between 1 and 100000 then raise exception 'Indique uma quantidade válida.'; end if;
  select stock_quantity into stock from public.cms_products where id=p_product for update;
  select coalesce(sum(quantity),0) into reserved from public.cms_reservations where product_id=p_product and status='active';
  if stock is null or stock-reserved<p_quantity then raise exception 'Stock disponível insuficiente.'; end if;
  if p_lead is not null and not exists(select 1 from public.cms_enquiries where id=p_lead and (product_id=p_product or product_id is null)) then
    raise exception 'O pedido não corresponde ao produto.';
  end if;
  insert into public.cms_reservations(product_id,lead_id,quantity,created_by)
    values(p_product,p_lead,p_quantity,auth.uid()) returning id into result;
  return result;
end $$;

create function public.cms_release_stock(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare product_key text;
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  select product_id into product_key from public.cms_reservations where id=p_id;
  perform 1 from public.cms_products where id=product_key for update;
  update public.cms_reservations set status='released',closed_at=now() where id=p_id and status='active';
  if not found then raise exception 'A reserva já não está ativa.'; end if;
end $$;

create function public.cms_adjust_inventory(p_product text,p_expected integer,p_stock integer,p_low integer,p_cost numeric)
returns void language plpgsql security definer set search_path = '' as $$
declare existing_stock integer;
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  select stock_quantity into existing_stock from public.cms_products where id=p_product for update;
  if not found or existing_stock is distinct from p_expected then
    raise exception 'O stock foi alterado. Volte a abrir o produto.';
  end if;
  update public.cms_products set stock_quantity=p_stock where id=p_product and stock_quantity is distinct from p_stock;
  insert into public.cms_product_operations(product_id,low_stock,unit_cost) values(p_product,p_low,p_cost)
    on conflict(product_id) do update set low_stock=excluded.low_stock,unit_cost=excluded.unit_cost;
end $$;

create function public.cms_register_sale(
  p_id uuid,p_product text,p_lead uuid,p_campaign uuid,p_reservation uuid,p_sold_on date,
  p_quantity integer,p_unit_price numeric,p_discount numeric,p_vat numeric,p_cost numeric,p_additional numeric,p_payment text,
  p_salesperson uuid default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare product record; lead record; reservation record; reserved bigint; cost numeric;
  sale_lead uuid:=p_lead; lead_campaign uuid;
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  if p_id is null or p_quantity is null or p_quantity not between 1 and 100000
    or p_sold_on is null or p_sold_on>(now() at time zone 'Europe/Lisbon')::date then
    raise exception 'Verifique a data e a quantidade da venda.';
  end if;
  if p_salesperson is not null and not exists(select 1 from public.cms_users where user_id=p_salesperson
    and enabled and role in ('super','admin','manager','commercial')) then raise exception 'O colaborador selecionado não está ativo.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
  if exists(select 1 from public.cms_sales where id=p_id) then return p_id; end if;
  select id,stock_quantity,category_id into product from public.cms_products where id=p_product for update;
  if not found or product.stock_quantity is null then raise exception 'Defina o stock antes de registar uma venda.'; end if;
  if p_reservation is not null then
    select * into reservation from public.cms_reservations where id=p_reservation and product_id=p_product and status='active';
    if not found or reservation.quantity<>p_quantity
      or (reservation.lead_id is not null and p_lead is not null and reservation.lead_id<>p_lead) then
      raise exception 'A reserva ativa tem de corresponder ao produto, pedido e quantidade.';
    end if;
    sale_lead:=coalesce(p_lead,reservation.lead_id);
    update public.cms_reservations set status='consumed',closed_at=now() where id=p_reservation;
  end if;
  select coalesce(sum(quantity),0) into reserved from public.cms_reservations where product_id=p_product and status='active';
  if product.stock_quantity-reserved<p_quantity then raise exception 'Stock disponível insuficiente.'; end if;
  if sale_lead is not null then
    select * into lead from public.cms_enquiries where id=sale_lead for update;
    if not found or (lead.product_id is not null and lead.product_id<>p_product) then raise exception 'O pedido não corresponde ao produto.'; end if;
    if p_sold_on < (lead.created_at at time zone 'Europe/Lisbon')::date then raise exception 'A data de venda é anterior ao pedido.'; end if;
    lead_campaign:=lead.campaign_id;
  end if;
  select coalesce(p_cost,unit_cost) into cost from public.cms_product_operations where product_id=p_product;
  cost:=coalesce(p_cost,cost);
  if cost is null then raise exception 'Indique o custo de compra unitário.'; end if;
  insert into public.cms_sales(id,product_id,category_id,lead_id,campaign_id,reservation_id,salesperson,sold_on,
    quantity,unit_price_net,discount_net,vat_rate,unit_cost,additional_cost,payment_status)
  values(p_id,p_product,product.category_id,sale_lead,coalesce(p_campaign,lead_campaign),
    p_reservation,coalesce(p_salesperson,auth.uid()),p_sold_on,p_quantity,p_unit_price,p_discount,p_vat,cost,p_additional,p_payment);
  perform set_config('luzion.sale_id',p_id::text,true);
  update public.cms_products set stock_quantity=stock_quantity-p_quantity where id=p_product;
  perform set_config('luzion.sale_id','',true);
  if sale_lead is not null then update public.cms_enquiries set status='won' where id=sale_lead; end if;
  return p_id;
end $$;

revoke all on function public.cms_reserve_stock(text,integer,uuid),public.cms_release_stock(uuid),
  public.cms_adjust_inventory(text,integer,integer,integer,numeric),
  public.cms_register_sale(uuid,text,uuid,uuid,uuid,date,integer,numeric,numeric,numeric,numeric,numeric,text,uuid) from public,anon;
grant execute on function public.cms_reserve_stock(text,integer,uuid),public.cms_release_stock(uuid),
  public.cms_adjust_inventory(text,integer,integer,integer,numeric),
  public.cms_register_sale(uuid,text,uuid,uuid,uuid,date,integer,numeric,numeric,numeric,numeric,numeric,text,uuid) to authenticated;
grant update (payment_status) on public.cms_sales to authenticated;
create policy sales_payment_update on public.cms_sales for update to authenticated
  using ((select luzion_private.has_role('admin','super'))) with check ((select luzion_private.has_role('admin','super')));

create function public.cms_search_leads(p_search text,p_stage text,p_page integer,p_due boolean default false)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with matches as (
    select id,name,email,phone,company,product_id,source,status,created_at,assigned_to,follow_up
    from public.cms_enquiries
    where (p_stage is null or status=p_stage)
      and (not coalesce(p_due,false) or (follow_up<=(now() at time zone 'Europe/Lisbon')::date and status not in ('lost','won')))
      and (nullif(btrim(p_search),'') is null or strpos(lower(concat_ws(' ',name,email,phone,company)),lower(left(btrim(p_search),150)))>0)
  ), page as (
    select * from matches order by created_at desc,id limit 25 offset (greatest(0,least(p_page,100000))::bigint*25)
  )
  select jsonb_build_object('total',(select count(*) from matches),
    'items',coalesce((select jsonb_agg(page order by created_at desc,id) from page),'[]'))
  where luzion_private.has_role('admin','super','commercial')
$$;
revoke all on function public.cms_search_leads(text,text,integer,boolean) from public,anon;
grant execute on function public.cms_search_leads(text,text,integer,boolean) to authenticated;

create function public.cms_low_stock_count()
returns integer language sql stable security invoker set search_path = '' as $$
  select count(*)::integer from public.cms_products p
  left join public.cms_product_operations o on o.product_id=p.id
  left join lateral (select coalesce(sum(quantity),0) as quantity from public.cms_reservations
    where product_id=p.id and status='active') r on true
  where luzion_private.has_role('admin','super') and p.status<>'archived'
    and p.stock_quantity-r.quantity<=coalesce(o.low_stock,0)
$$;
revoke all on function public.cms_low_stock_count() from public,anon;
grant execute on function public.cms_low_stock_count() to authenticated;

commit;
