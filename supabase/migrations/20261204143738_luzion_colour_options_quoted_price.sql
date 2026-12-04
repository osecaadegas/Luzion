create or replace function luzion_private.snapshot_supplier_configuration()
returns trigger language plpgsql set search_path='' as $$
declare
  model public.cms_supplier_models%rowtype;
  selected jsonb:=new.configuration->'supplier_options';
  options jsonb;
  surcharge numeric;
  matched integer;
begin
  select * into model from public.cms_supplier_models where id=new.model_id;
  new.snapshot:=new.snapshot||jsonb_build_object('retail_price',model.retail_price,'product_id',model.product_id);
  selected:=coalesce(selected,'[]');
  if jsonb_typeof(selected)<>'array' or jsonb_array_length(selected)>250 then
    raise exception 'Seleção de opções inválida.';
  end if;
  with eligible as (
    select o.*,g.name group_name,g.slot,g.multiple,coalesce(m.surcharge,o.surcharge) applied_price
    from public.cms_supplier_options o
    join public.cms_supplier_option_groups g on g.id=o.group_id
    left join public.cms_supplier_option_models m on m.option_id=o.id and m.model_id=new.model_id
    where o.supplier_id=model.supplier_id and o.active and coalesce(m.enabled,o.all_models)
      and selected ? o.id::text
  )
  select count(*),coalesce(sum(applied_price),0),coalesce(jsonb_agg(jsonb_build_object(
    'reference',reference,'name',name,'supplier_name',supplier_name,'group',group_name,'slot',slot,'image',image,
    'lead_days',lead_days,'minimum_quantity',minimum_quantity,'surcharge',applied_price
  ) order by group_name,reference),'[]') into matched,surcharge,options
  from eligible
  where multiple or (select count(*) from eligible e where e.group_id=eligible.group_id)=1;
  if matched<>jsonb_array_length(selected) or exists (
    select from public.cms_supplier_option_exclusions e
    where selected ? e.option_id::text and selected ? e.incompatible_id::text
  ) then raise exception 'Opções de fornecedor incompatíveis.'; end if;
  if options @> '[{"slot":"exterior"}]' then
    if new.colour_id is not null then raise exception 'Escolha apenas uma cor exterior.'; end if;
    if (select count(*) from jsonb_array_elements(options) o where o->>'slot'='exterior')<>1 then
      raise exception 'Escolha apenas uma cor exterior.';
    end if;
  elsif new.colour_id is null and exists(select from public.cms_supplier_colours where model_id=model.id and active) then
    raise exception 'Selecione uma cor disponível para este modelo.';
  end if;
  new.snapshot:=new.snapshot||jsonb_build_object('supplier_options',options,'base_price',model.price);
  -- When a supplier quotes the complete configuration, retain the explicit unit price.
  if matched>0 and model.price is not null then new.unit_price:=model.price+surcharge; end if;
  return new;
end $$;
