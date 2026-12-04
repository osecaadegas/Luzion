begin;

create table public.cms_supplier_models (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.cms_partners on delete restrict,
  manufacturer text not null check(length(btrim(manufacturer)) between 1 and 150),
  name text not null check(length(btrim(name)) between 1 and 150),
  reference text not null check(length(btrim(reference)) between 1 and 100),
  category text not null check(length(btrim(category)) between 1 and 100),
  price numeric(12,2) check(price>=0 and price<>'NaN'::numeric),
  currency text not null check(currency ~ '^[A-Z]{3}$'),
  minimum_quantity integer check(minimum_quantity between 1 and 100000),
  lead_days integer check(lead_days between 0 and 3650),
  image text,
  images text[] not null default '{}',
  options jsonb not null default '{}' check(jsonb_typeof(options)='object' and octet_length(options::text)<=24000),
  specifications text not null default '' check(length(specifications)<=12000),
  notes text not null default '' check(length(notes)<=8000),
  active boolean not null default true,
  unique(supplier_id,reference)
);

create table public.cms_supplier_colours (
  id uuid primary key default gen_random_uuid(),
  model_id uuid not null references public.cms_supplier_models on delete restrict,
  reference text not null check(length(btrim(reference)) between 1 and 80),
  name text check(length(name)<=150),
  name_status text not null default 'unconfirmed' check(name_status in ('unconfirmed','suggested','confirmed')),
  hex text check(hex ~ '^#[0-9A-Fa-f]{6}$'),
  description text not null default '' check(length(description)<=5000),
  image text,
  active boolean not null default true,
  unique(model_id,reference)
);
create unique index cms_supplier_model_reference_normalized on public.cms_supplier_models(supplier_id,lower(btrim(reference)));
create unique index cms_supplier_colour_reference_normalized on public.cms_supplier_colours(model_id,lower(btrim(reference)));

create function luzion_private.procurement_model_check()
returns trigger language plpgsql security invoker set search_path='' as $$
declare key text;
begin
  if not exists(select from public.cms_partners where id=new.supplier_id and kind='supplier') then
    raise exception 'Selecione um fornecedor válido.';
  end if;
  if tg_op='UPDATE' and old.supplier_id<>new.supplier_id then raise exception 'O fornecedor do modelo não pode ser alterado.'; end if;
  foreach key in array array['interior','wheels','roof','hood','mirrors','equipment'] loop
    if new.options ? key then
      if jsonb_typeof(new.options->key)<>'array' then raise exception 'As opções têm de ser uma lista.'; end if;
      if exists(select from jsonb_array_elements(new.options->key) x(value)
        where jsonb_typeof(value)<>'string' or length(value #>> '{}') not between 1 and 150) then
        raise exception 'Cada opção deve ser um texto até 150 caracteres.';
      end if;
    end if;
  end loop;
  return new;
end $$;
create trigger procurement_model_check before insert or update on public.cms_supplier_models
  for each row execute function luzion_private.procurement_model_check();

create table public.cms_procurement_imports (
  id uuid primary key,
  model_id uuid not null references public.cms_supplier_models on delete restrict,
  source text not null check(length(source) between 1 and 240),
  row_count integer not null check(row_count between 1 and 1000),
  imported_at timestamptz not null default now(),
  imported_by uuid not null default auth.uid()
);

create table public.cms_procurement_settings (
  id boolean primary key default true check(id),
  company_name text not null default 'Luzion' check(length(company_name) between 1 and 150),
  company_details text not null default '' check(length(company_details)<=4000),
  supplier_instructions text not null default '' check(length(supplier_instructions)<=4000)
);
insert into public.cms_procurement_settings default values;
update public.cms_procurement_settings as s set company_name=coalesce(nullif(b.data->>'name',''),s.company_name),
  company_details=concat_ws(' · ',nullif(b.data->>'address',''),nullif(b.data->>'phone',''),nullif(b.data->>'email',''))
from public.cms_settings b where b.id='business';

create table public.cms_purchase_orders (
  id uuid primary key,
  supplier_id uuid not null references public.cms_partners on delete restrict,
  number text not null unique,
  version integer not null default 1,
  order_date date not null default (now() at time zone 'Europe/Lisbon')::date,
  expected_date date,
  received_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid not null,
  supplier_snapshot jsonb not null,
  company_snapshot jsonb not null,
  status text not null default 'draft' check(status in ('draft','pending_approval','ready','sent','quotation','confirmed','deposit','production','ready_shipping','shipped','received','completed','cancelled')),
  currency text not null check(currency ~ '^[A-Z]{3}$'),
  target integer not null check(target between 0 and 100000),
  discount numeric(12,2) not null default 0 check(discount>=0 and discount<>'NaN'::numeric),
  shipping numeric(12,2) check(shipping>=0 and shipping<>'NaN'::numeric),
  expenses numeric(12,2) not null default 0 check(expenses>=0 and expenses<>'NaN'::numeric),
  instructions text not null default '' check(length(instructions)<=6000)
);
create index cms_purchase_orders_filter on public.cms_purchase_orders(supplier_id,order_date desc);
create index cms_purchase_orders_period on public.cms_purchase_orders(order_date desc,id);

create table public.cms_purchase_order_items (
  order_id uuid not null references public.cms_purchase_orders on delete restrict,
  position integer not null check(position between 1 and 250),
  model_id uuid not null references public.cms_supplier_models on delete restrict,
  colour_id uuid references public.cms_supplier_colours on delete restrict,
  snapshot jsonb not null check(jsonb_typeof(snapshot)='object'),
  quantity integer not null check(quantity between 0 and 100000),
  unit_price numeric(12,2) check(unit_price>=0 and unit_price<>'NaN'::numeric),
  configuration jsonb not null check(jsonb_typeof(configuration)='object' and octet_length(configuration::text)<=12000),
  instructions text not null default '' check(length(instructions)<=3000),
  notes text not null default '' check(length(notes)<=3000),
  primary key(order_id,position)
);

create table public.cms_purchase_order_history (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.cms_purchase_orders on delete restrict,
  actor uuid not null,
  action text not null,
  old_status text,
  new_status text not null,
  details jsonb not null default '{}',
  occurred_at timestamptz not null default now()
);
create index cms_purchase_order_history_order on public.cms_purchase_order_history(order_id,id desc);

create table public.cms_purchase_order_attachments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.cms_purchase_orders on delete restrict,
  path text not null check(length(path) between 1 and 300),
  name text not null check(length(name) between 1 and 240),
  added_by uuid not null default auth.uid() check(added_by=auth.uid()),
  added_at timestamptz not null default now(),
  unique(order_id,path)
);

do $$
declare relation text;
begin
  foreach relation in array array['cms_supplier_models','cms_supplier_colours','cms_procurement_imports','cms_procurement_settings',
    'cms_purchase_orders','cms_purchase_order_items','cms_purchase_order_history','cms_purchase_order_attachments'] loop
    execute format('alter table public.%I enable row level security',relation);
    execute format('revoke all on public.%I from public,anon,authenticated',relation);
    execute format('grant select on public.%I to authenticated',relation);
    execute format('create policy procurement_read on public.%I for select to authenticated using ((select luzion_private.has_role(''super'',''admin'')))',relation);
  end loop;
  foreach relation in array array['cms_supplier_models','cms_supplier_colours','cms_procurement_settings','cms_purchase_order_attachments'] loop
    execute format('grant insert,update on public.%I to authenticated',relation);
    execute format('create policy procurement_write on public.%I for all to authenticated using ((select luzion_private.has_role(''super'',''admin''))) with check ((select luzion_private.has_role(''super'',''admin'')))',relation);
    execute format('create trigger procurement_audit after insert or update on public.%I for each row execute function luzion_private.audit_change()',relation);
  end loop;
end $$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('luzion-procurement','luzion-procurement',false,12000000,
  array['image/jpeg','image/png','application/pdf','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
create policy procurement_files_read on storage.objects for select to authenticated
  using(bucket_id='luzion-procurement' and (select luzion_private.has_role('super','admin')));
create policy procurement_files_upload on storage.objects for insert to authenticated
  with check(bucket_id='luzion-procurement' and (select luzion_private.has_role('super','admin')));

create table luzion_private.procurement_number (
  year integer primary key,
  last_number integer not null
);

create function public.cms_save_purchase_order(p_id uuid,p_version integer,p_order jsonb,p_lines jsonb)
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
    if not found and ((line->>'colour_id') is not null or exists(select from public.cms_supplier_colours where model_id=model.id and active)) then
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

create function public.cms_transition_purchase_order(p_id uuid,p_version integer,p_status text,p_reason text default '')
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
    when 'shipped' then array['received']
    when 'received' then array['completed']
    else array[]::text[] end;
  if p_status is null or not p_status=any(allowed) then raise exception 'Transição de estado indisponível.'; end if;
  if p_status='pending_approval' and not exists(select from public.cms_purchase_order_items where order_id=p_id and quantity>0) then
    raise exception 'Indique a quantidade de pelo menos uma configuração.';
  end if;
  if length(coalesce(p_reason,''))>1000 or (p_status='cancelled' and btrim(coalesce(p_reason,''))='') then raise exception 'Indique o motivo do cancelamento.'; end if;
  update public.cms_purchase_orders set status=p_status,updated_at=now(),version=version+1,
    received_at=case when p_status='received' then now() else received_at end where id=p_id;
  insert into public.cms_purchase_order_history(order_id,actor,action,old_status,new_status,details)
    values(p_id,auth.uid(),'status',current_order.status,p_status,jsonb_build_object('reason',coalesce(p_reason,'')));
end $$;

create function public.cms_import_supplier_colours(p_id uuid,p_model uuid,p_source text,p_rows jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare imported integer;
begin
  if not luzion_private.has_role('super','admin') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  if p_id is null or jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 1000
    or pg_column_size(p_rows)>1000000 then raise exception 'Ficheiro sem referências válidas.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
  select row_count into imported from public.cms_procurement_imports where id=p_id and model_id=p_model;
  if found then return imported; end if;
  perform 1 from public.cms_supplier_models where id=p_model and active for update;
  if not found then raise exception 'Modelo indisponível.'; end if;
  insert into public.cms_supplier_colours(model_id,reference,name,name_status,hex,description,image)
    select p_model,btrim(x.reference),nullif(btrim(x.name),''),case when nullif(btrim(x.name),'') is null then 'unconfirmed' else 'suggested' end,
      nullif(btrim(x.hex),''),coalesce(x.description,''),x.image
    from jsonb_to_recordset(p_rows) as x(reference text,name text,hex text,description text,image text);
  get diagnostics imported=row_count;
  insert into public.cms_procurement_imports(id,model_id,source,row_count) values(p_id,p_model,p_source,imported);
  return imported;
end $$;

revoke all on function public.cms_save_purchase_order(uuid,integer,jsonb,jsonb),
  public.cms_transition_purchase_order(uuid,integer,text,text),public.cms_import_supplier_colours(uuid,uuid,text,jsonb) from public,anon;
grant execute on function public.cms_save_purchase_order(uuid,integer,jsonb,jsonb),
  public.cms_transition_purchase_order(uuid,integer,text,text),public.cms_import_supplier_colours(uuid,uuid,text,jsonb) to authenticated;

create function public.cms_procurement_report(p_from date,p_to date,p_supplier uuid default null)
returns jsonb language sql stable security invoker set search_path='' as $$
  with orders as materialized (
    select * from public.cms_purchase_orders
    where luzion_private.has_role('super','admin') and order_date between p_from and p_to
      and (p_supplier is null or supplier_id=p_supplier)
  ), items as materialized (
    select o.status,o.currency,o.supplier_id,o.order_date,i.model_id,i.quantity,i.unit_price,i.snapshot
    from orders o join public.cms_purchase_order_items i on i.order_id=o.id where i.quantity>0
  ), invoice as (
    select o.id,o.currency,o.discount,o.shipping,o.expenses, bool_and(i.unit_price is not null) as all_priced,
      sum(i.quantity*i.unit_price) as subtotal
    from orders o join public.cms_purchase_order_items i on i.order_id=o.id and i.quantity>0
    where o.status in ('confirmed','deposit','production','ready_shipping','shipped','received','completed')
    group by o.id,o.currency,o.discount,o.shipping,o.expenses
  )
  select jsonb_build_object(
    'total',(select count(*) from orders),
    'drafts',(select count(*) from orders where status='draft'),
    'pending',(select count(*) from orders where status in ('pending_approval','ready','sent','quotation')),
    'ordered',(select coalesce(sum(quantity),0) from items where status in ('confirmed','deposit','production','ready_shipping','shipped')),
    'production',(select coalesce(sum(quantity),0) from items where status='production'),
    'transit',(select coalesce(sum(quantity),0) from items where status='shipped'),
    'cost',coalesce((select jsonb_agg(x order by currency) from (
      select currency,sum(subtotal-discount+shipping+expenses) filter (where all_priced and shipping is not null) as known_total,
        count(*) filter (where not all_priced or shipping is null) as incomplete from invoice group by currency) x),'[]'),
    'models',coalesce((select jsonb_agg(x order by units desc,model) from (
      select snapshot->>'model' as model,snapshot->>'reference' as reference,currency,sum(quantity) as units,
        round(sum(quantity*unit_price)/nullif(sum(quantity) filter (where unit_price is not null),0),2) as average
      from items where status in ('confirmed','deposit','production','ready_shipping','shipped','received','completed') group by 1,2,3) x),'[]'),
    'colours',coalesce((select jsonb_agg(x order by units desc,reference) from (
      select snapshot->>'model' as model,snapshot->>'colour_reference' as reference,sum(quantity) as units from items
      where status in ('confirmed','deposit','production','ready_shipping','shipped','received','completed') and snapshot->>'colour_reference' is not null
      group by 1,2 order by units desc limit 50) x),'[]'),
    'suppliers',coalesce((select jsonb_agg(x order by orders desc,name) from (
      select supplier_snapshot->>'name' as name,count(*) as orders,
        count(*) filter(where received_at is not null and expected_date is not null) as measured,
        count(*) filter(where (received_at at time zone 'Europe/Lisbon')::date<=expected_date) as on_time
      from orders group by supplier_id,1) x),'[]'),
    'months',coalesce((select jsonb_agg(x order by month) from (
      select to_char(order_date,'YYYY-MM') as month,count(*) as orders from orders group by 1) x),'[]'),
    'years',coalesce((select jsonb_agg(x order by year) from (
      select extract(year from order_date) as year,count(*) as orders from orders group by 1) x),'[]')
  )
$$;
revoke all on function public.cms_procurement_report(date,date,uuid) from public,anon;
grant execute on function public.cms_procurement_report(date,date,uuid) to authenticated;

create function public.cms_procurement_export(p_order uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('order',to_jsonb(o),
    'lines',coalesce((select jsonb_agg(to_jsonb(i) order by i.position) from public.cms_purchase_order_items i where i.order_id=o.id),'[]'),
    'catalogue',coalesce((select jsonb_agg(to_jsonb(m)||jsonb_build_object('colours',
      coalesce((select jsonb_agg(to_jsonb(c) order by c.reference) from public.cms_supplier_colours c where c.model_id=m.id and c.active),'[]'))
      order by m.name,m.id) from public.cms_supplier_models m where m.supplier_id=o.supplier_id and m.active),'[]'))
  from public.cms_purchase_orders o where o.id=p_order and luzion_private.has_role('super','admin')
$$;
revoke all on function public.cms_procurement_export(uuid) from public,anon;
grant execute on function public.cms_procurement_export(uuid) to authenticated;

create function public.cms_import_initial_supplier_catalogue(p_id uuid,p_supplier uuid,p_currency text,p_source text,
  p_rows jsonb,p_examples jsonb,p_file text,p_source_notes jsonb default '[]')
returns uuid language plpgsql security definer set search_path='' as $$
declare model_key uuid; order_key uuid; colours jsonb; supplier public.cms_partners%rowtype;
begin
  if not luzion_private.has_role('super','admin') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('luzion-initial-sx-sq4',0));
  if exists(select from public.cms_purchase_orders where id=p_id and supplier_id=p_supplier) then return p_id; end if;
  select * into supplier from public.cms_partners where id=p_supplier and kind='supplier' for update;
  if not found or supplier.private_data->>'active'='false' then raise exception 'Fornecedor indisponível.'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows)<>30 or
    (select count(distinct value->>'reference') from jsonb_array_elements(p_rows) where value->>'reference' ~ '^([1-9]|[12][0-9]|30)$'
     and nullif(value->>'image','') is not null)<>30 then raise exception 'O catálogo inicial deve conter as 30 referências, todas com fotografia.'; end if;
  if jsonb_typeof(p_examples) is distinct from 'array' or jsonb_array_length(p_examples)<>5 then
    raise exception 'O catálogo inicial deve conter os cinco exemplos de personalização.';
  end if;
  if exists(select from public.cms_supplier_models where supplier_id=p_supplier and lower(reference)='sx-sq4') then
    raise exception 'O fornecedor já tem um SX-SQ4. Use a importação normal para adicionar cores ao modelo existente.';
  end if;
  insert into public.cms_supplier_models(supplier_id,manufacturer,name,reference,category,currency,image,options)
    values(p_supplier,'JIAJI','JIAJI SX-SQ4','SX-SQ4','Microcarros elétricos',p_currency,
      (select value->>'image' from jsonb_array_elements(p_rows) where value->>'reference'='30'),
      '{"interior":["Black","Beige","White"],"wheels":["Black","Silver"],"roof":["Body colour","Black","White","Custom"],
        "hood":["Body colour","Black","White","Custom"],"mirrors":["Body colour","Black","White","Custom"],"equipment":[]}'::jsonb
      ||jsonb_build_object('examples',p_examples,'source_notes',p_source_notes)) returning id into model_key;
  perform public.cms_import_supplier_colours(p_id,model_key,p_source,p_rows);
  select jsonb_agg(jsonb_build_object('model_id',model_key,'colour_id',c.id,'quantity',0,
    'configuration','{"roof":"Body colour","hood":"Body colour","mirrors":"Body colour"}'::jsonb) order by selected.ordinality)
    into colours from unnest(array['30','29','28','27','26','2','9','5','7','6']) with ordinality as selected(code,ordinality)
    join public.cms_supplier_colours c on c.model_id=model_key and c.reference=selected.code;
  order_key:=public.cms_save_purchase_order(p_id,null,jsonb_build_object('supplier_id',p_supplier,'currency',p_currency,'target',14),colours);
  update public.cms_partners set private_data=private_data || jsonb_build_object('attachments',
    coalesce(private_data->'attachments','[]'::jsonb) || jsonb_build_array(jsonb_build_object('name',p_source,'path',p_file))) where id=p_supplier;
  return order_key;
end $$;
revoke all on function public.cms_import_initial_supplier_catalogue(uuid,uuid,text,text,jsonb,jsonb,text,jsonb) from public,anon;
grant execute on function public.cms_import_initial_supplier_catalogue(uuid,uuid,text,text,jsonb,jsonb,text,jsonb) to authenticated;

commit;
