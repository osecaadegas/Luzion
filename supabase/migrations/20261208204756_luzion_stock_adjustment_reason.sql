alter table public.cms_stock_history add column reason text;

create or replace function luzion_private.log_product_stock() returns trigger
language plpgsql security definer set search_path = '' as $$
declare previous integer; reserved bigint; sale_key uuid; adjustment_reason text;
begin
  if tg_op='UPDATE' then previous:=old.stock_quantity; end if;
  if previous is not distinct from new.stock_quantity then return new; end if;
  select coalesce(sum(quantity),0) into reserved from public.cms_reservations
    where product_id=new.id and status='active';
  if reserved>coalesce(new.stock_quantity,0) then
    raise exception 'O stock não pode ficar abaixo das unidades reservadas.';
  end if;
  sale_key:=nullif(current_setting('luzion.sale_id',true),'')::uuid;
  adjustment_reason:=nullif(current_setting('luzion.stock_reason',true),'');
  insert into public.cms_stock_history(product_id,actor,before_quantity,after_quantity,sale_id,reason)
    values (new.id,auth.uid(),previous,new.stock_quantity,sale_key,adjustment_reason);
  return new;
end $$;

create function public.cms_adjust_inventory_with_reason(
  p_product text,p_expected integer,p_stock integer,p_low integer,p_cost numeric,p_reason text
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  if p_stock is distinct from p_expected and (nullif(btrim(p_reason),'') is null or length(btrim(p_reason))>500) then
    raise exception 'Indique o motivo do ajuste de stock (até 500 caracteres).';
  end if;
  perform set_config('luzion.stock_reason',coalesce(btrim(p_reason),''),true);
  perform public.cms_adjust_inventory(p_product,p_expected,p_stock,p_low,p_cost);
end $$;
revoke all on function public.cms_adjust_inventory_with_reason(text,integer,integer,integer,numeric,text) from public,anon;
grant execute on function public.cms_adjust_inventory_with_reason(text,integer,integer,integer,numeric,text) to authenticated;
revoke execute on function public.cms_adjust_inventory(text,integer,integer,integer,numeric) from authenticated;
