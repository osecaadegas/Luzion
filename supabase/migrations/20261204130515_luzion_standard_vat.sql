begin;

create function luzion_private.apply_standard_vat()
returns trigger language plpgsql set search_path='' as $$
begin
  new.vat_rate:=23;
  return new;
end $$;

revoke all on function luzion_private.apply_standard_vat() from public,anon,authenticated;

create trigger cms_sales_standard_vat before insert on public.cms_sales
  for each row execute function luzion_private.apply_standard_vat();
create trigger cms_lead_proposals_standard_vat before insert on public.cms_lead_proposals
  for each row execute function luzion_private.apply_standard_vat();

commit;
