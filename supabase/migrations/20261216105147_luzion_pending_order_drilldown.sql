do $migration$
declare
  definition text := pg_get_functiondef('public.cms_admin_overview(date,date,text,uuid,text,uuid)'::regprocedure);
  old_columns text := 'o.status,o.expected_date';
  new_columns text := 'o.status,o.expected_date,o.supplier_id,o.order_date,o.created_at';
  count_field text := '''pendingOrders'',case when manager then (select count(*) from orders) end,';
  list_field text := '''pendingOrderRows'',case when manager then (select coalesce(jsonb_agg(jsonb_build_object(''id'',id,''number'',number,''status'',status,''supplier'',supplier,''supplier_id'',supplier_id,''order_date'',order_date) order by created_at desc,id),''[]''::jsonb) from orders) end,';
begin
  if position(list_field in definition)>0 then return; end if;
  if position(old_columns in definition)=0 or position(count_field in definition)=0
     or position('o.status in (''processing'',' in definition)=0 then
    raise exception 'Definição inesperada de cms_admin_overview.';
  end if;
  definition := replace(definition,old_columns,new_columns);
  definition := replace(definition,'from public.cms_purchase_orders o where manager','from public.cms_purchase_orders o where manager and o.deleted_at is null');
  definition := replace(definition,'select * from orders where expected_date','select id,number,supplier,status,expected_date from orders where expected_date');
  execute replace(definition,count_field,count_field || chr(10) || '    ' || list_field);
end
$migration$;
