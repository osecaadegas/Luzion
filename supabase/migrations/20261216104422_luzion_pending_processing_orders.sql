do $migration$
declare
  definition text := pg_get_functiondef('public.cms_admin_overview(date,date,text,uuid,text,uuid)'::regprocedure);
  old_filter text := 'o.status in (''pending_approval'',''ready'',''sent'',''quotation'',''confirmed'',''deposit'',''production'',''ready_shipping'',''shipped'',''customs'')';
  new_filter text := 'o.status in (''processing'',''pending_approval'',''ready'',''sent'',''quotation'',''confirmed'',''deposit'',''production'',''ready_shipping'',''shipped'',''customs'')';
begin
  if position(new_filter in definition)>0 then return; end if;
  if (length(definition)-length(replace(definition,old_filter,''))) <> length(old_filter) then
    raise exception 'Filtro de encomendas pendentes inesperado na função cms_admin_overview.';
  end if;
  execute replace(definition,old_filter,new_filter);
end
$migration$;
