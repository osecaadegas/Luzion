begin;

alter table public.cms_purchase_orders drop constraint cms_purchase_orders_status_check;
alter table public.cms_purchase_orders add constraint cms_purchase_orders_status_check
  check(status in ('draft','processing','pending_approval','ready','sent','quotation','confirmed','deposit','production','ready_shipping','shipped','customs','received','completed','cancelled'));

-- Quantity receipts coexist with the older VIN based receiving records.
create table public.cms_supplier_receipt_lines (
  receipt_id uuid not null references public.cms_purchase_order_receipts(id) on delete restrict,
  order_id uuid not null references public.cms_purchase_orders(id) on delete restrict,
  kind text not null check(kind in ('vehicle','part')),
  position integer,
  part_id uuid,
  accepted integer not null check(accepted>=0),
  discrepancy text check(discrepancy in ('missing','damaged','wrong_variant')),
  discrepancy_quantity integer not null default 0 check(discrepancy_quantity>=0),
  note text not null default '' check(length(note)<=1000),
  check((kind='vehicle' and position is not null and part_id is null) or
        (kind='part' and part_id is not null and position is null)),
  check((discrepancy is null and discrepancy_quantity=0) or (discrepancy is not null and discrepancy_quantity>0)),
  check(discrepancy not in ('damaged','wrong_variant') or length(btrim(note))>0)
);
create unique index cms_supplier_receipt_vehicle_line on public.cms_supplier_receipt_lines(receipt_id,position) where kind='vehicle';
create unique index cms_supplier_receipt_part_line on public.cms_supplier_receipt_lines(receipt_id,part_id) where kind='part';
create index cms_supplier_receipt_order_line on public.cms_supplier_receipt_lines(order_id,kind,position,part_id);
alter table public.cms_supplier_receipt_lines enable row level security;
revoke all on public.cms_supplier_receipt_lines from public,anon,authenticated;
grant select on public.cms_supplier_receipt_lines to authenticated;
create policy procurement_read on public.cms_supplier_receipt_lines for select to authenticated
  using ((select luzion_private.has_role('admin','super')));

create table public.cms_supplier_stock_variants (
  product_id text not null references public.cms_products(id) on delete restrict,
  model_id uuid not null references public.cms_supplier_models(id) on delete restrict,
  colour_id uuid,
  configuration jsonb not null,
  variant_key text not null,
  stock_quantity integer not null default 0 check(stock_quantity>=0),
  primary key(product_id,variant_key)
);
alter table public.cms_supplier_stock_variants enable row level security;
revoke all on public.cms_supplier_stock_variants from public,anon,authenticated;
grant select on public.cms_supplier_stock_variants to authenticated;
create policy procurement_read on public.cms_supplier_stock_variants for select to authenticated
  using ((select luzion_private.has_role('admin','super')));

create function public.cms_finalize_purchase_order(p_id uuid,p_version integer)
returns void language plpgsql security definer set search_path='' as $$
declare current_order public.cms_purchase_orders%rowtype;
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  select * into current_order from public.cms_purchase_orders where id=p_id for update;
  if not found or current_order.version is distinct from p_version then raise exception 'Reabra a encomenda antes de a finalizar.'; end if;
  if current_order.status<>'draft' then raise exception 'Só é possível finalizar um rascunho.'; end if;
  if not exists(select from public.cms_purchase_order_items where order_id=p_id and quantity>0)
    and not exists(select from public.cms_purchase_order_parts where order_id=p_id and quantity>0) then
    raise exception 'Adicione pelo menos um artigo à encomenda.';
  end if;
  update public.cms_purchase_orders set status='processing',version=version+1,updated_at=now() where id=p_id;
  insert into public.cms_purchase_order_history(order_id,actor,action,old_status,new_status)
    values(p_id,auth.uid(),'finalize','draft','processing');
end $$;
revoke all on function public.cms_finalize_purchase_order(uuid,integer) from public,anon;
grant execute on function public.cms_finalize_purchase_order(uuid,integer) to authenticated;

create function public.cms_confirm_supplier_receipt(p_order uuid,p_version integer,p_receipt uuid,p_entries jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare
  o public.cms_purchase_orders%rowtype;
  previous public.cms_purchase_order_receipts%rowtype;
  entry jsonb; line public.cms_purchase_order_items%rowtype; part public.cms_purchase_order_parts%rowtype;
  accepted integer; issue_units integer; issue text; note text; already integer; remaining integer;
  product text; received_total integer:=0; next_status text; variant text;
  vehicle_count integer; part_count integer; total_count integer;
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  if p_receipt is null or jsonb_typeof(p_entries) is distinct from 'array' or jsonb_array_length(p_entries)>250
    or octet_length(p_entries::text)>17000 then raise exception 'Verifique a lista da receção.'; end if;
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
      select * into line from public.cms_purchase_order_items where order_id=p_order and position=(entry->>'position')::integer and quantity>0;
      if not found then raise exception 'Linha de veículo inválida.'; end if;
      select coalesce(sum(r.accepted),0) into already from public.cms_supplier_receipt_lines r
        where r.order_id=p_order and r.kind='vehicle' and r.position=line.position;
      select already+count(*) into already from public.cms_received_vehicles v where v.order_id=p_order and v.position=line.position;
      remaining:=line.quantity-already;
      if accepted+issue_units>remaining then raise exception 'A quantidade da linha % ultrapassa o que falta receber.',line.position; end if;
      if accepted>0 then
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
        update public.cms_products set stock_quantity=coalesce(stock_quantity,0)+accepted where id=product;
        perform set_config('luzion.purchase_order_id','',true);
        perform set_config('luzion.purchase_receipt_id','',true);
      end if;
      insert into public.cms_supplier_receipt_lines(receipt_id,order_id,kind,position,accepted,discrepancy,discrepancy_quantity,note)
        values(p_receipt,p_order,'vehicle',line.position,accepted,issue,issue_units,note);
    elsif entry->>'kind'='part' then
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
revoke all on function public.cms_confirm_supplier_receipt(uuid,integer,uuid,jsonb) from public,anon;
grant execute on function public.cms_confirm_supplier_receipt(uuid,integer,uuid,jsonb) to authenticated;
commit;
