begin;

alter table public.luzion_whatsapp_settings add column service_guidance text not null default ''
  check (length(service_guidance)<=4000);
alter table public.luzion_whatsapp_leads add column crm_enquiry_id uuid references public.cms_enquiries on delete set null,
  add column automation_resumed_at timestamptz;

create function public.luzion_whatsapp_knowledge() returns jsonb
language sql stable security definer set search_path = '' as $$
  with products as (
    select p.id,p.name,p.model,c.name as category,
      left(p.data->>'shortDescription',400) as description,
      case when p.price_mode in ('fixed','from','promotion') then coalesce(
        case when p.price_mode='promotion' then p.promotional_price end,p.price) end as advertised_price_eur,
      p.price_mode,p.vat_included,p.data->'specs' as published_specifications
    from public.cms_products p join public.cms_categories c on c.id=p.category_id
    where p.status='published' and luzion_private.category_visible(c.id)
    order by p.display_order,p.id limit 100
  )
  select jsonb_build_object('products',coalesce((select jsonb_agg(products) from products),'[]'::jsonb),
    'store',(select jsonb_build_object('street',data->>'streetAddress','area',data->>'postalArea','hours',data->>'hours')
      from public.cms_settings where id='business'),
    'guidance',(select service_guidance from public.luzion_whatsapp_settings where id=1))
$$;

create function public.luzion_whatsapp_claim(p_phone text,p_message text) returns text
language plpgsql security definer set search_path = '' as $$
declare handed_off timestamptz; cutoff timestamptz:=now()-interval '2 minutes';
begin
  select handoff_at into handed_off from public.luzion_whatsapp_leads where phone_number=p_phone for update;
  if not found or handed_off is not null then return 'done'; end if;
  if exists(select 1 from public.luzion_whatsapp_messages where phone_number=p_phone and message_id<>p_message
    and direction='inbound' and replied_at is null and processing_started_at>=cutoff) then return 'busy'; end if;
  update public.luzion_whatsapp_messages set processing_started_at=now()
    where phone_number=p_phone and message_id=p_message and direction='inbound' and replied_at is null
      and (processing_started_at is null or processing_started_at<cutoff);
  if found then return 'claimed'; end if;
  return 'done';
end $$;

create function public.luzion_whatsapp_capture_handoff(p_phone text,p_name text,p_product text,p_summary text,
  p_timing text,p_type text,p_qualified boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare existing_id uuid; result uuid; product_key text; kind text;
begin
  select crm_enquiry_id into existing_id from public.luzion_whatsapp_leads where phone_number=p_phone for update;
  if not found or p_phone !~ '^[0-9]{7,15}$' then raise exception 'Contacto WhatsApp inválido.'; end if;
  select p.id into product_key from public.cms_products p where p.id=p_product and p.status='published'
    and luzion_private.category_visible(p.category_id);
  kind:=case when p_qualified and p_type in ('test-drive','demonstracao','financiamento','proposta') then p_type else 'informacao' end;
  if existing_id is not null and exists(select 1 from public.cms_enquiries where id=existing_id and status not in ('won','lost')) then
    if kind<>'informacao' then
      update public.cms_enquiries set status='qualified',product_id=coalesce(product_id,product_key),
        details=details || jsonb_build_object('tipo_pedido',kind)
        where id=existing_id and status in ('new','contacted');
    end if;
    return existing_id;
  end if;
  insert into public.cms_enquiries(name,phone,product_id,source,message,details)
    values(coalesce(nullif(left(btrim(p_name),120),''),'Contacto WhatsApp'),'+'||p_phone,product_key,'whatsapp',
      coalesce(nullif(left(btrim(p_summary),500),''),'Pedido de atendimento no WhatsApp.'),
      jsonb_strip_nulls(jsonb_build_object('tipo_pedido',kind,'purchase_timing',nullif(left(btrim(p_timing),120),''),'whatsapp_assistant',true)))
    returning id into result;
  if kind<>'informacao' then update public.cms_enquiries set status='qualified' where id=result; end if;
  update public.luzion_whatsapp_leads set crm_enquiry_id=result where phone_number=p_phone;
  return result;
end $$;

create function public.luzion_whatsapp_complete_reply(p_phone text,p_inbound text,p_outbound text,p_reply text,
  p_name text,p_customer_time timestamptz,p_result jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.luzion_whatsapp_leads where phone_number=p_phone for update;
  update public.luzion_whatsapp_messages set replied_at=now(),processing_started_at=null
    where phone_number=p_phone and direction='inbound' and message_id=p_inbound and replied_at is null;
  if not found then return; end if;
  insert into public.luzion_whatsapp_messages(message_id,phone_number,direction,body,received_at,replied_at)
    values(p_outbound,p_phone,'outbound',p_reply,now(),now()) on conflict (message_id) do nothing;
  update public.luzion_whatsapp_leads set
    customer_name=coalesce(nullif(left(btrim(p_name),120),''),customer_name),
    status=coalesce(p_result->>'status',status),
    model_interest=coalesce(p_result->>'model_interest',model_interest),
    purchase_timing=coalesce(p_result->>'purchase_timing',purchase_timing),
    wants_quote=coalesce((p_result->>'wants_quote')::boolean,wants_quote),
    wants_test_drive=coalesce((p_result->>'wants_test_drive')::boolean,wants_test_drive),
    ready_to_buy=coalesce((p_result->>'ready_to_buy')::boolean,ready_to_buy),
    summary=coalesce(p_result->>'summary',summary),
    handoff_at=case when p_result->>'handoff'='true' then coalesce(handoff_at,now()) else handoff_at end,
    last_customer_message_at=greatest(last_customer_message_at,p_customer_time),updated_at=now()
    where phone_number=p_phone;
end $$;

revoke all on function public.luzion_whatsapp_knowledge(),public.luzion_whatsapp_claim(text,text),
  public.luzion_whatsapp_capture_handoff(text,text,text,text,text,text,boolean),
  public.luzion_whatsapp_complete_reply(text,text,text,text,text,timestamptz,jsonb) from public,anon,authenticated;
grant execute on function public.luzion_whatsapp_knowledge(),public.luzion_whatsapp_claim(text,text),
  public.luzion_whatsapp_capture_handoff(text,text,text,text,text,text,boolean),
  public.luzion_whatsapp_complete_reply(text,text,text,text,text,timestamptz,jsonb) to service_role;

create function public.cms_resume_whatsapp_assistant(p_enquiry uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists(select 1 from public.cms_enquiries e where e.id=p_enquiry and
    (luzion_private.has_role('super','admin') or (luzion_private.has_role('commercial') and e.assigned_to=auth.uid()))) then
    raise exception 'Acesso recusado' using errcode='42501';
  end if;
  update public.luzion_whatsapp_leads set handoff_at=null,automation_resumed_at=now(),status='information',wants_quote=false,
    wants_test_drive=false,ready_to_buy=false,model_interest=null,purchase_timing=null,summary='',updated_at=now()
    where crm_enquiry_id=p_enquiry and handoff_at is not null;
  if not found then raise exception 'O assistente já está disponível para esta conversa.'; end if;
end $$;
revoke all on function public.cms_resume_whatsapp_assistant(uuid) from public,anon;
grant execute on function public.cms_resume_whatsapp_assistant(uuid) to authenticated;

commit;
