-- A autonomia anunciada das versões SQ3 e SQ4 da Luzion não excede 100 km.
-- Atualizar apenas os seis produtos conhecidos e apenas se ainda tiverem o texto antigo.
update public.cms_products
set data = jsonb_set(data, '{specs,range}', to_jsonb('Até 100 km, conforme a configuração Luzion'::text)),
    updated_at = now()
where slug in (
  'luzion-tres-rodas',
  'xiangyuan-sx-sq4',
  'xiangyuan-sq3-pickup',
  'xiangyuan-sq4-pickup',
  'xiangyuan-sq4-cargo-box',
  'xiangyuan-triciclo-lazer'
)
and data->'specs'->>'range' in (
  'Até 80 ou 110 km, conforme a configuração (fabricante)',
  '100 a 180 km, conforme a configuração (fabricante)'
);
