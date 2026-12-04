begin;

alter table public.cms_supplier_models
  add column product_id text references public.cms_products on delete set null,
  add column retail_price numeric(12,2) check (retail_price >= 0),
  add column homologation text,
  add column production_status text not null default 'available'
    check (production_status in ('available','planned','discontinued'));

create table public.cms_supplier_option_groups (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.cms_partners on delete restrict,
  name text not null check(length(btrim(name)) between 1 and 150),
  multiple boolean not null default false,
  slot text check(slot in ('exterior','interior','wheels','roof','battery')),
  check(slot is distinct from 'exterior' or not multiple),
  unique(supplier_id,name),
  unique(id,supplier_id)
);
create table public.cms_supplier_options (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null,
  group_id uuid not null,
  reference text not null check(length(btrim(reference)) between 1 and 100),
  name text not null check(length(btrim(name)) between 1 and 150),
  supplier_name text not null default '',
  image text,
  hex text check(hex ~ '^#[0-9A-Fa-f]{6}$'),
  surcharge numeric(12,2) not null default 0 check(surcharge between 0 and 9999999999),
  all_models boolean not null default true,
  is_default boolean not null default false,
  active boolean not null default true,
  minimum_quantity integer not null default 1 check(minimum_quantity between 1 and 100000),
  lead_days integer not null default 0 check(lead_days between 0 and 3650),
  foreign key(group_id,supplier_id) references public.cms_supplier_option_groups(id,supplier_id),
  unique(id,supplier_id)
);
create unique index cms_supplier_option_reference on public.cms_supplier_options(group_id,lower(btrim(reference)));
alter table public.cms_supplier_models add unique(id,supplier_id);

create table public.cms_supplier_option_models (
  supplier_id uuid not null,
  option_id uuid not null,
  model_id uuid not null,
  enabled boolean not null default true,
  surcharge numeric(12,2) check(surcharge between 0 and 9999999999),
  is_default boolean,
  primary key(option_id,model_id),
  foreign key(option_id,supplier_id) references public.cms_supplier_options(id,supplier_id),
  foreign key(model_id,supplier_id) references public.cms_supplier_models(id,supplier_id)
);
create index cms_supplier_option_models_by_model on public.cms_supplier_option_models(model_id);
create table public.cms_supplier_option_exclusions (
  supplier_id uuid not null,
  option_id uuid not null,
  incompatible_id uuid not null,
  primary key(option_id,incompatible_id),
  check(option_id < incompatible_id),
  foreign key(option_id,supplier_id) references public.cms_supplier_options(id,supplier_id),
  foreign key(incompatible_id,supplier_id) references public.cms_supplier_options(id,supplier_id)
);
create table public.cms_supplier_parts (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.cms_partners on delete restrict,
  reference text not null check(length(btrim(reference)) between 1 and 100),
  name text not null check(length(btrim(name)) between 1 and 150),
  category text not null check(length(btrim(category)) between 1 and 100),
  image text,
  price numeric(12,2) check(price between 0 and 9999999999),
  retail_price numeric(12,2) check(retail_price between 0 and 9999999999),
  stock integer not null default 0 check(stock>=0),
  minimum_stock integer not null default 0 check(minimum_stock>=0),
  lead_days integer check(lead_days between 0 and 3650),
  warranty text not null default '',
  active boolean not null default true,
  unique(id,supplier_id)
);
create unique index cms_supplier_part_reference on public.cms_supplier_parts(supplier_id,lower(btrim(reference)));
create table public.cms_supplier_part_models (
  supplier_id uuid not null,
  part_id uuid not null,
  model_id uuid not null,
  primary key(part_id,model_id),
  foreign key(part_id,supplier_id) references public.cms_supplier_parts(id,supplier_id),
  foreign key(model_id,supplier_id) references public.cms_supplier_models(id,supplier_id)
);
create index cms_supplier_part_models_by_model on public.cms_supplier_part_models(model_id);
create index cms_supplier_options_supplier on public.cms_supplier_options(supplier_id);
create index cms_supplier_parts_supplier on public.cms_supplier_parts(supplier_id);

create function luzion_private.procurement_check_supplier()
returns trigger language plpgsql set search_path='' as $$
begin
  if not exists(select from public.cms_partners where id=new.supplier_id and kind='supplier') then
    raise exception 'Selecione um fornecedor válido.';
  end if;
  return new;
end $$;
create trigger procurement_group_supplier before insert or update on public.cms_supplier_option_groups
  for each row execute function luzion_private.procurement_check_supplier();
create trigger procurement_part_supplier before insert or update on public.cms_supplier_parts
  for each row execute function luzion_private.procurement_check_supplier();

alter table public.cms_purchase_orders
  add column internal_notes text not null default '' check(length(internal_notes)<=6000),
  add column costing_enabled boolean not null default false,
  add column eur_rate numeric(18,8) check(eur_rate between 0.00000001 and 100000),
  add column insurance numeric(12,2) not null default 0 check(insurance between 0 and 9999999999),
  add column duties numeric(12,2) not null default 0 check(duties between 0 and 9999999999),
  add column taxes numeric(12,2) not null default 0 check(taxes between 0 and 9999999999),
  add column homologation_cost numeric(12,2) not null default 0 check(homologation_cost between 0 and 9999999999),
  add column recoverable_vat numeric(12,2) not null default 0 check(recoverable_vat between 0 and 9999999999),
  add column paid numeric(12,2) not null default 0 check(paid between 0 and 9999999999),
  add column container_reference text not null default '' check(length(container_reference)<=150);
alter table public.cms_purchase_order_attachments add column kind text not null default 'other'
  check(kind in ('invoice','packing','shipping','payment','quotation','other'));
alter table public.cms_purchase_orders drop constraint cms_purchase_orders_status_check;
alter table public.cms_purchase_orders add check(status in ('draft','pending_approval','ready','sent','quotation','confirmed','deposit','production','ready_shipping','shipped','customs','received','completed','cancelled'));

create table public.cms_purchase_order_parts (
  order_id uuid not null references public.cms_purchase_orders on delete restrict,
  part_id uuid not null references public.cms_supplier_parts on delete restrict,
  quantity integer not null check(quantity between 1 and 100000),
  unit_price numeric(12,2) check(unit_price between 0 and 9999999999),
  snapshot jsonb not null,
  primary key(order_id,part_id)
);
create table public.cms_received_vehicles (
  serial text primary key check(serial = upper(btrim(serial)) and length(serial) between 3 and 100),
  order_id uuid not null,
  position integer not null,
  product_id text not null references public.cms_products on delete restrict,
  received_at timestamptz not null default now(),
  received_by uuid not null,
  foreign key(order_id,position) references public.cms_purchase_order_items on delete restrict
);
create index cms_received_vehicles_order_line on public.cms_received_vehicles(order_id,position);
create table public.cms_procurement_presets (
  id uuid primary key default gen_random_uuid(),
  model_id uuid not null references public.cms_supplier_models on delete restrict,
  name text not null check(length(btrim(name)) between 1 and 150),
  configuration jsonb not null check(jsonb_typeof(configuration)='object' and octet_length(configuration::text)<=12000),
  colour_id uuid references public.cms_supplier_colours on delete restrict,
  unique(model_id,name)
);

do $$
declare relation text;
begin
  foreach relation in array array['cms_supplier_option_groups','cms_supplier_options','cms_supplier_option_models',
      'cms_supplier_option_exclusions','cms_supplier_parts','cms_supplier_part_models','cms_procurement_presets',
      'cms_purchase_order_parts','cms_received_vehicles'] loop
    execute format('alter table public.%I enable row level security',relation);
    execute format('revoke all on public.%I from public,anon,authenticated',relation);
    execute format('grant select on public.%I to authenticated',relation);
    execute format('create policy procurement_read on public.%I for select to authenticated using ((select luzion_private.has_role(''admin'',''super'')))',relation);
    if relation not in ('cms_purchase_order_parts','cms_received_vehicles') then
      execute format('grant insert,update on public.%I to authenticated',relation);
      execute format('create policy procurement_write on public.%I for all to authenticated using ((select luzion_private.has_role(''admin'',''super''))) with check ((select luzion_private.has_role(''admin'',''super'')))',relation);
      execute format('create trigger procurement_audit after insert or update on public.%I for each row execute function luzion_private.audit_change()',relation);
    end if;
  end loop;
end $$;

create function luzion_private.snapshot_supplier_configuration()
returns trigger language plpgsql set search_path='' as $$
declare
  model public.cms_supplier_models%rowtype;
  selected jsonb:=new.configuration->'supplier_options';
  options jsonb;
  surcharge numeric;
  matched integer;
begin
  select * into model from public.cms_supplier_models where id=new.model_id;
  new.snapshot:=new.snapshot||jsonb_build_object('retail_price',model.retail_price,'product_id',model.product_id);
  selected:=coalesce(selected,'[]');
  if jsonb_typeof(selected)<>'array' or jsonb_array_length(selected)>250 then
    raise exception 'Seleção de opções inválida.';
  end if;
  with eligible as (
    select o.*,g.name group_name,g.slot,g.multiple,coalesce(m.surcharge,o.surcharge) applied_price
    from public.cms_supplier_options o
    join public.cms_supplier_option_groups g on g.id=o.group_id
    left join public.cms_supplier_option_models m on m.option_id=o.id and m.model_id=new.model_id
    where o.supplier_id=model.supplier_id and o.active and coalesce(m.enabled,o.all_models)
      and selected ? o.id::text
  )
  select count(*),coalesce(sum(applied_price),0),coalesce(jsonb_agg(jsonb_build_object(
    'reference',reference,'name',name,'supplier_name',supplier_name,'group',group_name,'slot',slot,'image',image,
    'lead_days',lead_days,'minimum_quantity',minimum_quantity,'surcharge',applied_price
  ) order by group_name,reference),'[]') into matched,surcharge,options
  from eligible
  where multiple or (select count(*) from eligible e where e.group_id=eligible.group_id)=1;
  if matched<>jsonb_array_length(selected) or exists (
    select from public.cms_supplier_option_exclusions e
    where selected ? e.option_id::text and selected ? e.incompatible_id::text
  ) then raise exception 'Opções de fornecedor incompatíveis.'; end if;
  if options @> '[{"slot":"exterior"}]' then
    if new.colour_id is not null then raise exception 'Escolha apenas uma cor exterior.'; end if;
    if (select count(*) from jsonb_array_elements(options) o where o->>'slot'='exterior')<>1 then
      raise exception 'Escolha apenas uma cor exterior.';
    end if;
  elsif new.colour_id is null and exists(select from public.cms_supplier_colours where model_id=model.id and active) then
    raise exception 'Selecione uma cor disponível para este modelo.';
  end if;
  new.snapshot:=new.snapshot||jsonb_build_object('supplier_options',options,'base_price',model.price);
  if matched>0 then new.unit_price:=model.price+surcharge; end if;
  return new;
end $$;
create trigger snapshot_supplier_configuration before insert on public.cms_purchase_order_items
for each row execute function luzion_private.snapshot_supplier_configuration();

alter function public.cms_save_purchase_order(uuid,integer,jsonb,jsonb) set schema luzion_private;
revoke all on function luzion_private.cms_save_purchase_order(uuid,integer,jsonb,jsonb) from public,anon,authenticated;
create or replace function luzion_private.cms_save_purchase_order(p_id uuid,p_version integer,p_order jsonb,p_lines jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  existing public.cms_purchase_orders%rowtype;
  supplier public.cms_partners%rowtype;
  model public.cms_supplier_models%rowtype;
  colour public.cms_supplier_colours%rowtype;
  settings jsonb; line jsonb; config jsonb; key text; choice text; previous_items jsonb;
  item_position integer:=0; order_sequence integer; order_year integer;
begin
  if not luzion_private.has_role('super','admin') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  if p_id is null or jsonb_typeof(p_order) is distinct from 'object' or jsonb_typeof(p_lines) is distinct from 'array'
    or jsonb_array_length(p_lines)>250 or pg_column_size(p_lines)>1000000 then raise exception 'Encomenda inválida.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
  select * into existing from public.cms_purchase_orders where id=p_id for update;
  if found and (existing.status<>'draft' or existing.version is distinct from p_version) then
    raise exception 'A encomenda foi alterada. Volte a abri-la antes de editar.';
  end if;
  select * into supplier from public.cms_partners where id=(p_order->>'supplier_id')::uuid and kind='supplier' for share;
  if not found or (supplier.private_data->>'active'='false' and existing.id is null) then raise exception 'Fornecedor indisponível.'; end if;
  select to_jsonb(s) - 'id' into settings from public.cms_procurement_settings s where s.id;
  if existing.id is null then
    if p_version is not null then raise exception 'A encomenda já não está disponível.'; end if;
    order_year:=extract(year from now() at time zone 'Europe/Lisbon');
    insert into luzion_private.procurement_number as n values(order_year,1)
      on conflict(year) do update set last_number=n.last_number+1 returning last_number into order_sequence;
    insert into public.cms_purchase_orders(id,number,supplier_id,supplier_snapshot,company_snapshot,created_by,currency,target)
      values(p_id,'LUZ-PO-'||order_year||'-'||lpad(order_sequence::text,greatest(4,length(order_sequence::text)),'0'),
        supplier.id,supplier.private_data||jsonb_build_object('name',supplier.name),settings,auth.uid(),p_order->>'currency',0);
  end if;
  update public.cms_purchase_orders set supplier_id=supplier.id,supplier_snapshot=supplier.private_data||jsonb_build_object('name',supplier.name),
    company_snapshot=settings,currency=p_order->>'currency',target=(p_order->>'target')::integer,
    discount=coalesce((p_order->>'discount')::numeric,0),shipping=(p_order->>'shipping')::numeric,
    expenses=coalesce((p_order->>'expenses')::numeric,0),instructions=coalesce(p_order->>'instructions',''),
    expected_date=(p_order->>'expected_date')::date,updated_at=now(),version=coalesce(existing.version+1,1) where id=p_id;
  select jsonb_agg(to_jsonb(i) order by position) into previous_items from public.cms_purchase_order_items i where order_id=p_id;
  delete from public.cms_purchase_order_items where order_id=p_id;
  for line in select value from jsonb_array_elements(p_lines) loop
    item_position:=item_position+1;
    select * into model from public.cms_supplier_models where id=(line->>'model_id')::uuid and supplier_id=supplier.id and active for share;
    if not found or model.currency<>p_order->>'currency' then raise exception 'Linha %: modelo ou moeda indisponível.',item_position; end if;
    select * into colour from public.cms_supplier_colours where id=(line->>'colour_id')::uuid and model_id=model.id and active for share;
    if not found and (line->>'colour_id') is not null then
      raise exception 'Linha %: selecione uma cor disponível para este modelo.',item_position;
    end if;
    config:=coalesce(line->'configuration','{}');
    foreach key in array array['interior','wheels','roof','hood','mirrors'] loop
      choice:=nullif(config->>key,'');
      if choice is not null and not coalesce((model.options->key) ? choice,false) then
        raise exception 'Linha %: configuração indisponível para este modelo.',item_position;
      end if;
    end loop;
    if exists(select from jsonb_array_elements_text(coalesce(config->'equipment','[]')) as x(value)
      where not coalesce((model.options->'equipment') ? value,false)) then raise exception 'Linha %: equipamento indisponível.',item_position; end if;
    insert into public.cms_purchase_order_items(order_id,position,model_id,colour_id,snapshot,quantity,unit_price,configuration,instructions,notes)
      values(p_id,item_position,model.id,colour.id,jsonb_build_object('model',model.name,'manufacturer',model.manufacturer,
        'reference',model.reference,'image',coalesce(colour.image,model.image),'colour_reference',colour.reference,'colour_name',colour.name,
        'colour_name_status',colour.name_status,'options',model.options,'minimum_quantity',model.minimum_quantity),
        (line->>'quantity')::integer,(line->>'unit_price')::numeric,config,coalesce(line->>'instructions',''),coalesce(line->>'notes',''));
  end loop;
  insert into public.cms_purchase_order_history(order_id,actor,action,new_status,details)
    values(p_id,auth.uid(),case when existing.id is null then 'created' else 'saved' end,'draft',
      jsonb_build_object('line_count',item_position,'target',p_order->'target',
        'previous_order',case when existing.id is not null then to_jsonb(existing) end,'previous_items',previous_items));
  return p_id;
end $$;

create function public.cms_save_purchase_order(p_id uuid,p_version integer,p_order jsonb,p_lines jsonb)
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
    recoverable_vat=coalesce((p_order->>'recoverable_vat')::numeric,(previous_cost->>'recoverable_vat')::numeric,0)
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

create or replace function public.cms_transition_purchase_order(p_id uuid,p_version integer,p_status text,p_reason text default '')
returns void language plpgsql security definer set search_path='' as $$
declare current_order public.cms_purchase_orders%rowtype; allowed text[];
begin
  if not luzion_private.has_role('super','admin') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  select * into current_order from public.cms_purchase_orders where id=p_id for update;
  if not found or current_order.version is distinct from p_version then raise exception 'Reabra a encomenda antes de alterar o estado.'; end if;
  allowed:=case current_order.status
    when 'draft' then array['pending_approval','cancelled']
    when 'pending_approval' then array['draft','ready','cancelled']
    when 'ready' then array['draft','sent','cancelled']
    when 'sent' then array['quotation','confirmed','cancelled']
    when 'quotation' then array['draft','confirmed','cancelled']
    when 'confirmed' then array['deposit','production','cancelled']
    when 'deposit' then array['production','cancelled']
    when 'production' then array['ready_shipping','cancelled']
    when 'ready_shipping' then array['shipped','cancelled']
    when 'shipped' then array['customs','received']
    when 'customs' then array['received']
    when 'received' then array['completed']
    else array[]::text[] end;
  if p_status is null or not p_status=any(allowed) then raise exception 'Transição de estado indisponível.'; end if;
  if p_status='pending_approval' and not exists(select from public.cms_purchase_order_items where order_id=p_id and quantity>0)
    and not exists(select from public.cms_purchase_order_parts where order_id=p_id) then
    raise exception 'Indique a quantidade de pelo menos uma configuração.';
  end if;
  if length(coalesce(p_reason,''))>1000 or (p_status='cancelled' and btrim(coalesce(p_reason,''))='') then raise exception 'Indique o motivo do cancelamento.'; end if;
  if p_status='pending_approval' and (
    exists(select from public.cms_purchase_order_items i where i.order_id=p_id and i.quantity>0
      group by i.model_id having sum(i.quantity)<max((i.snapshot->>'minimum_quantity')::integer))
    or exists(select from public.cms_purchase_order_items i
      cross join lateral jsonb_array_elements(coalesce(i.snapshot->'supplier_options','[]')) opt
      where i.order_id=p_id and i.quantity>0
      group by i.model_id,opt->>'group',opt->>'reference'
      having sum(i.quantity)<max((opt->>'minimum_quantity')::integer))
  ) then raise exception 'As quantidades mínimas do fornecedor ainda não foram atingidas.'; end if;
  if p_status='ready' and current_order.costing_enabled and current_order.currency<>'EUR' and current_order.eur_rate is null then
    raise exception 'Indique a taxa de câmbio antes de aprovar a encomenda.';
  end if;
  if p_status='received' then
    update public.cms_supplier_parts s set stock=s.stock+p.quantity
      from public.cms_purchase_order_parts p where p.order_id=p_id and p.part_id=s.id;
  end if;
  update public.cms_purchase_orders set status=p_status,updated_at=now(),version=version+1,
    received_at=case when p_status='received' then now() else received_at end where id=p_id;
  insert into public.cms_purchase_order_history(order_id,actor,action,old_status,new_status,details)
    values(p_id,auth.uid(),'status',current_order.status,p_status,jsonb_build_object('reason',coalesce(p_reason,'')));
end $$;

create function public.cms_track_purchase_order(p_id uuid,p_version integer,p_paid numeric,p_container text,p_expected date)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  update public.cms_purchase_orders set paid=p_paid,container_reference=btrim(p_container),expected_date=p_expected,
    version=version+1,updated_at=now()
    where id=p_id and version=p_version and status not in ('draft','cancelled','completed');
  if not found then raise exception 'Reabra a encomenda antes de atualizar o seguimento.'; end if;
  insert into public.cms_purchase_order_history(order_id,actor,action,new_status,details)
    select id,auth.uid(),'tracking',status,jsonb_build_object('paid',paid,'container',container_reference,'expected',expected_date)
    from public.cms_purchase_orders where id=p_id;
end $$;

create function public.cms_receive_vehicle(p_order uuid,p_position integer,p_serial text)
returns void language plpgsql security definer set search_path='' as $$
declare item public.cms_purchase_order_items%rowtype; product text;
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  perform 1 from public.cms_purchase_orders where id=p_order and status in ('received','completed') for update;
  if not found then raise exception 'Registe a entrega antes de receber as unidades.'; end if;
  select * into item from public.cms_purchase_order_items where order_id=p_order and position=p_position;
  if not found or item.quantity<=(select count(*) from public.cms_received_vehicles where order_id=p_order and position=p_position)
    then raise exception 'Não há unidades por receber nesta linha.'; end if;
  product:=coalesce(item.snapshot->>'product_id',(select product_id from public.cms_supplier_models where id=item.model_id));
  if product is null then raise exception 'Associe primeiro este modelo a um produto do inventário.'; end if;
  insert into public.cms_received_vehicles(serial,order_id,position,product_id,received_by)
    values(upper(btrim(p_serial)),p_order,p_position,product,auth.uid());
  update public.cms_products set stock_quantity=coalesce(stock_quantity,0)+1 where id=product;
end $$;

create function public.cms_receive_new_inventory_vehicle(p_order uuid,p_position integer,p_serial text,p_category text)
returns void language plpgsql security definer set search_path='' as $$
declare model public.cms_supplier_models%rowtype; item public.cms_purchase_order_items%rowtype; product text;
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  perform 1 from public.cms_purchase_orders where id=p_order and status in ('received','completed') for update;
  if not found then raise exception 'Registe a entrega antes de receber as unidades.'; end if;
  select * into item from public.cms_purchase_order_items where order_id=p_order and position=p_position;
  if not found then raise exception 'Linha indisponível.'; end if;
  select * into model from public.cms_supplier_models where id=item.model_id for update;
  if item.snapshot->>'product_id' is null and model.product_id is null then
    product:='supplier-'||model.id::text;
    insert into public.cms_products(id,slug,category_id,name,model,status,stock_quantity,data)
      values(product,product,p_category,model.name,model.reference,'draft',0,
        jsonb_build_object('brand',model.manufacturer,'specs','{}'::jsonb));
    update public.cms_supplier_models set product_id=product where id=model.id;
  end if;
  perform public.cms_receive_vehicle(p_order,p_position,p_serial);
end $$;

revoke all on function public.cms_save_purchase_order(uuid,integer,jsonb,jsonb),
  public.cms_track_purchase_order(uuid,integer,numeric,text,date),public.cms_receive_vehicle(uuid,integer,text)
  from public,anon;
grant execute on function public.cms_save_purchase_order(uuid,integer,jsonb,jsonb),
  public.cms_track_purchase_order(uuid,integer,numeric,text,date),public.cms_receive_vehicle(uuid,integer,text)
  to authenticated;
revoke all on function public.cms_receive_new_inventory_vehicle(uuid,integer,text,text) from public,anon;
grant execute on function public.cms_receive_new_inventory_vehicle(uuid,integer,text,text) to authenticated;

create function public.cms_duplicate_supplier_model_links(p_source uuid,p_target uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare supplier uuid;
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  select source.supplier_id into supplier from public.cms_supplier_models source
  join public.cms_supplier_models target on target.supplier_id=source.supplier_id
  where source.id=p_source and target.id=p_target and source.id<>target.id;
  if not found then raise exception 'Os modelos devem pertencer ao mesmo fornecedor.'; end if;
  insert into public.cms_supplier_colours(model_id,reference,name,name_status,hex,description,image,active)
    select p_target,reference,name,name_status,hex,description,image,active from public.cms_supplier_colours where model_id=p_source
    on conflict do nothing;
  insert into public.cms_supplier_option_models(supplier_id,option_id,model_id,enabled,surcharge,is_default)
    select supplier,option_id,p_target,enabled,surcharge,is_default from public.cms_supplier_option_models where model_id=p_source
    on conflict do nothing;
  insert into public.cms_supplier_part_models(supplier_id,part_id,model_id)
    select supplier,part_id,p_target from public.cms_supplier_part_models where model_id=p_source
    on conflict do nothing;
end $$;
revoke all on function public.cms_duplicate_supplier_model_links(uuid,uuid) from public,anon;
grant execute on function public.cms_duplicate_supplier_model_links(uuid,uuid) to authenticated;

grant delete on public.cms_supplier_option_exclusions,public.cms_supplier_part_models to authenticated;

create function public.cms_save_supplier_part(p_supplier uuid,p_part jsonb,p_models uuid[])
returns void language plpgsql security invoker set search_path='' as $$
declare part public.cms_supplier_parts%rowtype;
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  if not exists(select from public.cms_partners where id=p_supplier and kind='supplier') then
    raise exception 'Fornecedor inválido.';
  end if;
  part:=jsonb_populate_record(null::public.cms_supplier_parts,p_part);
  insert into public.cms_supplier_parts as existing (id,supplier_id,reference,name,category,image,price,retail_price,
    stock,minimum_stock,lead_days,warranty,active)
  values(part.id,p_supplier,part.reference,part.name,part.category,part.image,part.price,part.retail_price,
    part.stock,part.minimum_stock,part.lead_days,part.warranty,part.active)
  on conflict(id) do update set reference=excluded.reference,name=excluded.name,category=excluded.category,
    image=excluded.image,price=excluded.price,retail_price=excluded.retail_price,stock=excluded.stock,
    minimum_stock=excluded.minimum_stock,lead_days=excluded.lead_days,warranty=excluded.warranty,active=excluded.active
  where existing.supplier_id=p_supplier;
  if not found then raise exception 'Peça de outro fornecedor.'; end if;
  delete from public.cms_supplier_part_models where part_id=part.id and supplier_id=p_supplier;
  insert into public.cms_supplier_part_models(supplier_id,part_id,model_id)
    select p_supplier,part.id,id from unnest(p_models) as id;
end $$;

create function public.cms_supplier_parts_on_order(p_supplier uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  select coalesce(jsonb_object_agg(part_id,units),'{}')
  from (select p.part_id,sum(p.quantity) units from public.cms_purchase_order_parts p
    join public.cms_purchase_orders o on o.id=p.order_id
    where o.supplier_id=p_supplier and o.status in ('sent','confirmed','deposit','production','ready_shipping','shipped','customs')
    group by p.part_id) totals
$$;
revoke all on function public.cms_save_supplier_part(uuid,jsonb,uuid[]),public.cms_supplier_parts_on_order(uuid) from public,anon;
grant execute on function public.cms_save_supplier_part(uuid,jsonb,uuid[]),public.cms_supplier_parts_on_order(uuid) to authenticated;

create function public.cms_import_supplier_records(p_supplier uuid,p_kind text,p_rows jsonb)
returns integer language plpgsql security invoker set search_path='' as $$
declare
  item jsonb; model_ids uuid[]; model_ref text; resolved uuid; group_key uuid; option_key uuid;
  supplier_currency text; count_rows integer:=0;
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  select coalesce(nullif(private_data->>'currency',''),'EUR') into supplier_currency
    from public.cms_partners where id=p_supplier and kind='supplier' for share;
  if not found or p_kind not in ('models','options','parts') or jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'Importação de catálogo inválida.';
  end if;
  if jsonb_array_length(p_rows) not between 1 and 1000 or pg_column_size(p_rows)>2000000 then
    raise exception 'Importe até 1 000 registos de cada vez.';
  end if;
  for item in select value from jsonb_array_elements(p_rows) loop
    begin
      model_ids:='{}';
      for model_ref in select value from jsonb_array_elements_text(coalesce(item->'compatibility','[]')) loop
        select id into resolved from public.cms_supplier_models where supplier_id=p_supplier and lower(btrim(reference))=lower(btrim(model_ref));
        if not found then raise exception 'Modelo incompatível ou desconhecido: %',model_ref; end if;
        if not resolved=any(model_ids) then model_ids:=array_append(model_ids,resolved); end if;
      end loop;
      if p_kind='models' then
        insert into public.cms_supplier_models(supplier_id,manufacturer,reference,name,category,price,currency,retail_price,image,specifications)
        values(p_supplier,btrim(item->>'manufacturer'),btrim(item->>'reference'),btrim(item->>'name'),btrim(item->>'category'),
          (item->>'price')::numeric,coalesce(item->>'currency',supplier_currency),(item->>'retail_price')::numeric,item->>'image',
          coalesce(item->>'specifications',''));
      elsif p_kind='parts' then
        perform public.cms_save_supplier_part(p_supplier,item||jsonb_build_object('id',gen_random_uuid(),'stock',0,
          'minimum_stock',0,'warranty',coalesce(item->>'warranty',''),'active',true),model_ids);
      else
        insert into public.cms_supplier_option_groups(supplier_id,name,multiple,slot)
          values(p_supplier,btrim(item->>'category'),coalesce((item->>'multiple')::boolean,false),item->>'slot')
          on conflict(supplier_id,name) do nothing;
        select id into group_key from public.cms_supplier_option_groups where supplier_id=p_supplier and name=btrim(item->>'category');
        insert into public.cms_supplier_options(supplier_id,group_id,reference,name,supplier_name,image,hex,surcharge,all_models,
          minimum_quantity,lead_days,is_default)
        values(p_supplier,group_key,btrim(item->>'reference'),btrim(item->>'name'),coalesce(item->>'supplier_name',''),
          item->>'image',item->>'hex',coalesce((item->>'price')::numeric,0),cardinality(model_ids)=0,
          coalesce((item->>'minimum_quantity')::integer,1),coalesce((item->>'lead_days')::integer,0),coalesce((item->>'is_default')::boolean,false))
          returning id into option_key;
        insert into public.cms_supplier_option_models(supplier_id,option_id,model_id)
          select p_supplier,option_key,id from unnest(model_ids) as id;
      end if;
      count_rows:=count_rows+1;
    exception when others then
      raise exception 'Linha %: %',coalesce(item->>'row_number',(count_rows+1)::text),sqlerrm;
    end;
  end loop;
  return count_rows;
end $$;
revoke all on function public.cms_import_supplier_records(uuid,text,jsonb) from public,anon;
grant execute on function public.cms_import_supplier_records(uuid,text,jsonb) to authenticated;

create function public.cms_procurement_inventory(p_supplier uuid default null)
returns jsonb language sql stable security invoker set search_path='' as $$
  select case when luzion_private.has_role('admin','super') then jsonb_build_object(
    'vehicles',coalesce((select sum(stock_quantity) from public.cms_products p where exists(
      select from public.cms_supplier_models m where m.product_id=p.id and (p_supplier is null or m.supplier_id=p_supplier))),0),
    'vehicle_value',(select sum(p.stock_quantity*o.unit_cost) from public.cms_products p
      join public.cms_product_operations o on o.product_id=p.id
      where exists(select from public.cms_supplier_models m where m.product_id=p.id and (p_supplier is null or m.supplier_id=p_supplier))),
    'parts',coalesce((select sum(stock) from public.cms_supplier_parts where p_supplier is null or supplier_id=p_supplier),0),
    'low_stock',coalesce((select count(*) from public.cms_supplier_parts where active and stock<minimum_stock
      and (p_supplier is null or supplier_id=p_supplier)),0)
  ) end
$$;
revoke all on function public.cms_procurement_inventory(uuid) from public,anon;
grant execute on function public.cms_procurement_inventory(uuid) to authenticated;

create or replace function public.cms_procurement_export(p_order uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('order',to_jsonb(o),
    'lines',coalesce((select jsonb_agg(to_jsonb(i) order by i.position) from public.cms_purchase_order_items i where i.order_id=o.id),'[]'),
    'parts',coalesce((select jsonb_agg(to_jsonb(p) order by p.part_id) from public.cms_purchase_order_parts p where p.order_id=o.id),'[]'),
    'catalogue',case when o.costing_enabled then '[]'::jsonb else coalesce((select jsonb_agg(to_jsonb(m)||jsonb_build_object('colours',
      coalesce((select jsonb_agg(to_jsonb(c) order by c.reference) from public.cms_supplier_colours c where c.model_id=m.id and c.active),'[]'))
      order by m.name,m.id) from public.cms_supplier_models m where m.supplier_id=o.supplier_id and m.active),'[]') end)
  from public.cms_purchase_orders o where o.id=p_order and luzion_private.has_role('super','admin')
$$;

create function luzion_private.procurement_default_groups(p_supplier uuid)
returns void language sql set search_path='' as $$
  insert into public.cms_supplier_option_groups(supplier_id,name,slot,multiple)
  select p_supplier,g.name,g.slot,g.multiple
  from (values
    ('Cor exterior','exterior',false),('Cor interior','interior',false),('Material dos bancos',null,false),
    ('Design das jantes','wheels',false),('Tamanho das jantes',null,false),('Cor do tejadilho',null,false),
    ('Tipo de tejadilho','roof',false),('Capacidade da bateria','battery',false),('Tecnologia da bateria',null,false),
    ('Motor',null,false),('Velocidade',null,false),('Multimédia',null,false),('Ar condicionado',null,false),
    ('Aquecimento',null,false),('Câmara traseira',null,false),('Sensores de estacionamento',null,false),
    ('Iluminação',null,false),('Carregamento',null,false),('Acessórios',null,true),('Extras',null,true)
  ) g(name,slot,multiple)
  on conflict(supplier_id,name) do nothing
$$;
create function luzion_private.procurement_supplier_created()
returns trigger language plpgsql set search_path='' as $$
begin
  perform luzion_private.procurement_default_groups(new.id);
  return new;
end $$;
select luzion_private.procurement_default_groups(id) from public.cms_partners where kind='supplier';
create trigger procurement_supplier_created after insert on public.cms_partners for each row
  when(new.kind='supplier') execute function luzion_private.procurement_supplier_created();
commit;
