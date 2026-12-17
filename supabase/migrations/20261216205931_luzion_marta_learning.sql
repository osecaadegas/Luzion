begin;

-- A conversation is identified by its enquiry and channel. No session secret
-- or customer phone number is needed as a learning identifier.
create table if not exists public.marta_learning_logs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  contact_id uuid not null references public.cms_enquiries(id) on delete cascade,
  channel text not null check (channel in ('web','whatsapp')),
  event_type text not null check (event_type in ('takeover','reply','flag','detected')),
  operator_reply_id uuid unique references public.cms_operator_replies(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  failure_type text not null default 'atencao_humana' check (failure_type in
    ('nao_respondeu_pergunta','repetiu_encaminhamento','ignorou_contexto_cliente',
     'matou_conversa_no_fecho','pediu_ajuda_externa_confusa','atencao_humana','outro')),
  client_last_message text,
  topic text not null default 'outro' check (topic in
    ('entrega_carta_am','oferta_campanha','preco','financiamento','escolha_modelo','outro')),
  marta_previous_reply text,
  human_reply_sent text,
  notes text check (length(notes) <= 500),
  marked_by uuid references auth.users(id) on delete set null,
  marked_at timestamptz,
  review_status text not null default 'pending' check (review_status in ('pending','active','inactive')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  is_approved_example boolean not null default false,
  sanitized_pattern jsonb,
  check (not is_approved_example or (review_status='active' and human_reply_sent is not null))
);
create index if not exists marta_logs_contact on public.marta_learning_logs(contact_id, created_at desc);
create index if not exists marta_logs_review on public.marta_learning_logs(review_status, marked_at desc nulls last, created_at desc);
create index if not exists marta_logs_user on public.marta_learning_logs(user_id);
create index if not exists marta_logs_marker on public.marta_learning_logs(marked_by);
create index if not exists marta_logs_reviewer on public.marta_learning_logs(reviewed_by);

-- Snippets are symbolic keys. Only the closed, versioned vocabulary in the
-- application can expand them. Messages and notes cannot become instructions.
create table if not exists public.marta_learned_patterns (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  log_id uuid not null unique references public.marta_learning_logs(id) on delete cascade,
  topic text not null check (topic in
    ('entrega_carta_am','oferta_campanha','preco','financiamento','escolha_modelo','outro')),
  pattern_type text not null check (pattern_type in ('do_example','dont_example','behavioral_rule')),
  summary text not null,
  example_prompt_snippet text not null check (example_prompt_snippet in
    ('direct','empathy','context','close','avoid_loop','avoid_handoff','avoid_external')),
  weight smallint not null default 1 check (weight between 1 and 3),
  active boolean not null default false
);
create index if not exists marta_patterns_active on public.marta_learned_patterns(topic,example_prompt_snippet) where active;

alter table public.marta_learning_logs enable row level security;
alter table public.marta_learned_patterns enable row level security;
revoke all on public.marta_learning_logs,public.marta_learned_patterns from public,anon,authenticated,service_role;
grant select on public.marta_learning_logs,public.marta_learned_patterns to authenticated;
grant select(topic,example_prompt_snippet,weight,active) on public.marta_learned_patterns to service_role;

-- The existing has_role('admin') also includes managers. Publishing rules is
-- deliberately restricted to the two actual administration roles.
create or replace function luzion_private.marta_reviewer() returns boolean
language sql stable security invoker set search_path='' as $$
  select exists(select 1 from public.cms_users where user_id=auth.uid() and enabled and role in ('super','admin'))
$$;
revoke all on function luzion_private.marta_reviewer() from public,anon;
grant execute on function luzion_private.marta_reviewer() to authenticated;
do $$
begin
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='marta_learning_logs' and policyname='marta_logs_read') then
    create policy marta_logs_read on public.marta_learning_logs for select to authenticated using (
      (select luzion_private.marta_reviewer()) or
      ((select luzion_private.has_role('manager','commercial')) and
       exists(select 1 from public.cms_enquiries e where e.id=contact_id))
    );
  end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='marta_learned_patterns' and policyname='marta_patterns_read') then
    create policy marta_patterns_read on public.marta_learned_patterns for select to authenticated using ((select luzion_private.marta_reviewer()));
  end if;
end $$;

-- Called only by trusted triggers or after checking CRM access. Do not retain
-- media URLs, access tokens, chat keys or more than one text pair per event.
-- Suggest a review subject from the customer's own words, with the same
-- priorities as learningTopic(). Staff can correct it before approval.
create or replace function luzion_private.marta_topic(p_message text) returns text
language sql immutable security invoker set search_path='' as $$
  select case
    when txt ~ '\y(financiamento|financiar|credito|prestacao|prestacoes)\y' then 'financiamento'
    when txt ~ '\y(campanha|natal|oferta|ofertas|promocao)\y' then 'oferta_campanha'
    when txt ~ '\y(carta|licenca|entrega|transporte|am)\y' then 'entrega_carta_am'
    when txt ~ '\y(preco|precos|custa|custam|valor|orcamento|iva)\y' then 'preco'
    when txt ~ '\y(sq ?[34]|modelos?|carros?|microcarros?|rodas|cores|cor)\y' then 'escolha_modelo'
    else 'outro' end
  from (select translate(lower(left(p_message,2000)),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc') as txt) input
$$;
revoke all on function luzion_private.marta_topic(text) from public,anon,authenticated,service_role;

create or replace function luzion_private.marta_snapshot(
  p_contact uuid,p_channel text,p_phone text,p_history jsonb,p_event text,p_user uuid,
  p_reply uuid default null,p_body text default null
) returns uuid language plpgsql security invoker set search_path='' as $$
declare
  question text; answers text[]; reason text:='atencao_humana'; result uuid;
begin
  if p_contact is null then return null; end if;
  if p_channel='web' then
    select item->>'text' into question from jsonb_array_elements(p_history) with ordinality as x(item,pos)
      where item->>'role'='user' order by pos desc limit 1;
    answers:=array(select item->>'text' from jsonb_array_elements(p_history) with ordinality as x(item,pos)
      where item->>'role'='model' order by pos desc limit 2);
  else
    select body into question from public.luzion_whatsapp_messages
      where phone_number=p_phone and direction='inbound' order by received_at desc,created_at desc,message_id desc limit 1;
    answers:=array(select body from public.luzion_whatsapp_messages
      where phone_number=p_phone and direction='outbound' order by received_at desc,created_at desc,message_id desc limit 2);
  end if;
  if p_event='detected' then
    if lower(btrim(answers[1]))=lower(btrim(answers[2])) and length(answers[1])>=45 then
      reason:=case when answers[1] ~* '(encaminh|equipa|colega)' then 'repetiu_encaminhamento' else 'ignorou_contexto_cliente' end;
    elsif answers[1] ~* '(copi|col[ae]).{0,80}(chatgpt|gemini|outra ia)' then
      reason:='pediu_ajuda_externa_confusa';
    else return null;
    end if;
  end if;
  insert into public.marta_learning_logs(contact_id,channel,event_type,operator_reply_id,user_id,
    client_last_message,marta_previous_reply,human_reply_sent,failure_type,topic,marked_at)
  values(p_contact,p_channel,p_event,p_reply,p_user,left(question,2000),left(answers[1],2000),
    nullif(left(btrim(p_body),2000),'[Anexo]'),reason,luzion_private.marta_topic(question),case when p_event='detected' then now() end)
  on conflict(operator_reply_id) do nothing returning id into result;
  return result;
end $$;
revoke all on function luzion_private.marta_snapshot(uuid,text,text,jsonb,text,uuid,uuid,text) from public,anon,authenticated,service_role;

-- Keep the optional learning pipeline out of the delivery critical path:
-- a failure here must never roll back a claim or a provider-confirmed response.
create or replace function luzion_private.marta_intervention() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  lead uuid; actor uuid; phone text; turns jsonb; channel text:='whatsapp'; event text:='takeover';
begin
  if tg_table_name='cms_operator_replies' then
    perform luzion_private.marta_snapshot(new.enquiry_id,'whatsapp',new.phone,null,'reply',new.operator_id,new.id,new.body);
    return new;
  elsif tg_table_name='luzion_whatsapp_messages' then
    select crm_enquiry_id into lead from public.luzion_whatsapp_leads where phone_number=new.phone_number;
    phone:=new.phone_number; event:='detected';
  else
    lead:=new.crm_enquiry_id;
    if tg_table_name='luzion_web_chat_sessions' then
      channel:='web'; turns:=new.history;
      if new.operator_taken_over_at is null then event:='detected'; end if;
    else phone:=new.phone_number;
    end if;
    if event='takeover' then
      select coalesce(auth.uid(),a.crm_user_id) into actor from public.cms_enquiries e
        left join public.luzion_sales_agents a on a.id=e.assigned_agent_id where e.id=lead;
    end if;
  end if;
  perform luzion_private.marta_snapshot(lead,channel,phone,turns,event,actor);
  return new;
exception when others then
  raise warning 'Marta learning capture skipped (%, %)',tg_table_name,sqlstate;
  return new;
end $$;
revoke all on function luzion_private.marta_intervention() from public,anon,authenticated,service_role;

create or replace trigger marta_learn_reply after update of sent_at on public.cms_operator_replies
  for each row when (old.sent_at is null and new.sent_at is not null) execute function luzion_private.marta_intervention();
create or replace trigger marta_learn_takeover after update of operator_taken_over_at on public.luzion_whatsapp_leads
  for each row when (old.operator_taken_over_at is null and new.operator_taken_over_at is not null)
  execute function luzion_private.marta_intervention();
create or replace trigger marta_detect_whatsapp after insert on public.luzion_whatsapp_messages
  for each row when (new.direction='outbound' and length(new.body)>=15) execute function luzion_private.marta_intervention();
create or replace trigger marta_learn_web after update of operator_taken_over_at,history,crm_enquiry_id on public.luzion_web_chat_sessions
  for each row when (new.crm_enquiry_id is not null and
    ((old.operator_taken_over_at is null and new.operator_taken_over_at is not null) or
     (new.operator_taken_over_at is null and (old.history is distinct from new.history or old.crm_enquiry_id is null))))
  execute function luzion_private.marta_intervention();

-- A salesperson can flag an intervention on a conversation they can open.
-- The database, never the browser, supplies all three messages.
create or replace function luzion_private.marta_flag(
  p_contact uuid,p_log uuid,p_failure text,p_topic text,p_notes text
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  conversation jsonb; turns jsonb; log_id uuid:=p_log;
begin
  conversation:=public.cms_whatsapp_conversation_status(p_contact);
  if auth.uid() is null or conversation is null then raise exception 'Conversa indisponível.' using errcode='42501'; end if;
  if p_log is null then
    if conversation->>'channel'='web' then
      select history into turns from public.luzion_web_chat_sessions where crm_enquiry_id=p_contact
        and expires_at>now() order by expires_at desc limit 1;
    end if;
    log_id:=luzion_private.marta_snapshot(p_contact,conversation->>'channel',conversation->>'phone',turns,'flag',auth.uid());
  end if;
  update public.marta_learning_logs set failure_type=p_failure,topic=p_topic,notes=nullif(btrim(p_notes),''),
    marked_by=auth.uid(),marked_at=now()
    where id=log_id and contact_id=p_contact and review_status='pending'
      and (marked_by is null or marked_by=auth.uid() or luzion_private.marta_reviewer());
  if not found then raise exception 'Este registo já foi analisado ou não está disponível.'; end if;
  return log_id;
end $$;
create or replace function public.cms_flag_marta_case(p_contact uuid,p_log uuid,p_failure text,p_topic text,p_notes text)
returns uuid language sql security invoker set search_path='' as $$
  select luzion_private.marta_flag(p_contact,p_log,p_failure,p_topic,p_notes)
$$;

-- Validation and publication are a single, locked decision. An inactive
-- decision immediately removes the pattern from the next model request.
create or replace function luzion_private.marta_review(
  p_log uuid,p_previous text,p_style text,p_topic text,p_weight integer
) returns void language plpgsql security definer set search_path='' as $$
declare
  entry public.marta_learning_logs; kind text; summary_text text;
begin
  if auth.uid() is null or not luzion_private.marta_reviewer() then raise exception 'Acesso recusado.' using errcode='42501'; end if;
  select * into entry from public.marta_learning_logs where id=p_log for update;
  if not found or entry.review_status is distinct from p_previous then raise exception 'Registo alterado. Atualize a lista.'; end if;
  if p_style is null then
    update public.marta_learned_patterns set active=false where log_id=p_log;
    update public.marta_learning_logs set review_status='inactive',is_approved_example=false,reviewed_by=auth.uid(),reviewed_at=now()
      where id=p_log;
    return;
  end if;
  select x.t,x.s into kind,summary_text from (values
    ('direct','do_example','Responder primeiro à dúvida'),
    ('empathy','do_example','Reconhecer a preocupação'),
    ('context','behavioral_rule','Usar o contexto já confirmado'),
    ('close','behavioral_rule','Fechar com um próximo passo'),
    ('avoid_loop','dont_example','Evitar perguntas repetidas'),
    ('avoid_handoff','dont_example','Evitar encaminhamentos repetidos'),
    ('avoid_external','dont_example','Ajudar sem recorrer a outras aplicações')
  ) as x(k,t,s) where x.k=p_style;
  if kind is null or p_weight is null or p_weight not between 1 and 3 or entry.review_status='active'
    or (kind='do_example' and nullif(entry.human_reply_sent,'') is null)
    or (kind='dont_example' and nullif(entry.marta_previous_reply,'') is null) then
    raise exception 'Padrão incompatível com a intervenção.';
  end if;
  update public.marta_learning_logs set review_status='active',topic=p_topic,reviewed_by=auth.uid(),reviewed_at=now(),
    is_approved_example=kind='do_example',sanitized_pattern=jsonb_build_object('type',kind,'style',p_style)
    where id=p_log;
  insert into public.marta_learned_patterns(log_id,topic,pattern_type,summary,example_prompt_snippet,weight,active)
    values(p_log,p_topic,kind,summary_text,p_style,p_weight,true)
    on conflict(log_id) do update set topic=excluded.topic,pattern_type=excluded.pattern_type,summary=excluded.summary,
      example_prompt_snippet=excluded.example_prompt_snippet,weight=excluded.weight,active=true;
end $$;
create or replace function public.cms_review_marta_case(p_log uuid,p_previous text,p_style text,p_topic text,p_weight integer)
returns void language sql security invoker set search_path='' as $$
  select luzion_private.marta_review(p_log,p_previous,p_style,p_topic,p_weight)
$$;
revoke all on function luzion_private.marta_flag(uuid,uuid,text,text,text),
  public.cms_flag_marta_case(uuid,uuid,text,text,text),luzion_private.marta_review(uuid,text,text,text,integer),
  public.cms_review_marta_case(uuid,text,text,text,integer) from public,anon,service_role;
grant execute on function luzion_private.marta_flag(uuid,uuid,text,text,text),
  public.cms_flag_marta_case(uuid,uuid,text,text,text),luzion_private.marta_review(uuid,text,text,text,integer),
  public.cms_review_marta_case(uuid,text,text,text,integer) to authenticated;

create or replace function public.luzion_marta_active_styles(p_topic text)
returns table(style text) language sql stable security invoker set search_path='' as $$
  select example_prompt_snippet from public.marta_learned_patterns where active and topic in (p_topic,'outro')
    group by example_prompt_snippet
    order by bool_or(topic=p_topic) desc,max(weight) desc,example_prompt_snippet limit 3
$$;
revoke all on function public.luzion_marta_active_styles(text) from public,anon,authenticated;
grant execute on function public.luzion_marta_active_styles(text) to service_role;

commit;
