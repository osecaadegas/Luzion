begin;

alter table public.cms_campaigns add column archived boolean not null default false;

create function luzion_private.ignore_archived_traffic_campaign() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.campaign_id is not null and exists(
    select 1 from public.cms_campaigns where id=new.campaign_id and archived
  ) then
    new.campaign_id:=null;
  end if;
  return new;
end $$;
revoke all on function luzion_private.ignore_archived_traffic_campaign() from public,anon,authenticated;
create trigger cms_ignore_archived_traffic_campaign before insert on public.cms_traffic_visits
  for each row execute function luzion_private.ignore_archived_traffic_campaign();

create or replace function luzion_private.referral_code_active(c public.cms_referral_codes) returns boolean
language sql stable set search_path='' as $$
  select c.status='active' and c.starts_on<=(now() at time zone 'Europe/Lisbon')::date
    and (c.ends_on is null or c.ends_on>=(now() at time zone 'Europe/Lisbon')::date)
    and exists(select 1 from public.cms_affiliates a where a.id=c.affiliate_id and a.enabled)
    and (c.campaign_id is null or exists(select 1 from public.cms_campaigns k where k.id=c.campaign_id and not k.archived))
$$;

create function public.cms_revoke_staff_access(p_user uuid) returns void
language plpgsql security definer set search_path='' as $$
declare is_super boolean;
begin
  if p_user is null or p_user=auth.uid() then
    raise exception 'Não pode revogar o acesso da sua própria conta.' using errcode='42501';
  end if;
  is_super:=luzion_private.has_role('super');
  if not (is_super or luzion_private.has_role('admin')) then
    raise exception 'Acesso recusado.' using errcode='42501';
  end if;
  update public.cms_users set enabled=false
    where user_id=p_user and (is_super or role in ('commercial','editor','analyst'));
  if not found then
    raise exception 'Apenas um superadministrador pode revogar este acesso.' using errcode='42501';
  end if;
end $$;
revoke all on function public.cms_revoke_staff_access(uuid) from public,anon;
grant execute on function public.cms_revoke_staff_access(uuid) to authenticated;

create function public.cms_revoke_affiliate_access(p_affiliate uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not luzion_private.referral_management() then
    raise exception 'Acesso recusado.' using errcode='42501';
  end if;
  update public.cms_affiliates set enabled=false where id=p_affiliate;
  if not found then raise exception 'Parceiro indisponível.'; end if;
end $$;
revoke all on function public.cms_revoke_affiliate_access(uuid) from public,anon;
grant execute on function public.cms_revoke_affiliate_access(uuid) to authenticated;

commit;
