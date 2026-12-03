begin;

create or replace function public.cms_remove_draft(p_id text,p_updated_at timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare quantity integer;
begin
  if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;

  select stock_quantity into quantity from public.cms_products
    where id=p_id and updated_at=p_updated_at and status in ('draft','archived') for update;
  if not found then
    raise exception 'Só é possível eliminar um rascunho ou produto arquivado. Atualize a lista antes de tentar novamente.';
  end if;
  if quantity > 0 then
    raise exception 'O produto ainda tem unidades em stock e deve permanecer arquivado.';
  end if;
  if exists(select 1 from public.cms_enquiries where product_id=p_id)
    or exists(select 1 from public.cms_stock_history where product_id=p_id)
    or exists(select 1 from public.cms_sales where product_id=p_id)
    or exists(select 1 from public.cms_reservations where product_id=p_id)
    or exists(select 1 from public.cms_analytics_events where product_id=p_id)
    or exists(select 1 from public.cms_product_redirects where product_id=p_id)
    or exists(select 1 from public.cms_audit where entity='cms_products' and
      ((current->>'id'=p_id and current->>'status'='published') or (previous->>'id'=p_id and previous->>'status'='published'))) then
    raise exception 'O produto tem histórico comercial ou de publicação. Mantenha-o arquivado para preservar esse histórico.';
  end if;

  delete from public.cms_products where id=p_id;
end $$;

revoke all on function public.cms_remove_draft(text,timestamptz) from public,anon;
grant execute on function public.cms_remove_draft(text,timestamptz) to authenticated;

commit;
