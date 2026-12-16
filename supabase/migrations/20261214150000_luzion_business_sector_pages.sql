-- Reuse the existing CMS page permissions, drafts and audit trail for B2B sectors.
-- Existing published content is never replaced.
insert into public.cms_pages(id,title,published) values
  ('sector:jardinagem-e-agricultura','Jardinagem e agricultura','{"published":true,"order":0}'),
  ('sector:autarquias','Autarquias','{"published":true,"order":1}'),
  ('sector:construcao','Construção','{"published":true,"order":2}'),
  ('sector:aluguer-de-equipamentos','Empresas de Aluguer de Equipamentos','{"published":true,"order":3,"calculator":true}'),
  ('sector:instituicoes','Instituições','{"published":true,"order":4}'),
  ('sector:transporte-interno','Transporte interno','{"published":true,"order":5}'),
  ('sector:seguranca-e-vigilancia','Segurança e vigilância','{"published":false,"order":6}'),
  ('sector:distribuicao-e-entregas','Distribuição e entregas','{"published":false,"order":7}'),
  ('sector:hotelaria-e-resorts','Hotelaria e resorts','{"published":false,"order":8}'),
  ('sector:campos-de-golfe','Campos de golfe','{"published":false,"order":9}'),
  ('sector:padarias-e-pastelarias','Padarias e pastelarias','{"published":false,"order":10}'),
  ('sector:farmacias','Farmácias','{"published":false,"order":11}'),
  ('sector:parques-de-campismo','Parques de campismo','{"published":false,"order":12}'),
  ('sector:industria-e-logistica','Indústria e logística','{"published":false,"order":13}'),
  ('sector:condominios','Condomínios','{"published":false,"order":14}'),
  ('sector:lares-e-centros-de-dia','Lares e centros de dia','{"published":false,"order":15}')
on conflict (id) do nothing;
