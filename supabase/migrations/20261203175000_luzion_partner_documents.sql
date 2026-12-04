begin;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('luzion-commercial-documents','luzion-commercial-documents',false,10485760,array['application/pdf'])
on conflict(id) do nothing;
create table public.cms_customer_documents (
  id uuid primary key default gen_random_uuid(),
  enquiry_id uuid not null references public.cms_enquiries on delete restrict,
  path text not null unique,
  label text not null check(length(btrim(label)) between 1 and 150),
  created_at timestamptz not null default now()
);
alter table public.cms_customer_documents enable row level security;
revoke all on public.cms_customer_documents from public,anon,authenticated;
grant select on public.cms_customer_documents to authenticated;
create policy customer_document_notices on public.cms_customer_documents for select to authenticated using (
  exists(select 1 from public.cms_enquiries e where e.id=enquiry_id and (
    luzion_private.has_role('admin','super') or e.assigned_to=auth.uid() and luzion_private.has_role('commercial')))
  or luzion_private.has_role('admin','super')
);
create trigger cms_audit_change after insert on public.cms_customer_documents
  for each row execute function luzion_private.audit_change();

alter table public.cms_affiliate_payouts add column receipt_object text;

create function luzion_private.can_read_commercial_document(p_path text) returns boolean
language sql stable security definer set search_path='' as $$
  select case when p_path like 'enquiries/%' then
    exists(select 1 from public.cms_customer_documents d join public.cms_enquiries e on e.id=d.enquiry_id
      where d.path=p_path and (e.customer_id=auth.uid() or luzion_private.has_role('admin','super')
        or (e.assigned_to=auth.uid() and luzion_private.has_role('commercial'))))
  else exists(select 1 from public.cms_affiliate_payouts p join public.cms_affiliates a on a.id=p.affiliate_id
    where p.receipt_object=p_path and (luzion_private.referral_finance() or (a.user_id=auth.uid() and a.enabled and p.paid_at is not null))) end
$$;
revoke all on function luzion_private.can_read_commercial_document(text) from public,anon;
grant execute on function luzion_private.can_read_commercial_document(text) to authenticated;
create policy luzion_commercial_pdf_read on storage.objects for select to authenticated using (
  bucket_id='luzion-commercial-documents' and luzion_private.can_read_commercial_document(name)
);
create function luzion_private.can_upload_commercial_document(p_path text) returns boolean
language sql stable security definer set search_path='' as $$
  select p_path ~ '^(enquiries|payments)/[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$'
    and ((p_path like 'enquiries/%' and luzion_private.has_role('admin','super'))
      or (p_path like 'payments/%' and luzion_private.referral_finance()))
$$;
revoke all on function luzion_private.can_upload_commercial_document(text) from public,anon;
grant execute on function luzion_private.can_upload_commercial_document(text) to authenticated;
create policy luzion_commercial_pdf_upload on storage.objects for insert to authenticated with check (
  bucket_id='luzion-commercial-documents' and luzion_private.can_upload_commercial_document(name)
);

create function public.cms_save_commercial_document(p_id uuid,p_path text,p_label text) returns void
language plpgsql security definer set search_path='' as $$
begin
  if p_path ~ ('^enquiries/'||p_id::text||'/[0-9a-f-]{36}\.pdf$') then
    if not luzion_private.has_role('admin','super') then raise exception 'Acesso recusado' using errcode='42501'; end if;
    if not exists(select 1 from public.cms_enquiries where id=p_id and customer_id is not null) then
      raise exception 'Ligue a conta verificada do cliente antes de disponibilizar documentos.';
    end if;
    if not exists(select 1 from storage.objects where bucket_id='luzion-commercial-documents' and name=p_path) then
      raise exception 'Documento indisponível.';
    end if;
    insert into public.cms_customer_documents(enquiry_id,path,label) values(p_id,p_path,btrim(p_label));
  elsif p_path ~ ('^payments/'||p_id::text||'/[0-9a-f-]{36}\.pdf$') then
    if not luzion_private.referral_finance() then raise exception 'Acesso recusado' using errcode='42501'; end if;
    if not exists(select 1 from storage.objects where bucket_id='luzion-commercial-documents' and name=p_path) then
      raise exception 'Comprovativo indisponível.';
    end if;
    update public.cms_affiliate_payouts set receipt_object=p_path where id=p_id and cancelled_at is null;
    if not found then raise exception 'Pagamento indisponível.'; end if;
  else raise exception 'Caminho do documento inválido.'; end if;
end $$;

create function public.cms_my_commercial_documents(p_kind text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if auth.uid() is null then raise exception 'Acesso recusado' using errcode='42501'; end if;
  if p_kind='enquiries' then
    select jsonb_agg(x) into result from (select d.path,d.label,d.created_at from public.cms_customer_documents d
      join public.cms_enquiries e on e.id=d.enquiry_id where e.customer_id=auth.uid() order by d.created_at desc limit 100) x;
  elsif p_kind='payments' then
    select jsonb_agg(x) into result from (select p.receipt_object as path,p.reference as label,p.paid_at as created_at
      from public.cms_affiliate_payouts p join public.cms_affiliates a on a.id=p.affiliate_id
      where a.user_id=auth.uid() and a.enabled and p.paid_at is not null and p.receipt_object is not null
      order by p.paid_at desc limit 100) x;
  else raise exception 'Tipo de documento inválido.'; end if;
  return coalesce(result,'[]'::jsonb);
end $$;
revoke all on function public.cms_save_commercial_document(uuid,text,text),public.cms_my_commercial_documents(text) from public,anon;
grant execute on function public.cms_save_commercial_document(uuid,text,text),public.cms_my_commercial_documents(text) to authenticated;

commit;
