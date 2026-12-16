const roadCode = [
  'https://diariodarepublica.pt/dr/legislacao-consolidada/lei/2013-116041830',
  'https://pgdlisboa.pt/leis/lei_mostra_articulado.php?nid=349&tabela=leis&so_miolo='
];

const officialDocuments = {
  motorway: {
    urls: roadCode,
    verify: text => /artigo 72.{0,1000}?nas autoestradas e respetivos acessos.{0,300}?proibido o transito.{0,500}?quadriciclos/.test(text)
  },
  motorwayMinimum: {
    urls: roadCode,
    verify: text => /nas autoestradas os condutores nao podem transitar a velocidade instantanea inferior a 50 km\s*\/\s*h/.test(text)
  },
  licence: {
    urls: [
      'https://diariodarepublica.pt/dr/legislacao-consolidada/decreto-lei/2012-114321099-221800885',
      'https://pgdlisboa.pt/leis/lei_mostra_articulado.php?ficha=1&nid=1757&tabela=leis'
    ],
    verify: text => /\bam\s*[-–]\s*veiculos a motor de duas ou tres rodas.{0,90}?quadriciclos ligeiros/.test(text)
  },
  duplicate: {
    urls: ['https://www.gov.pt/servicos/pedir-a-segunda-via-da-carta-de-conducao'],
    verify: text => /segunda via da carta de conducao/.test(text) && /\b(?:perda|extravio|perdeu)\b/.test(text)
  },
  publicRoad: {
    urls: roadCode,
    verify: text => /via de comunicacao terrestre do dominio privado aberta ao transito publico/.test(text)
  },
  vat: {
    urls: ['https://info.portaldasfinancas.gov.pt/pt/informacao_fiscal/codigos_tributarios/civa_rep/Pages/iva18.aspx'],
    verify: text => /para as restantes importacoes.{0,150}?taxa de 23\s*%/.test(text)
  }
};

function officialText(html) {
  return html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:nbsp|ordm|laquo|raquo);|&#(?:160|186|171|187);/gi, ' ')
    .replace(/&([a-z])(?:acute|grave|circ|tilde|cedil|uml);/gi, '$1')
    .normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ');
}

export function createOfficialLookup(fetchSource = fetch) {
  const cache = new Map();
  const pending = new Map();

  async function document(url) {
    const saved = cache.get(url);
    if (saved?.until > Date.now()) return saved.text;
    if (!pending.has(url)) {
      pending.set(url, (async () => {
        try {
          const response = await fetchSource(url, { redirect: 'error', signal: AbortSignal.timeout(2400) });
          if (!response.ok) return '';
          const bytes = await response.arrayBuffer();
          if (bytes.byteLength > 1_500_000) return '';
          const html = new TextDecoder(url.startsWith('https://pgdlisboa.pt/') ? 'windows-1252' : 'utf-8').decode(bytes);
          const text = officialText(html);
          cache.set(url, { text, until: Date.now() + 5 * 60_000 });
          return text;
        } catch { return ''; }
      })().finally(() => pending.delete(url)));
    }
    return pending.get(url);
  }

  return async key => {
    const source = officialDocuments[key];
    if (!source) return null;
    for (const url of source.urls) {
      if (source.verify(await document(url))) return url;
    }
    return null;
  };
}
