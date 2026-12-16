-- Update only the original public copy. Keep later edits made in the CMS.
update public.cms_categories
set data = jsonb_set(data, '{description}', to_jsonb('Veículos de carga compactos da gama Luzion. Equipamento, disponibilidade e preço sob consulta.'::text))
where slug = 'veiculos-comerciais'
  and data->>'description' = 'Veículos de carga compactos da gama Xiangyuan. Equipamento, disponibilidade e preço sob consulta.';

with copy(slug, old_short, new_short, old_seo, new_seo) as (
  values
    ('xiangyuan-sx-sq4',
     'Mini carro de quatro rodas SX-SQ4 da gama Xiangyuan. Versão e preço Luzion sob consulta.',
     'Mini carro de quatro rodas SX-SQ4 da gama Luzion. Versão e preço sob consulta.',
     'Veja o mini carro SX-SQ4 da Xiangyuan, com imagens e opções técnicas do fabricante. Preço e configuração Luzion sob consulta.',
     'Veja o mini carro SX-SQ4 da gama Luzion, com opções técnicas e preço sob consulta.'),
    ('xiangyuan-sq3-pickup',
     'Pickup elétrico compacto de três rodas da gama Xiangyuan. Preço e configuração sob consulta.',
     'Pickup elétrico compacto de três rodas da gama Luzion. Preço e configuração sob consulta.',
     'Conheça o veículo de carga de três rodas AERA-SQ3 Pickup da Xiangyuan. Fotografias, opções técnicas e proposta Luzion sob consulta.',
     'Conheça o veículo de carga AERA-SQ3 Pickup da gama Luzion. Fotografias, opções técnicas e proposta sob consulta.'),
    ('xiangyuan-sq4-pickup',
     'Pickup elétrico compacto de quatro rodas da gama Xiangyuan. Preço e configuração sob consulta.',
     'Pickup elétrico compacto de quatro rodas da gama Luzion. Preço e configuração sob consulta.',
     'Conheça o veículo de carga de quatro rodas AERA-SQ4 Pickup da Xiangyuan. Fotografias, opções técnicas e proposta Luzion sob consulta.',
     'Conheça o veículo de carga AERA-SQ4 Pickup da gama Luzion. Fotografias, opções técnicas e proposta sob consulta.')
)
update public.cms_products as product
set data = jsonb_set(
  jsonb_set(product.data, '{shortDescription}', to_jsonb(case when product.data->>'shortDescription' = copy.old_short then copy.new_short else product.data->>'shortDescription' end), true),
  '{seoDescription}', to_jsonb(case when product.data->>'seoDescription' = copy.old_seo then copy.new_seo else product.data->>'seoDescription' end), true)
from copy
where product.slug = copy.slug
  and (product.data->>'shortDescription' = copy.old_short or product.data->>'seoDescription' = copy.old_seo);

update public.cms_products
set data = jsonb_set(data, '{shortDescription}', to_jsonb('Veículo elétrico compacto de quatro rodas com caixa fechada da gama Luzion. Configuração e preço sob consulta.'::text))
where slug = 'xiangyuan-sq4-cargo-box'
  and data->>'shortDescription' = 'Veículo elétrico compacto de quatro rodas com caixa fechada. Configuração e preço sob consulta.';

update public.cms_products
set data = jsonb_set(data, '{shortDescription}', to_jsonb('Triciclo elétrico de lazer com três rodas da gama Luzion. Preço e configuração sob consulta.'::text))
where slug = 'xiangyuan-triciclo-lazer'
  and data->>'shortDescription' = 'Triciclo elétrico de lazer com três rodas. Preço e configuração Luzion sob consulta.';

update public.cms_products
set data = jsonb_set(data, '{shortDescription}', to_jsonb('Microcarro de três rodas AERA-SQ3 da gama Luzion. Confirme a versão disponível e a respetiva configuração.'::text))
where slug = 'luzion-tres-rodas'
  and data->>'shortDescription' in (
    'Microcarro de três rodas AERA-SQ3. Consulte as configurações indicadas pelo fabricante e confirme a versão disponível.',
    'Microcarro de três rodas . Consulte as configurações indicadas pelo fabricante e confirme a versão disponível.'
  );

update public.cms_products
set data = jsonb_set(data, '{brand}', to_jsonb('Luzion'::text), true)
where slug in ('xiangyuan-sx-sq4','xiangyuan-sq3-pickup','xiangyuan-sq4-pickup','xiangyuan-sq4-cargo-box','xiangyuan-triciclo-lazer')
  and coalesce(data->>'brand', '') = '';
