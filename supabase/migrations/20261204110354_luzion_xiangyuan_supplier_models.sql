begin;

-- Register the manufacturer models already verified in Luzion's product catalogue.
-- Public retail prices and descriptive specifications do not define purchase terms.
do $$
declare
  supplier public.cms_partners%rowtype;
begin
  select * into supplier
  from public.cms_partners
  where kind='supplier'
    and lower(btrim(name))='taizhou xiangyuan new energy technology co., ltd.'
    and private_data->>'active' is distinct from 'false'
  order by id limit 1;
  if supplier.id is null then return; end if;

  with verified(product_id, reference) as (values
    ('xiangyuan-sx-sq4','SX-SQ4'),
    ('luzion-tres-rodas','AERA-SQ3'),
    ('xiangyuan-sq3-pickup','AERA-SQ3-Pickup Truck'),
    ('xiangyuan-sq4-pickup','AERA-SQ4-Pickup Truck'),
    ('xiangyuan-sq4-cargo-box','AERA-SQ4-Cargo With Box'),
    ('xiangyuan-triciclo-lazer','AERA-Leisure')
  ), catalogue as (
    select p.id,p.name,p.data,c.name as category,v.reference
    from verified v join public.cms_products p on p.id=v.product_id
    join public.cms_categories c on c.id=p.category_id
    where lower(btrim(p.data->>'manufacturer'))=lower(btrim(supplier.name))
      and (lower(btrim(p.model))=lower(v.reference) or (p.id='luzion-tres-rodas' and upper(btrim(p.model))='SQ3'))
  ), linked as (
    update public.cms_supplier_models m set product_id=c.id
    from catalogue c
    where m.supplier_id=supplier.id and lower(btrim(m.reference))=lower(c.reference)
      and m.product_id is null
    returning m.id
  )
  insert into public.cms_supplier_models(supplier_id,manufacturer,name,reference,category,currency,specifications,product_id)
  select supplier.id,supplier.name,c.name,c.reference,c.category,
    upper(coalesce(nullif(btrim(supplier.private_data->>'currency'),''),'EUR')),
    coalesce(left(c.data->>'shortDescription',12000),''),c.id
  from catalogue c
  where not exists(
    select 1 from public.cms_supplier_models m where m.supplier_id=supplier.id
      and (lower(btrim(m.reference))=lower(c.reference) or m.product_id=c.id)
  )
  on conflict do nothing;
end $$;

commit;
