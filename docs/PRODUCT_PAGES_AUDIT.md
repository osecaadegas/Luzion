# Auditoria das fichas de produto

## Âmbito

As 10 fichas ativas: corta-relvas AMD, MS-03, Raider S4, Vespy,
SQ3, SQ4, SQ3 Pickup, SQ4 Pickup, SQ4 Cargo Box e triciclo Leisure.

- Painel compacto de descrição, características, aplicações e especificações por modelo.
- Configurador e resumo em duas colunas a partir de 1024 px; uma coluna abaixo desse limite.
- Os seis modelos com configurador mantêm cores, acabamentos, interior e jantes.
- Os quatro equipamentos sem configurador apresentam a ficha técnica ao lado do resumo.
- Seleção sincronizada com o resumo e com os links de pedido de informações.
- Fotografias principais recortadas e apresentadas com `object-fit: contain`.
- Fotografias secundárias, documentos, versões e especificações complementares conservados.
- As amostras e variantes continuam ilustrativas; esta alteração não cria novos recortes para todas as cores.
- Botão de chat compacto em mobile, mantendo o nome acessível e o comportamento existente.

## Verificação local

Chrome headless: 50 combinações de página e largura, a 360, 768, 1024, 1280 e 1440 px.
Verificados overflow horizontal, carregamento/enquadramento da imagem principal,
alinhamento dos painéis, âncoras únicas, preço e ação WhatsApp.
Nos seis configuradores foram também exercitadas cor, interior, jantes e reposição das vistas.
Capturas do SQ4 e corta-relvas foram revistas em desktop e mobile.

`npm run check`, `npm run check:cms` e `npm run build` passaram.
`npm test`: 110 testes passaram e 3 falharam em expectativas antigas da homepage
(cartões de categorias, indicadores do hero e posição do link Test Drive).
Os testes específicos de todas as fichas passaram. A validação foi local, não em produção.

## Repetir

```powershell
npm run build
npm run check
npm run check:cms
npm test
```

Com Playwright disponível, executar `node scripts/audit-product-pages.mjs`.
Se estiver instalado fora do projeto, definir `LUZION_PLAYWRIGHT_PATH` com o caminho
para o respetivo `index.mjs`. O runner utiliza o Chrome já instalado e não exige
uma dependência de runtime nova. `LUZION_AUDIT_SCREENSHOT_DIR` permite guardar capturas.
