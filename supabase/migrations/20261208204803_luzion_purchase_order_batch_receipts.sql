create table public.cms_purchase_order_receipt_batches (
  id uuid primary key,
  order_id uuid not null references public.cms_purchase_orders on delete restrict,
  entries jsonb not null check (jsonb_typeof(entries)='array' and jsonb_array_length(entries) between 1 and 50),
  received_at timestamptz not null default now()
);
alter table public.cms_purchase_order_receipt_batches enable row level security;
revoke all on public.cms_purchase_order_receipt_batches from public,anon,authenticated;

create function public.cms_receive_purchase_order_batch(p_order uuid,p_version integer,p_receipt uuid,p_entries jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare existing public.cms_purchase_order_receipt_batches%rowtype;
  entry jsonb; position integer:=0; derived uuid;
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  if p_order is null or p_version is null or p_receipt is null or jsonb_typeof(p_entries) is distinct from 'array'
    or jsonb_array_length(p_entries) not between 1 and 50 or octet_length(p_entries::text)>250000 then
    raise exception 'Verifique as linhas da receção.';
  end if;
  insert into public.cms_purchase_order_receipt_batches(id,order_id,entries) values(p_receipt,p_order,p_entries)
    on conflict(id) do nothing;
  if not found then
    select * into existing from public.cms_purchase_order_receipt_batches where id=p_receipt;
    if existing.order_id=p_order and existing.entries=p_entries then return; end if;
    raise exception 'Referência de receção já utilizada.';
  end if;
  for entry in select value from jsonb_array_elements(p_entries) loop
    position:=position+1;
    derived:=pg_catalog.md5(p_receipt::text||':'||position::text)::uuid;
    perform luzion_private.receive_purchase_order(p_order,p_version+position-1,derived,entry);
  end loop;
end $$;
revoke all on function public.cms_receive_purchase_order_batch(uuid,integer,uuid,jsonb) from public,anon;
grant execute on function public.cms_receive_purchase_order_batch(uuid,integer,uuid,jsonb) to authenticated;
