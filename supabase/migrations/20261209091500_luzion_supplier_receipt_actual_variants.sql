begin;

-- One order line may be delivered in several configurations. The order itself remains unchanged.
create table public.cms_supplier_receipt_allocations (
  receipt_id uuid not null references public.cms_purchase_order_receipts(id) on delete restrict,
  order_id uuid not null references public.cms_purchase_orders(id) on delete restrict,
  position integer not null,
  allocation_index integer not null,
  quantity integer not null check (quantity > 0),
  model_id uuid not null references public.cms_supplier_models(id) on delete restrict,
  colour_id uuid references public.cms_supplier_colours(id) on delete restrict,
  configuration jsonb not null check (jsonb_typeof(configuration)='object' and octet_length(configuration::text)<=12000),
  original_model_id uuid not null,
  original_colour_id uuid,
  original_configuration jsonb not null,
  primary key (receipt_id,position,allocation_index),
  foreign key (order_id,position) references public.cms_purchase_order_items(order_id,position) on delete restrict
);
create index cms_supplier_receipt_allocations_order on public.cms_supplier_receipt_allocations(order_id,position);
alter table public.cms_supplier_receipt_allocations enable row level security;
revoke all on public.cms_supplier_receipt_allocations from public,anon,authenticated;
grant select on public.cms_supplier_receipt_allocations to authenticated;
create policy procurement_read on public.cms_supplier_receipt_allocations for select to authenticated
  using ((select luzion_private.has_role('admin','super')));

create or replace function public.cms_confirm_supplier_receipt(p_order uuid,p_version integer,p_receipt uuid,p_entries jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare
  o public.cms_purchase_orders%rowtype;
  previous public.cms_purchase_order_receipts%rowtype;
  entry jsonb; allocation jsonb;
  line public.cms_purchase_order_items%rowtype; part public.cms_purchase_order_parts%rowtype;
  model public.cms_supplier_models%rowtype;
  accepted integer; issue_units integer; issue text; note text; already integer; remaining integer;
  product text; received_total integer:=0; next_status text; variant text;
  vehicle_count integer; part_count integer; total_count integer;
  allocation_total integer; allocation_quantity integer; allocation_index integer;
  actual_model uuid; actual_colour uuid; actual_configuration jsonb;
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  if p_receipt is null or jsonb_typeof(p_entries) is distinct from 'array' or jsonb_array_length(p_entries)>250
    or octet_length(p_entries::text)>100000 then raise exception 'Verifique a lista da receção.'; end if;
  select * into o from public.cms_purchase_orders where id=p_order for update;
  if not found then raise exception 'Encomenda indisponível.'; end if;
  select * into previous from public.cms_purchase_order_receipts where id=p_receipt;
  if found then
    if previous.order_id=p_order and previous.entry=jsonb_build_object('kind','checklist','lines',p_entries) then return; end if;
    raise exception 'Esta referência de receção já foi utilizada.';
  end if;
  if o.version is distinct from p_version then raise exception 'A encomenda mudou. Reabra-a antes de confirmar a receção.'; end if;
  if o.status<>'processing' then raise exception 'Esta encomenda não está em processamento.'; end if;
  select count(*) into vehicle_count from public.cms_purchase_order_items where order_id=p_order and quantity>0;
  select count(*) into part_count from public.cms_purchase_order_parts where order_id=p_order and quantity>0;
  total_count:=vehicle_count+part_count;
  if jsonb_array_length(p_entries)<>total_count or total_count=0 then raise exception 'Confirme todas as linhas da encomenda.'; end if;
  if exists(select from jsonb_array_elements(p_entries) e group by e->>'kind',e->>'position',e->>'part_id' having count(*)>1) then
    raise exception 'Há artigos repetidos na receção.';
  end if;
  insert into public.cms_purchase_order_receipts(id,order_id,received_by,entry)
    values(p_receipt,p_order,auth.uid(),jsonb_build_object('kind','checklist','lines',p_entries));
  for entry in select value from jsonb_array_elements(p_entries) loop
    if (entry->>'accepted') !~ '^(0|[1-9][0-9]*)$' or (entry->>'discrepancy_quantity') !~ '^(0|[1-9][0-9]*)$' then
      raise exception 'Indique quantidades inteiras válidas.';
    end if;
    accepted:=(entry->>'accepted')::integer; issue_units:=(entry->>'discrepancy_quantity')::integer;
    issue:=nullif(entry->>'discrepancy',''); note:=coalesce(entry->>'note','');
    if length(note)>1000 or (issue is null and issue_units<>0) or (issue is not null and issue_units=0)
      or (issue is not null and issue not in ('missing','damaged','wrong_variant'))
      or (issue in ('damaged','wrong_variant') and btrim(note)='') then
      raise exception 'Verifique a discrepância e a respetiva nota.';
    end if;
    if entry->>'kind'='vehicle' then
      if (entry->>'position') !~ '^[1-9][0-9]*$' then raise exception 'Linha de viatura inválida.'; end if;
      select * into line from public.cms_purchase_order_items where order_id=p_order and position=(entry->>'position')::integer and quantity>0;
      if not found then raise exception 'Linha de viatura inválida.'; end if;
      select coalesce(sum(r.accepted),0) into already from public.cms_supplier_receipt_lines r
        where r.order_id=p_order and r.kind='vehicle' and r.position=line.position;
      select already+count(*) into already from public.cms_received_vehicles v where v.order_id=p_order and v.position=line.position;
      remaining:=line.quantity-already;
      if accepted+issue_units>remaining then raise exception 'A quantidade da linha % ultrapassa o que falta receber.',line.position; end if;
      if entry ? 'allocations' then
        if jsonb_typeof(entry->'allocations')<>'array' or jsonb_array_length(entry->'allocations')>250 then
          raise exception 'Verifique as variantes recebidas da linha %.',line.position;
        end if;
        allocation_total:=0; allocation_index:=0;
        for allocation in select value from jsonb_array_elements(entry->'allocations') loop
          if (allocation->>'quantity') !~ '^[1-9][0-9]*$' then raise exception 'Quantidade de variante inválida na linha %.',line.position; end if;
          allocation_quantity:=(allocation->>'quantity')::integer;
          allocation_total:=allocation_total+allocation_quantity;
          if allocation_total>remaining then raise exception 'A quantidade da linha % ultrapassa o que falta receber.',line.position; end if;
          actual_model:=coalesce(nullif(allocation->>'model_id','')::uuid,line.model_id);
          actual_colour:=coalesce(nullif(allocation->>'colour_id','')::uuid,line.colour_id);
          actual_configuration:=coalesce(allocation->'configuration',line.configuration);
          if jsonb_typeof(actual_configuration)<>'object' or octet_length(actual_configuration::text)>12000 then
            raise exception 'Configuração inválida na linha %.',line.position;
          end if;
          select * into model from public.cms_supplier_models where id=actual_model and supplier_id=o.supplier_id;
          if not found then raise exception 'Modelo recebido inválido na linha %.',line.position; end if;
          if actual_colour is not null and not exists(select from public.cms_supplier_colours c where c.id=actual_colour and c.model_id=actual_model) then
            raise exception 'Cor recebida incompatível com o modelo da linha %.',line.position;
          end if;
          product:=coalesce(nullif(model.product_id,''),nullif(line.snapshot->>'product_id',''));
          if actual_model<>line.model_id then product:=nullif(model.product_id,''); end if;
          if product is null or not exists(select from public.cms_products where id=product) then
            raise exception 'Associe o modelo recebido da linha % a um produto antes de receber.',line.position;
          end if;
          allocation_index:=allocation_index+1;
          insert into public.cms_supplier_receipt_allocations(receipt_id,order_id,position,allocation_index,quantity,
            model_id,colour_id,configuration,original_model_id,original_colour_id,original_configuration)
            values(p_receipt,p_order,line.position,allocation_index,allocation_quantity,actual_model,actual_colour,
              actual_configuration,line.model_id,line.colour_id,line.configuration);
          variant:=md5(actual_model::text||'|'||coalesce(actual_colour::text,'')||'|'||actual_configuration::text);
          insert into public.cms_supplier_stock_variants(product_id,model_id,colour_id,configuration,variant_key,stock_quantity)
            values(product,actual_model,actual_colour,actual_configuration,variant,allocation_quantity)
            on conflict(product_id,variant_key) do update set stock_quantity=public.cms_supplier_stock_variants.stock_quantity+excluded.stock_quantity;
          perform set_config('luzion.purchase_order_id',p_order::text,true);
          perform set_config('luzion.purchase_receipt_id',p_receipt::text,true);
          update public.cms_products p set stock_quantity=coalesce(p.stock_quantity,0)+allocation_quantity,status='published'
            where p.id=product and p.status<>'archived' and exists(
              select from public.cms_categories c where c.id=p.category_id and c.status='published'
                and luzion_private.category_visible(c.id));
          if not found then raise exception 'Publique a categoria e complete a ficha do produto recebido antes de confirmar a receção.'; end if;
          perform set_config('luzion.purchase_order_id','',true);
          perform set_config('luzion.purchase_receipt_id','',true);
        end loop;
        if allocation_total<>accepted then raise exception 'As quantidades aceites da linha % não coincidem com as variantes.',line.position; end if;
      elsif accepted>0 then
        -- Existing clients remain compatible. Their acceptance uses the ordered configuration.
        select coalesce(line.snapshot->>'product_id',m.product_id) into product
          from public.cms_supplier_models m where m.id=line.model_id;
        if product is null or not exists(select from public.cms_products where id=product) then
          raise exception 'Associe o modelo da linha % a um produto antes de receber.',line.position;
        end if;
        variant:=md5(line.model_id::text||'|'||coalesce(line.colour_id::text,'')||'|'||line.configuration::text);
        insert into public.cms_supplier_stock_variants(product_id,model_id,colour_id,configuration,variant_key,stock_quantity)
          values(product,line.model_id,line.colour_id,line.configuration,variant,accepted)
          on conflict(product_id,variant_key) do update set stock_quantity=public.cms_supplier_stock_variants.stock_quantity+excluded.stock_quantity;
        perform set_config('luzion.purchase_order_id',p_order::text,true);
        perform set_config('luzion.purchase_receipt_id',p_receipt::text,true);
        update public.cms_products p set stock_quantity=coalesce(p.stock_quantity,0)+accepted,status='published'
          where p.id=product and p.status<>'archived' and exists(
            select from public.cms_categories c where c.id=p.category_id and c.status='published'
              and luzion_private.category_visible(c.id));
        if not found then raise exception 'Publique a categoria e complete a ficha do produto recebido antes de confirmar a receção.'; end if;
        perform set_config('luzion.purchase_order_id','',true);
        perform set_config('luzion.purchase_receipt_id','',true);
      end if;
      insert into public.cms_supplier_receipt_lines(receipt_id,order_id,kind,position,accepted,discrepancy,discrepancy_quantity,note)
        values(p_receipt,p_order,'vehicle',line.position,accepted,issue,issue_units,note);
    elsif entry->>'kind'='part' then
      if (entry->>'part_id') is null then raise exception 'Linha de peça inválida.'; end if;
      select * into part from public.cms_purchase_order_parts where order_id=p_order and part_id=(entry->>'part_id')::uuid and quantity>0;
      if not found then raise exception 'Linha de peça inválida.'; end if;
      select coalesce(sum(r.accepted),0) into already from public.cms_supplier_receipt_lines r
        where r.order_id=p_order and r.kind='part' and r.part_id=part.part_id;
      select already+coalesce(sum(r.quantity),0) into already from public.cms_received_parts r
        where r.order_id=p_order and r.ordered_part_id=part.part_id;
      remaining:=part.quantity-already;
      if accepted+issue_units>remaining then raise exception 'A quantidade da peça ultrapassa o que falta receber.'; end if;
      if accepted>0 then update public.cms_supplier_parts set stock=stock+accepted where id=part.part_id; end if;
      insert into public.cms_supplier_receipt_lines(receipt_id,order_id,kind,part_id,accepted,discrepancy,discrepancy_quantity,note)
        values(p_receipt,p_order,'part',part.part_id,accepted,issue,issue_units,note);
    else raise exception 'Tipo de artigo inválido.';
    end if;
    received_total:=received_total+accepted;
  end loop;
  if received_total=0 and not exists(select from public.cms_supplier_receipt_lines where receipt_id=p_receipt and discrepancy_quantity>0) then
    raise exception 'Indique uma quantidade aceite ou uma discrepância.';
  end if;
  next_status:='processing';
  if not exists(select from public.cms_purchase_order_items i where i.order_id=p_order and i.quantity>
    (select coalesce(sum(r.accepted),0) from public.cms_supplier_receipt_lines r where r.order_id=p_order and r.kind='vehicle' and r.position=i.position))
    and not exists(select from public.cms_purchase_order_parts i where i.order_id=p_order and i.quantity>
    (select coalesce(sum(r.accepted),0) from public.cms_supplier_receipt_lines r where r.order_id=p_order and r.kind='part' and r.part_id=i.part_id)) then
    next_status:='received';
  end if;
  update public.cms_purchase_orders set status=next_status,version=version+1,updated_at=now(),
    received_at=case when next_status='received' then now() else received_at end where id=p_order;
  insert into public.cms_purchase_order_history(order_id,actor,action,old_status,new_status,details)
    values(p_order,auth.uid(),'receipt',o.status,next_status,jsonb_build_object('receipt_id',p_receipt,'quantity',received_total));
end $$;

commit;
