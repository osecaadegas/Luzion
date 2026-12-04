begin;

create function public.cms_finish_affiliate_sale(p_sale uuid,p_vehicle text,p_financing text,p_delivery text) returns void
language plpgsql security definer set search_path='' as $$
declare sale public.cms_sales; enquiry public.cms_enquiries; c public.cms_referral_codes; rate numeric(12,2);
begin
  if not (luzion_private.referral_finance() or luzion_private.has_role('manager')) then
    raise exception 'Acesso recusado' using errcode='42501';
  end if;
  select * into sale from public.cms_sales where id=p_sale for update;
  if not found then raise exception 'Venda indisponível.'; end if;
  if sale.completed_at is not null then
    update public.cms_sales set vehicle_ref=nullif(btrim(p_vehicle),''),delivery_status=p_delivery
      where id=p_sale and (vehicle_ref is distinct from nullif(btrim(p_vehicle),'') or delivery_status is distinct from p_delivery);
    return;
  end if;
  if sale.payment_status<>'paid' or p_financing not in ('not_applicable','approved') then
    raise exception 'Confirme o pagamento integral e resolva o financiamento antes de concluir a venda.';
  end if;
  if sale.lead_id is not null then
    select * into enquiry from public.cms_enquiries where id=sale.lead_id for update;
    select * into c from public.cms_referral_codes where id=enquiry.referral_code_id for share;
    if c.id is not null and luzion_private.referral_eligible(c,sale.product_id) then
      rate:=round(coalesce((c.overrides->>sale.product_id)::numeric,
        (select value::text::numeric from jsonb_each(c.tiers) where key::int<=sale.quantity order by key::int desc limit 1),c.rate),2);
      insert into public.cms_affiliate_commissions(sale_id,affiliate_id,code_id,agreement_revision,unit_rate,units,amount,revenue,gross_profit)
      values(sale.id,c.affiliate_id,c.id,c.revision,rate,sale.quantity,rate*sale.quantity,sale.net_revenue,sale.gross_profit);
    end if;
  end if;
  update public.cms_sales set completed_at=now(),customer_id=enquiry.customer_id,referral_code_id=case when rate is not null then c.id end,
    vehicle_ref=nullif(btrim(p_vehicle),''),financing_status=p_financing,delivery_status=p_delivery
  where id=sale.id;
end $$;

create function public.cms_review_commission(p_sale uuid,p_status text) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not luzion_private.referral_finance() then raise exception 'Acesso recusado' using errcode='42501'; end if;
  update public.cms_affiliate_commissions set stage=p_status where sale_id=p_sale and payout_id is null
    and ((stage='pending' and p_status in ('review','approved','rejected'))
      or (stage='review' and p_status in ('approved','rejected')));
  if not found then raise exception 'A transição não é permitida no estado atual.'; end if;
end $$;

create function public.cms_reverse_affiliate_sale(p_id uuid,p_sale uuid,p_units integer,p_refund numeric,p_cost_recovered numeric,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare item public.cms_affiliate_commissions; reversed record; affiliate uuid; recoverable numeric;
begin
  if not luzion_private.referral_finance() then raise exception 'Acesso recusado' using errcode='42501'; end if;
  select affiliate_id into affiliate from public.cms_affiliate_commissions where sale_id=p_sale;
  perform 1 from public.cms_affiliates where id=affiliate for update;
  select * into item from public.cms_affiliate_commissions where sale_id=p_sale for update;
  if not found then raise exception 'Comissão indisponível.'; end if;
  if exists(select 1 from public.cms_affiliate_adjustments where id=p_id and sale_id=p_sale) then return; end if;
  if item.stage='scheduled' then raise exception 'Reveja o pagamento agendado antes de ajustar a comissão.'; end if;
  select coalesce(sum(units),0) as units,coalesce(sum(revenue),0) as revenue,coalesce(sum(revenue-profit_reduction),0) as costs into reversed
    from public.cms_affiliate_adjustments where sale_id=p_sale;
  select unit_cost*quantity+additional_cost into recoverable from public.cms_sales where id=p_sale;
  if p_units is null or p_units<1 or p_units+reversed.units>item.units or p_refund is null or p_refund<0
    or round(p_refund,2)+reversed.revenue>item.revenue or p_cost_recovered is null or p_cost_recovered<0
    or round(p_cost_recovered,2)+reversed.costs>recoverable then
    raise exception 'Verifique as unidades e os valores do ajuste.';
  end if;
  insert into public.cms_affiliate_adjustments(id,sale_id,units,commission,revenue,profit_reduction,reason)
    values(p_id,p_sale,p_units,item.unit_rate*p_units,p_refund,p_refund-p_cost_recovered,btrim(p_reason));
  if p_units+reversed.units=item.units and item.stage not in ('paid','rejected') then
    update public.cms_affiliate_commissions set stage='reversed' where sale_id=p_sale;
  end if;
end $$;

create function public.cms_schedule_affiliate_payout(p_affiliate uuid,p_sales uuid[],p_reference text) returns uuid
language plpgsql security definer set search_path='' as $$
declare result uuid; total numeric; eligible integer; expected integer; recoveries numeric; adjustments uuid[];
begin
  if not luzion_private.referral_finance() then raise exception 'Acesso recusado' using errcode='42501'; end if;
  perform 1 from public.cms_affiliates where id=p_affiliate for update;
  if not found then raise exception 'Parceiro indisponível.'; end if;
  select id into result from public.cms_affiliate_payouts where affiliate_id=p_affiliate and reference=btrim(p_reference);
  if result is not null then return result; end if;
  select count(distinct sale_id) into expected from unnest(p_sales) as ids(sale_id);
  if expected not between 1 and 200 then raise exception 'Escolha de 1 a 200 comissões.'; end if;
  perform 1 from public.cms_affiliate_commissions where sale_id=any(p_sales) order by sale_id for update;
  select count(*),sum(c.amount-coalesce((select sum(a.commission) from public.cms_affiliate_adjustments a where a.sale_id=c.sale_id),0))
    into eligible,total from public.cms_affiliate_commissions c where c.affiliate_id=p_affiliate and c.sale_id=any(p_sales)
    and c.stage='approved' and c.payout_id is null;
  if eligible<>expected then raise exception 'Algumas comissões já não estão disponíveis para pagamento.'; end if;
  select coalesce(sum(a.commission),0),array_agg(a.id) into recoveries,adjustments
    from public.cms_affiliate_adjustments a join public.cms_affiliate_commissions c on c.sale_id=a.sale_id
    where c.affiliate_id=p_affiliate and c.stage='paid' and a.recovery_payout_id is null;
  if total<=recoveries then raise exception 'O saldo após compensar estornos tem de ser positivo.'; end if;
  insert into public.cms_affiliate_payouts(affiliate_id,reference,amount,recorded_by)
    values(p_affiliate,btrim(p_reference),total-recoveries,auth.uid()) returning id into result;
  update public.cms_affiliate_adjustments set recovery_payout_id=result where id=any(adjustments);
  update public.cms_affiliate_commissions set stage='scheduled',payout_id=result where sale_id=any(p_sales);
  return result;
end $$;

create function public.cms_confirm_affiliate_payout(p_id uuid,p_receipt text) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not luzion_private.referral_finance() then raise exception 'Acesso recusado' using errcode='42501'; end if;
  if length(coalesce(p_receipt,''))>300 then raise exception 'Identificador de comprovativo demasiado longo.'; end if;
  if coalesce(length(btrim(p_receipt)),0)<1 then raise exception 'Registe a referência do comprovativo antes de confirmar.'; end if;
  update public.cms_affiliate_payouts set paid_at=now(),receipt_path=nullif(btrim(p_receipt),'') where id=p_id and paid_at is null and cancelled_at is null;
  if not found then
    if exists(select from public.cms_affiliate_payouts where id=p_id and paid_at is not null) then return; end if;
    raise exception 'Escolha um pagamento agendado por confirmar.';
  end if;
  update public.cms_affiliate_commissions set stage='paid' where payout_id=p_id and stage='scheduled';
end $$;

create function public.cms_cancel_affiliate_payout(p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare affiliate uuid;
begin
  if not luzion_private.referral_finance() then raise exception 'Acesso recusado' using errcode='42501'; end if;
  select affiliate_id into affiliate from public.cms_affiliate_payouts where id=p_id;
  perform 1 from public.cms_affiliates where id=affiliate for update;
  update public.cms_affiliate_payouts set cancelled_at=now() where id=p_id and cancelled_at is null and paid_at is null;
  if not found then raise exception 'Só pode cancelar um pagamento agendado por confirmar.'; end if;
  update public.cms_affiliate_adjustments set recovery_payout_id=null where recovery_payout_id=p_id;
  update public.cms_affiliate_commissions set payout_id=null,stage='approved' where payout_id=p_id and stage='scheduled';
end $$;

create function public.cms_save_customer_profile(p_name text,p_phone text) returns void
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'Acesso recusado' using errcode='42501'; end if;
  insert into public.cms_customer_profiles(user_id,name,phone) values(auth.uid(),btrim(p_name),btrim(p_phone))
  on conflict(user_id) do update set name=excluded.name,phone=excluded.phone;
end $$;

create function public.cms_save_customer_favourite(p_product text,p_saved boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'Acesso recusado' using errcode='42501'; end if;
  if not p_saved then
    delete from public.cms_customer_favourites where user_id=auth.uid() and product_id=p_product;
  elsif exists(select 1 from public.cms_products where id=p_product and status='published' and luzion_private.category_visible(category_id)) then
    insert into public.cms_customer_favourites(user_id,product_id) values(auth.uid(),p_product) on conflict do nothing;
  else raise exception 'Produto indisponível.'; end if;
end $$;

create function public.cms_customer_portal() returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); account record;
begin
  if uid is null then raise exception 'Acesso recusado' using errcode='42501'; end if;
  select email,email_confirmed_at into account from auth.users where id=uid;
  if account.email_confirmed_at is not null then
    update public.cms_affiliates set user_id=uid where enabled and email=lower(account.email) and user_id is null;
  end if;
  return jsonb_build_object('email',account.email,
    'profile',(select jsonb_build_object('name',name,'phone',phone) from public.cms_customer_profiles where user_id=uid),
    'affiliate',exists(select 1 from public.cms_affiliates where user_id=uid and enabled),
    'affiliate_id',(select id from public.cms_affiliates where user_id=uid and enabled),
    'staff',exists(select 1 from public.cms_users where user_id=uid and enabled),
    'favourites',coalesce((select jsonb_agg(x) from (
      select p.id,p.name,p.slug from public.cms_customer_favourites f join public.cms_products p on p.id=f.product_id
      where f.user_id=uid and p.status='published' and luzion_private.category_visible(p.category_id) order by p.name limit 200) x),'[]'::jsonb),
    'enquiries',coalesce((select jsonb_agg(x) from (
      select e.id,e.created_at,e.status,e.details->>'tipo_pedido' as type,p.name as product
      from public.cms_enquiries e left join public.cms_products p on p.id=e.product_id where e.customer_id=uid order by e.created_at desc limit 100) x),'[]'::jsonb),
    'sales',coalesce((select jsonb_agg(x) from (
      select s.id,s.sold_on,p.name as product,s.quantity,s.payment_status,s.financing_status,s.delivery_status,
        s.completed_at is not null as completed,s.net_revenue+s.vat_amount as total
      from public.cms_sales s join public.cms_products p on p.id=s.product_id
      left join public.cms_enquiries e on e.id=s.lead_id
      where s.customer_id=uid or e.customer_id=uid order by s.sold_on desc limit 100) x),'[]'::jsonb));
end $$;

create function public.cms_affiliate_report(p_start date,p_end date,p_affiliate uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare own_id uuid; scope uuid; internal boolean; financial boolean; first_at timestamptz; end_at timestamptz; result jsonb;
begin
  internal:=luzion_private.referral_management() or luzion_private.referral_finance();
  financial:=luzion_private.referral_finance();
  select id into own_id from public.cms_affiliates where user_id=auth.uid() and enabled;
  if internal then scope:=p_affiliate;
  elsif own_id is not null and (p_affiliate is null or p_affiliate=own_id) then scope:=own_id;
  else raise exception 'Acesso recusado' using errcode='42501'; end if;
  if p_start is null or p_end is null or p_start>p_end or p_end-p_start>366 then raise exception 'Escolha um período válido.'; end if;
  first_at:=p_start::timestamp at time zone 'Europe/Lisbon';
  end_at:=(p_end+1)::timestamp at time zone 'Europe/Lisbon';
  with codes as materialized (
    select c.*,a.name as affiliate,a.enabled,coalesce(k.name,'') as campaign from public.cms_referral_codes c
    join public.cms_affiliates a on a.id=c.affiliate_id left join public.cms_campaigns k on k.id=c.campaign_id
    where scope is null or a.id=scope
  ), clicks as materialized (
    select v.code_id,v.visitor_id,v.source,x.clicked_at from public.cms_referral_clicks x
    join public.cms_referral_visits v on v.id=x.visit_id join codes c on c.id=v.code_id
    where x.clicked_at>=first_at and x.clicked_at<end_at
  ), leads as materialized (
    select e.id,e.created_at,e.status,e.qualified_at,e.details from public.cms_enquiries e join codes c on c.id=e.referral_code_id
    where e.created_at>=first_at and e.created_at<end_at
  ), ledger as materialized (
    select x.*,c.code,c.campaign,c.affiliate,s.completed_at,s.vat_rate,p.name as product,e.referral_at,
      coalesce(a.units,0) as reversed_units,coalesce(a.commission,0) as reversed_commission,coalesce(a.revenue,0) as refunded,
      coalesce(a.profit_reduction,0) as profit_reduction
    from public.cms_affiliate_commissions x join codes c on c.id=x.code_id join public.cms_sales s on s.id=x.sale_id
    join public.cms_products p on p.id=s.product_id left join public.cms_enquiries e on e.id=s.lead_id left join lateral
      (select sum(units) as units,sum(commission) as commission,sum(revenue) as revenue,sum(profit_reduction) as profit_reduction
       from public.cms_affiliate_adjustments where sale_id=x.sale_id) a on true
  ), period as materialized (
    select * from ledger where completed_at>=first_at and completed_at<end_at
  ), daily as (
    select d::date as day from generate_series(p_start,p_end,interval '1 day') d
  ), series as (
    select day,coalesce(click_count,0) as clicks,coalesce(lead_count,0) as leads,coalesce(s.units,0) as units,
      case when financial then coalesce(s.revenue,0) end as revenue,
      coalesce(s.commissions,0) as commissions,case when financial then coalesce(s.contribution,0) end as contribution
    from daily left join (select (clicked_at at time zone 'Europe/Lisbon')::date as day,count(*) as click_count
      from clicks group by 1) v using(day)
    left join (select (created_at at time zone 'Europe/Lisbon')::date as day,count(*) as lead_count
      from leads group by 1) l using(day)
    left join (select (completed_at at time zone 'Europe/Lisbon')::date as day,sum(units-reversed_units) as units,
      sum(revenue-refunded) as revenue,sum(case when stage='rejected' then 0 else amount-reversed_commission end) as commissions,
      sum(gross_profit-profit_reduction-case when stage='rejected' then 0 else amount-reversed_commission end) as contribution
      from period group by 1) s using(day)
  ), performance as (
    select c.code,c.affiliate_id,c.affiliate,c.campaign,(select count(*) from clicks x where x.code_id=c.id) as visits,
      (select count(*) from public.cms_enquiries e where e.referral_code_id=c.id and e.created_at>=first_at and e.created_at<end_at) as leads,
      coalesce((select sum(units-reversed_units) from period p where p.code_id=c.id),0) as units
    from codes c
  ), campaign_cost as (
    select case when count(*)>0 and bool_and(k.starts_on>=p_start and k.ends_on<=p_end and k.actual_cost is not null)
      and count(k.ends_on)=count(*) then sum(k.actual_cost) end as total
    from public.cms_campaigns k where k.id in (select campaign_id from codes)
  )
  select jsonb_build_object(
    'affiliates',case when internal then coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'email',email,'enabled',enabled) order by name) from public.cms_affiliates where scope is null or id=scope),'[]'::jsonb) else '[]'::jsonb end,
    'codes',coalesce((select jsonb_agg(case when internal then to_jsonb(codes) else jsonb_build_object(
      'id',id,'code',code,'destination',destination,'platform',platform,'campaign',campaign,'status',status,'rate',rate,
      'starts_on',starts_on,'ends_on',ends_on,'window_days',window_days,'discount',discount) end order by code) from codes),'[]'::jsonb),
    'clicks',(select count(*) from clicks),'visitors',(select count(distinct visitor_id) from clicks),
    'registrations',(select count(distinct v.customer_id) from public.cms_referral_visits v join codes c on c.id=v.code_id
      join auth.users u on u.id=v.customer_id where u.created_at>=first_at and u.created_at<end_at),
    'leads',(select count(*) from leads),'qualified',(select count(*) from leads where qualified_at is not null),
    'finance',(select count(*) from leads where details->>'tipo_pedido'='financiamento'),
    'sales',(select count(*) from period where units>reversed_units),'units',(select coalesce(sum(units-reversed_units),0) from period),
    'revenue',case when financial then (select coalesce(sum(revenue-refunded),0) from period) end,
    'revenueVat',case when financial then (select coalesce(sum(revenue-refunded+round((revenue-refunded)*vat_rate/100,2)),0) from period) end,
    'gross',case when financial then (select coalesce(sum(gross_profit-profit_reduction),0) from period) end,
    'periodCommissions',(select coalesce(sum(case when stage='rejected' then 0 else amount-reversed_commission end),0) from period),
    'contribution',case when financial then (select coalesce(sum(gross_profit-profit_reduction-case when stage='rejected' then 0 else amount-reversed_commission end),0) from period) end,
    'marketingCost',case when financial and scope is null then (select total from campaign_cost) end,
    'referralToSaleDays',(select round(avg(extract(epoch from completed_at-referral_at)/86400),1) from period
      where units>reversed_units and referral_at is not null),
    'pending',(select coalesce(sum(amount-reversed_commission),0) from ledger where stage in ('pending','review')),
    'approved',(select coalesce(sum(amount-reversed_commission),0) from ledger where stage='approved'),
    'scheduled',(select coalesce(sum(amount-reversed_commission),0) from ledger where stage='scheduled'),
    'paid',(select coalesce(sum(amount),0) from public.cms_affiliate_payouts where paid_at is not null and (scope is null or affiliate_id=scope)),
    'recoveries',(select coalesce(sum(a.commission),0) from public.cms_affiliate_adjustments a join ledger l on l.sale_id=a.sale_id
      where l.stage='paid' and a.recovery_payout_id is null),
    'daily',coalesce((select jsonb_agg(series order by day) from series),'[]'::jsonb),
    'performance',coalesce((select jsonb_agg(x order by units desc,leads desc,code) from (
      select * from performance order by units desc,leads desc,code limit 100) x),'[]'::jsonb),
    'affiliatePerformance',coalesce((select jsonb_agg(x order by units desc,leads desc,affiliate) from (
      select affiliate,sum(visits) as visits,sum(leads) as leads,sum(units) as units
      from performance group by affiliate_id,affiliate order by units desc,leads desc,affiliate limit 50) x),'[]'::jsonb),
    'campaignPerformance',coalesce((select jsonb_agg(x order by units desc,leads desc,campaign) from (
      select campaign,sum(visits) as visits,sum(leads) as leads,sum(units) as units
      from performance where campaign<>'' group by campaign order by units desc,leads desc,campaign limit 50) x),'[]'::jsonb),
    'productPerformance',coalesce((select jsonb_agg(x order by units desc,product) from (
      select product,case when internal then affiliate end as affiliate,sum(units-reversed_units) as units
      from period where units>reversed_units group by product,case when internal then affiliate end order by units desc,product limit 50) x),'[]'::jsonb),
    'sources',coalesce((select jsonb_agg(s order by s.visits desc,s.source) from (
      select coalesce(source,'Direto') as source,count(*) as visits from clicks group by 1 order by visits desc limit 25) s),'[]'::jsonb),
    'previous',jsonb_build_object(
      'clicks',(select count(*) from public.cms_referral_clicks x join public.cms_referral_visits v on v.id=x.visit_id join codes c on c.id=v.code_id
        where x.clicked_at >= ((p_start-(p_end-p_start+1))::timestamp at time zone 'Europe/Lisbon') and x.clicked_at<first_at),
      'leads',(select count(*) from public.cms_enquiries e join codes c on c.id=e.referral_code_id
        where e.created_at >= ((p_start-(p_end-p_start+1))::timestamp at time zone 'Europe/Lisbon') and e.created_at<first_at),
      'units',(select coalesce(sum(units-reversed_units),0) from ledger
        where completed_at >= ((p_start-(p_end-p_start+1))::timestamp at time zone 'Europe/Lisbon') and completed_at<first_at)),
    'conversions',coalesce((select jsonb_agg(y) from (
      select jsonb_build_object('reference',sale_id,'product',product,'units',units-reversed_units,'code',code,'campaign',campaign,
        'date',(completed_at at time zone 'Europe/Lisbon')::date,'commission',amount-reversed_commission,'stage',stage)
        || case when internal then jsonb_build_object('affiliate',affiliate,'affiliate_id',affiliate_id) else '{}'::jsonb end
        || case when financial then jsonb_build_object('revenue',revenue-refunded,'gross',gross_profit-profit_reduction,
          'cost',revenue-refunded-gross_profit+profit_reduction,
          'contribution',gross_profit-profit_reduction-case when stage='rejected' then 0 else amount-reversed_commission end)
        else '{}'::jsonb end as y
      from period order by completed_at desc,sale_id limit 500) conversions),'[]'::jsonb),
    'payouts',coalesce((select jsonb_agg(y) from (
      select jsonb_build_object('id',p.id,'reference',p.reference,'amount',p.amount,'paid_at',p.paid_at,
        'created_at',p.created_at,'cancelled_at',p.cancelled_at) as y from public.cms_affiliate_payouts p where scope is null or p.affiliate_id=scope
       order by p.created_at desc limit 150) payouts),'[]'::jsonb)
  ) into result;
  return result;
end $$;

create function public.cms_lead_referral(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  select jsonb_build_object('code',c.code,'affiliate',a.name,'date',e.referral_at,'campaign',k.name,'reference',e.referral_reference)
  into result from public.cms_enquiries e left join public.cms_referral_codes c on c.id=e.referral_code_id
  left join public.cms_affiliates a on a.id=c.affiliate_id left join public.cms_campaigns k on k.id=e.campaign_id where e.id=p_id
    and (luzion_private.referral_management() or luzion_private.has_role('commercial') and e.assigned_to=auth.uid());
  return result;
end $$;

create function public.cms_search_referral_leads(p_search text,p_stage text,p_page integer,p_due boolean,p_filters jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if not luzion_private.has_role('admin','super','commercial') then raise exception 'Acesso recusado' using errcode='42501'; end if;
  with recursive categories(id) as (
    select id from public.cms_categories where id=p_filters->>'category'
    union all select c.id from public.cms_categories c join categories on c.parent_id=categories.id
  ), matches as materialized (
    select e.id,e.name,e.email,e.phone,e.company,e.product_id,e.source,e.status,e.created_at,e.assigned_to,e.follow_up,
      e.referral_reference,e.customer_id,e.referral_at,c.code,a.name as affiliate,e.estimated_value
    from public.cms_enquiries e left join public.cms_referral_codes c on c.id=e.referral_code_id
    left join public.cms_affiliates a on a.id=c.affiliate_id left join public.cms_products p on p.id=e.product_id
    where (luzion_private.has_role('admin','super') or e.assigned_to=auth.uid())
      and (p_stage is null or e.status=p_stage)
      and (not coalesce(p_due,false) or (e.follow_up<=(now() at time zone 'Europe/Lisbon')::date and e.status not in ('lost','won')))
      and (nullif(btrim(p_search),'') is null or strpos(lower(concat_ws(' ',e.name,e.email,e.phone,e.company,e.referral_reference,c.code)),lower(left(btrim(p_search),150)))>0)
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

create function public.cms_link_customer_enquiry(p_lead uuid) returns void
language plpgsql security definer set search_path='' as $$
declare enquiry public.cms_enquiries; match uuid;
begin
  select * into enquiry from public.cms_enquiries where id=p_lead for update;
  if not found or not (luzion_private.has_role('admin','super') or luzion_private.has_role('commercial') and enquiry.assigned_to=auth.uid()) then
    raise exception 'Acesso recusado' using errcode='42501';
  end if;
  if enquiry.customer_id is not null then return; end if;
  select id into match from auth.users where lower(email)=lower(enquiry.email) and email_confirmed_at is not null;
  if match is null then raise exception 'Não há uma conta com este email verificado.'; end if;
  update public.cms_enquiries set customer_id=match where id=p_lead;
  insert into public.cms_audit(actor,entity,operation,current)
    values(auth.uid(),'cms_customer_enquiry','UPDATE',jsonb_build_object('lead',p_lead,'customer',match,'reason','Email verificado confirmado pela equipa'));
end $$;
revoke all on function public.cms_search_referral_leads(text,text,integer,boolean,jsonb),public.cms_link_customer_enquiry(uuid) from public,anon;
grant execute on function public.cms_search_referral_leads(text,text,integer,boolean,jsonb),public.cms_link_customer_enquiry(uuid) to authenticated;

revoke all on function public.cms_finish_affiliate_sale(uuid,text,text,text),public.cms_review_commission(uuid,text),
  public.cms_reverse_affiliate_sale(uuid,uuid,integer,numeric,numeric,text),public.cms_schedule_affiliate_payout(uuid,uuid[],text),
  public.cms_confirm_affiliate_payout(uuid,text),public.cms_cancel_affiliate_payout(uuid),public.cms_save_customer_profile(text,text),public.cms_save_customer_favourite(text,boolean),
  public.cms_customer_portal(),public.cms_affiliate_report(date,date,uuid),public.cms_lead_referral(uuid) from public,anon;
grant execute on function public.cms_finish_affiliate_sale(uuid,text,text,text),public.cms_review_commission(uuid,text),
  public.cms_reverse_affiliate_sale(uuid,uuid,integer,numeric,numeric,text),public.cms_schedule_affiliate_payout(uuid,uuid[],text),
  public.cms_confirm_affiliate_payout(uuid,text),public.cms_cancel_affiliate_payout(uuid),public.cms_save_customer_profile(text,text),public.cms_save_customer_favourite(text,boolean),
  public.cms_customer_portal(),public.cms_affiliate_report(date,date,uuid),public.cms_lead_referral(uuid) to authenticated;

commit;
