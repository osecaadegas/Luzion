begin;

create table public.luzion_sales_agents (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 100),
  phone text not null check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  crm_user_id uuid references public.cms_users(user_id) on delete set null,
  active boolean not null default true,
  sort_order integer not null default 0,
  last_whatsapp_inbound_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (archived_at is null or not active)
);
create unique index luzion_sales_agent_phone on public.luzion_sales_agents(phone) where archived_at is null;
create unique index luzion_sales_agent_user on public.luzion_sales_agents(crm_user_id) where archived_at is null and crm_user_id is not null;
insert into public.luzion_sales_agents(name,phone,sort_order)
values ('Comercial 1','+351924698832',1),('Comercial 2','+351936626909',2);

alter table public.luzion_web_chat_sessions add column operator_taken_over_at timestamptz;

alter table public.cms_enquiries
  add column assigned_agent_id uuid references public.luzion_sales_agents(id),
  add column assigned_agent_name text,
  add column sales_contact_requested_at timestamptz,
  add column sales_contact_availability text check (length(sales_contact_availability)<=120),
  add column lead_notified_at timestamptz;
create index luzion_sales_claimed_leads on public.cms_enquiries(assigned_agent_id) where assigned_agent_id is not null;

create table public.luzion_sales_alerts (
  enquiry_id uuid not null references public.cms_enquiries(id) on delete cascade,
  agent_id uuid not null references public.luzion_sales_agents(id),
  state text not null default 'pending' check(state in ('pending','sending','sent','failed','uncertain')),
  recipient_phone text,
  external_id text,
  error_code text,
  updated_at timestamptz not null default now(),
  primary key(enquiry_id,agent_id)
);
create index luzion_sales_alerts_to_send on public.luzion_sales_alerts(agent_id,updated_at)
  where state in ('pending','failed');

create table public.luzion_sales_claim_clicks (
  message_id text primary key check(length(message_id) between 1 and 512),
  received_at timestamptz not null default now()
);

alter table public.luzion_sales_agents enable row level security;
alter table public.luzion_sales_alerts enable row level security;
alter table public.luzion_sales_claim_clicks enable row level security;
revoke all on public.luzion_sales_agents,public.luzion_sales_alerts,public.luzion_sales_claim_clicks from public,anon,authenticated;
grant select,insert,update on public.luzion_sales_agents,public.luzion_sales_alerts to service_role;
grant insert,select on public.luzion_sales_claim_clicks to service_role;
grant select(user_id,role,enabled,display_name) on public.cms_users to service_role;
grant update(assigned_to,assigned_agent_id,assigned_agent_name,sales_contact_requested_at,sales_contact_availability,lead_notified_at)
  on public.cms_enquiries to service_role;

create function public.luzion_sales_agent_inbound(p_phone text,p_at timestamptz) returns uuid
language sql set search_path='' as $$
  update public.luzion_sales_agents set last_whatsapp_inbound_at=greatest(last_whatsapp_inbound_at,least(p_at,now()))
    where phone='+'||p_phone and active and archived_at is null returning id
$$;

create function public.luzion_sales_request(p_lead uuid,p_phone text,p_availability text) returns boolean
language plpgsql set search_path='' as $$
begin
  update public.cms_enquiries e set sales_contact_requested_at=coalesce(sales_contact_requested_at,now()),
    sales_contact_availability=coalesce(nullif(left(btrim(p_availability),120),''),sales_contact_availability)
    where e.id=p_lead and e.status not in ('lost','won') and (
      (p_phone is not null and exists(select from public.luzion_whatsapp_leads w where w.crm_enquiry_id=e.id and w.phone_number=p_phone))
      or (p_phone is null and e.source='sandrine' and exists(
        select from public.luzion_web_chat_sessions w where w.crm_enquiry_id=e.id and w.expires_at>now())));
  if not found then return false; end if;
  insert into public.luzion_sales_alerts(enquiry_id,agent_id)
    select e.id,a.id from public.cms_enquiries e cross join public.luzion_sales_agents a
      where e.id=p_lead and e.assigned_agent_id is null and a.active and a.archived_at is null
        and (e.assigned_to is null or e.assigned_to=a.crm_user_id)
    on conflict do nothing;
  return true;
end $$;

create function public.luzion_sales_take_alerts(p_lead uuid,p_agent uuid,p_template boolean,p_retry boolean) returns jsonb
language sql set search_path='' as $$
  with ready as (
    select n.enquiry_id,n.agent_id,a.phone,coalesce(a.last_whatsapp_inbound_at>now()-interval '24 hours',false) as direct
      from public.luzion_sales_alerts n join public.luzion_sales_agents a on a.id=n.agent_id
      join public.cms_enquiries e on e.id=n.enquiry_id
    where (p_lead is not null or p_agent is not null)
      and (p_lead is null or n.enquiry_id=p_lead) and (p_agent is null or a.id=p_agent)
      and (n.state='pending' or (p_retry and n.state='failed'))
      and a.active and a.archived_at is null
      and (p_template or a.last_whatsapp_inbound_at>now()-interval '24 hours')
      and e.status not in ('lost','won') and e.assigned_agent_id is null and (e.assigned_to is null or e.assigned_to=a.crm_user_id)
      and not exists(select from public.luzion_whatsapp_leads w where w.crm_enquiry_id=e.id and w.operator_taken_over_at is not null)
      and not exists(select from public.luzion_web_chat_sessions w where w.crm_enquiry_id=e.id and w.expires_at>now() and w.operator_taken_over_at is not null)
    order by a.sort_order,a.id,n.updated_at,n.enquiry_id limit (case when p_lead is null then 10 end) for update of n skip locked
  ), taken as (
    update public.luzion_sales_alerts n set state='sending',recipient_phone=r.phone,error_code=null,updated_at=now()
      from ready r where n.enquiry_id=r.enquiry_id and n.agent_id=r.agent_id
      returning n.enquiry_id,n.agent_id,n.recipient_phone,r.direct
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'lead_id',t.enquiry_id,'agent_id',t.agent_id,'to',t.recipient_phone,'direct',t.direct,
    'name',e.name,'phone',e.phone,'zone',e.location_zone,'age',e.age_info,'licence',e.license_status,
    'payment',e.payment_preference,'benefit',e.campaign_choice,'confirmed',e.campaign_choice_confirmed,
    'availability',e.sales_contact_availability,'summary',e.qualification_summary,'intent',e.qualification_intent
  )),'[]'::jsonb) from taken t join public.cms_enquiries e on e.id=t.enquiry_id
$$;

create function public.luzion_sales_finish_alert(p_lead uuid,p_agent uuid,p_external text,p_error text,p_uncertain boolean)
returns void language plpgsql set search_path='' as $$
begin
  update public.luzion_sales_alerts set state=case when p_external is not null then 'sent' when p_uncertain then 'uncertain' else 'failed' end,
    external_id=left(p_external,512),error_code=left(p_error,60),updated_at=now()
    where enquiry_id=p_lead and agent_id=p_agent and state='sending';
  if found and p_external is not null then
    update public.cms_enquiries set lead_notified_at=now() where id=p_lead and lead_notified_at is null;
  end if;
end $$;

create function public.luzion_sales_claim(p_lead uuid,p_agent uuid,p_phone text,p_user uuid,p_click text) returns jsonb
language plpgsql set search_path='' as $$
declare
  agent public.luzion_sales_agents;
  winner text;
  owner uuid;
  claimed uuid;
  manual boolean;
begin
  select * into agent from public.luzion_sales_agents a
    where a.active and a.archived_at is null and
      ((p_user is not null and p_phone is null and a.crm_user_id=p_user and exists(
        select from public.cms_users u where u.user_id=p_user and u.enabled and u.role in ('super','admin','commercial')))
       or (p_user is null and p_phone is not null and a.id=p_agent and a.phone='+'||p_phone))
    for share;
  if not found or not exists(select from public.luzion_sales_alerts n where n.enquiry_id=p_lead and n.agent_id=agent.id
    and (p_phone is null or (n.recipient_phone=agent.phone and n.state in ('sending','sent','uncertain')))) then
    return jsonb_build_object('status','forbidden');
  end if;
  if p_click is not null then
    insert into public.luzion_sales_claim_clicks(message_id) values(p_click) on conflict do nothing;
    if not found then return jsonb_build_object('status','duplicate'); end if;
  end if;

  -- Message replies already lock the WhatsApp conversation before updating CRM data.
  perform 1 from public.luzion_whatsapp_leads where crm_enquiry_id=p_lead order by phone_number for update;
  perform 1 from public.luzion_web_chat_sessions where crm_enquiry_id=p_lead order by session_key for update;
  select exists(select from public.luzion_whatsapp_leads where crm_enquiry_id=p_lead and operator_taken_over_at is not null)
      or exists(select from public.luzion_web_chat_sessions where crm_enquiry_id=p_lead and expires_at>now() and operator_taken_over_at is not null) into manual;
  if not manual then
    update public.cms_enquiries set assigned_agent_id=agent.id,assigned_agent_name=agent.name,
      assigned_to=coalesce(agent.crm_user_id,assigned_to)
      where id=p_lead and assigned_agent_id is null and status not in ('lost','won')
        and (assigned_to is null or assigned_to=agent.crm_user_id)
      returning id into claimed;
  end if;
  if claimed is not null then
    update public.luzion_whatsapp_leads set operator_taken_over_at=now(),updated_at=now() where crm_enquiry_id=p_lead;
    update public.luzion_web_chat_sessions set operator_taken_over_at=now() where crm_enquiry_id=p_lead and expires_at>now();
    return jsonb_build_object('status','won','winner',agent.name,'leadId',p_lead);
  end if;
  select assigned_agent_id,coalesce(assigned_agent_name,(select display_name from public.cms_users where user_id=assigned_to))
    into owner,winner from public.cms_enquiries where id=p_lead;
  if owner=agent.id then return jsonb_build_object('status','owned','winner',winner,'leadId',p_lead); end if;
  return jsonb_build_object('status','taken','winner',winner);
end $$;

revoke all on function public.luzion_sales_agent_inbound(text,timestamptz),
  public.luzion_sales_request(uuid,text,text),public.luzion_sales_take_alerts(uuid,uuid,boolean,boolean),
  public.luzion_sales_finish_alert(uuid,uuid,text,text,boolean),public.luzion_sales_claim(uuid,uuid,text,uuid,text)
  from public,anon,authenticated;
grant execute on function public.luzion_sales_agent_inbound(text,timestamptz),
  public.luzion_sales_request(uuid,text,text),public.luzion_sales_take_alerts(uuid,uuid,boolean,boolean),
  public.luzion_sales_finish_alert(uuid,uuid,text,text,boolean),public.luzion_sales_claim(uuid,uuid,text,uuid,text)
  to service_role;
create or replace function public.luzion_save_web_chat_turn(p_key text,p_revision integer,p_turn uuid,p_history jsonb,p_answer jsonb)
returns boolean language plpgsql set search_path = '' as $$
begin
  if p_revision=0 then
    delete from public.luzion_web_chat_sessions where session_key=p_key and expires_at<=now();
    delete from public.luzion_web_chat_sessions where session_key in (
      select session_key from public.luzion_web_chat_sessions where expires_at<=now()
      order by expires_at limit 50 for update skip locked
    );
    insert into public.luzion_web_chat_sessions(session_key,revision,last_turn,history,answer)
      values(p_key,1,p_turn,p_history,p_answer) on conflict(session_key) do nothing;
  else
    update public.luzion_web_chat_sessions set revision=p_revision+1,last_turn=p_turn,history=p_history,
      answer=p_answer,expires_at=now()+interval '24 hours' where session_key=p_key and revision=p_revision and expires_at>now() and operator_taken_over_at is null;
  end if;
  return found;
end $$;
revoke all on function public.luzion_save_web_chat_turn(text,integer,uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.luzion_save_web_chat_turn(text,integer,uuid,jsonb,jsonb) to service_role;

create or replace function public.cms_whatsapp_conversation_status(p_enquiry uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists(select 1 from public.cms_enquiries e where e.id=p_enquiry
    and (luzion_private.has_role('super','admin') or (luzion_private.has_role('commercial') and e.assigned_to=auth.uid()))) then
    raise exception 'Acesso recusado' using errcode='42501';
  end if;
  return coalesce((select jsonb_build_object('paused',operator_taken_over_at is not null,'followUp',handoff_at is not null,'phone',phone_number,'channel','whatsapp')
    from public.luzion_whatsapp_leads where crm_enquiry_id=p_enquiry order by updated_at desc limit 1),
    (select jsonb_build_object('paused',operator_taken_over_at is not null,'followUp',true,'channel','web')
    from public.luzion_web_chat_sessions where crm_enquiry_id=p_enquiry and expires_at>now() order by expires_at desc limit 1));
end $$;

create or replace function public.cms_take_over_whatsapp_conversation(p_enquiry uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.cms_whatsapp_conversation_status(p_enquiry);
  update public.luzion_whatsapp_leads set operator_taken_over_at=coalesce(operator_taken_over_at,now()),updated_at=now()
    where crm_enquiry_id=p_enquiry;
  if not found then
    update public.luzion_web_chat_sessions set operator_taken_over_at=coalesce(operator_taken_over_at,now())
      where crm_enquiry_id=p_enquiry and expires_at>now();
    if not found then raise exception 'Não há uma conversa ativa ligada a este contacto.'; end if;
  end if;
end $$;

create or replace function public.cms_release_whatsapp_conversation(p_enquiry uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.cms_whatsapp_conversation_status(p_enquiry);
  update public.luzion_whatsapp_leads set operator_taken_over_at=null,automation_resumed_at=now(),updated_at=now()
    where crm_enquiry_id=p_enquiry and operator_taken_over_at is not null;
  if not found then
    update public.luzion_web_chat_sessions set operator_taken_over_at=null
      where crm_enquiry_id=p_enquiry and expires_at>now() and operator_taken_over_at is not null;
    if not found then raise exception 'O assistente já está disponível para esta conversa.'; end if;
  end if;
end $$;

revoke all on function public.cms_whatsapp_conversation_status(uuid),public.cms_take_over_whatsapp_conversation(uuid),public.cms_release_whatsapp_conversation(uuid) from public,anon;
grant execute on function public.cms_whatsapp_conversation_status(uuid),public.cms_take_over_whatsapp_conversation(uuid),public.cms_release_whatsapp_conversation(uuid) to authenticated;

create or replace function public.cms_search_referral_leads(p_search text,p_stage text,p_page integer,p_due boolean,p_filters jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
  accents constant text:='áàâãäéèêëíìîïóòôõöúùûüç';
  plain constant text:='aaaaaeeeeiiiiooooouuuuc';
  term text:=translate(lower(nullif(left(btrim(p_search),150),'')),accents,plain);
  zone text:=translate(lower(nullif(left(btrim(p_filters->>'zone'),61),'')),accents,plain);
begin
  if not luzion_private.has_role('admin','super','commercial') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  with recursive categories(id) as (
    select id from public.cms_categories where id=p_filters->>'category'
    union all select c.id from public.cms_categories c join categories on c.parent_id=categories.id
  ), matches as materialized (
    select e.id,e.name,e.email,e.phone,e.company,e.product_id,e.source,e.status,e.created_at,e.assigned_to,e.follow_up,
      e.referral_reference,e.customer_id,e.referral_at,c.code,a.name as affiliate,e.estimated_value,
      e.location_zone,e.license_status,e.payment_preference,e.campaign_choice,e.qualification_summary,e.assigned_agent_name
    from public.cms_enquiries e left join public.cms_referral_codes c on c.id=e.referral_code_id
    left join public.cms_affiliates a on a.id=c.affiliate_id left join public.cms_products p on p.id=e.product_id
    where (luzion_private.has_role('admin','super') or e.assigned_to=auth.uid())
      and (p_stage is null or e.status=p_stage)
      and (not coalesce(p_due,false) or (e.follow_up<=(now() at time zone 'Europe/Lisbon')::date and e.status not in ('lost','won')))
      and (term is null or strpos(translate(lower(concat_ws(' ',e.name,e.email,e.phone,e.company,e.referral_reference,c.code,
        e.location_zone,e.qualification_summary)),accents,plain),term)>0)
      and (zone is null or strpos(translate(lower(e.location_zone),accents,plain),zone)>0)
      and (p_filters->>'payment' is null or e.payment_preference=p_filters->>'payment')
      and (p_filters->>'affiliate' is null or strpos(lower(a.name),lower(left(p_filters->>'affiliate',150)))>0)
      and (p_filters->>'code' is null or c.code=upper(p_filters->>'code'))
      and (p_filters->>'campaign' is null or e.campaign_id::text=p_filters->>'campaign')
      and (p_filters->>'product' is null or e.product_id=p_filters->>'product')
      and (p_filters->>'category' is null or p.category_id in (select id from categories))
      and (p_filters->>'employee' is null or e.assigned_to::text=p_filters->>'employee')
      and (p_filters->>'from' is null or e.created_at>=((p_filters->>'from')::date::timestamp at time zone 'Europe/Lisbon'))
      and (p_filters->>'until' is null or e.created_at<(((p_filters->>'until')::date+1)::timestamp at time zone 'Europe/Lisbon'))
  ), page as (
    select * from matches order by created_at desc,id limit 25 offset (greatest(0,least(p_page,100000))::bigint*25)
  )
  select jsonb_build_object('total',(select count(*) from matches),
    'items',coalesce((select jsonb_agg(page order by created_at desc,id) from page),'[]')) into result;
  return result;
end $$;
revoke all on function public.cms_search_referral_leads(text,text,integer,boolean,jsonb) from public,anon;
grant execute on function public.cms_search_referral_leads(text,text,integer,boolean,jsonb) to authenticated;

commit;
