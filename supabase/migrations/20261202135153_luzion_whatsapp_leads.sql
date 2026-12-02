create table public.luzion_whatsapp_leads (
  phone_number text primary key,
  customer_name text,
  status text not null default 'new'
    check (status in ('new', 'information', 'considering', 'human')),
  model_interest text,
  purchase_timing text,
  wants_quote boolean not null default false,
  wants_test_drive boolean not null default false,
  ready_to_buy boolean not null default false,
  summary text not null default '',
  handoff_at timestamptz,
  last_customer_message_at timestamptz,
  updated_at timestamptz not null default now()
);

create table public.luzion_whatsapp_messages (
  message_id text primary key,
  phone_number text not null references public.luzion_whatsapp_leads(phone_number)
    on delete cascade,
  direction text not null check (direction in ('inbound', 'outbound')),
  body text not null,
  received_at timestamptz not null default now(),
  processing_started_at timestamptz,
  replied_at timestamptz,
  created_at timestamptz not null default now()
);

create index luzion_whatsapp_messages_phone_time_idx
  on public.luzion_whatsapp_messages (phone_number, received_at desc);

create table public.luzion_whatsapp_settings (
  id integer primary key check (id = 1),
  approved_facts text not null,
  updated_at timestamptz not null default now()
);

insert into public.luzion_whatsapp_settings (id, approved_facts) values (
  1,
  'Luzion vende microveículos elétricos em Braga. O preço anunciado no website começa em 7.995€; não afirmar que esse é o preço de todos os modelos. O website anuncia autonomia até 100 km, velocidade máxima de 45 km/h e carregamento numa tomada de 220 V em cerca de 6 horas. Há um novo modelo de três rodas; o website não publica o seu preço nem especificações próprias. Test drives podem ser pedidos. Loja: Rua Faria Costa, n.2 RCDT, 4700-112 Ferreiros - Braga. Horário: segunda a sexta, 10h-19h. Para preço final, disponibilidade, financiamento, entrega, garantias e homologação, encaminhar à equipa.'
);

alter table public.luzion_whatsapp_leads enable row level security;
alter table public.luzion_whatsapp_messages enable row level security;
alter table public.luzion_whatsapp_settings enable row level security;

revoke all on public.luzion_whatsapp_leads from anon, authenticated;
revoke all on public.luzion_whatsapp_messages from anon, authenticated;
revoke all on public.luzion_whatsapp_settings from anon, authenticated;
grant all on public.luzion_whatsapp_leads to service_role;
grant all on public.luzion_whatsapp_messages to service_role;
grant all on public.luzion_whatsapp_settings to service_role;
