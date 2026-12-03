begin;

-- The existing catalogue audit triggers retain the previous rows for recovery.
select id from public.cms_products where id='luzion-jiaji-l6e' for update;
delete from public.cms_products p
where p.id='luzion-jiaji-l6e' and p.status in ('draft','archived') and coalesce(p.stock_quantity,0)=0
  and coalesce(p.data->'images','[]'::jsonb)='[]'::jsonb
  and not exists(select 1 from public.cms_enquiries where product_id=p.id)
  and not exists(select 1 from public.cms_stock_history where product_id=p.id)
  and not exists(select 1 from public.cms_sales where product_id=p.id)
  and not exists(select 1 from public.cms_reservations where product_id=p.id)
  and not exists(select 1 from public.cms_analytics_events where product_id=p.id)
  and not exists(select 1 from public.cms_product_redirects where product_id=p.id)
  and not exists(select 1 from public.cms_vehicle_configurations where product_id=p.id)
  and not exists(select 1 from public.cms_audit a where a.entity='cms_products' and
    ((a.current->>'id'=p.id and a.current->>'status'='published') or (a.previous->>'id'=p.id and a.previous->>'status'='published')));

select id from public.cms_categories where id in ('assisted-cadeiras-eletricas','garden-maquinas-de-rastos',
  'machinery-escavadoras','machinery-retroescavadoras','machinery') order by id for update;
delete from public.cms_categories c
where c.id in ('assisted-cadeiras-eletricas','garden-maquinas-de-rastos','machinery-escavadoras','machinery-retroescavadoras')
  and not exists(select 1 from public.cms_categories where parent_id=c.id or (template_id=c.id and id<>c.id))
  and not exists(select 1 from public.cms_products p where p.category_id=c.id
    or p.data->'additionalSubcategories' ? c.slug)
  and not exists(select 1 from public.cms_specifications where category_id=c.id)
  and not exists(select 1 from public.cms_sales where category_id=c.id)
  and not exists(select 1 from public.cms_analytics_events where category_id=c.id);

-- Keep the machinery specification template and existing marketing content for reuse.
update public.cms_categories c set status='archived'
where c.id='machinery' and c.status<>'archived'
  and not exists(select 1 from public.cms_categories where parent_id=c.id)
  and not exists(select 1 from public.cms_products where category_id=c.id);

commit;
