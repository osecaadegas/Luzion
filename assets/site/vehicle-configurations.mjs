const directory = '/assets/configurador-xiangyuan/';
const studio = directory + 'catalogo-z/';
const front = 'Frente a três quartos';
const opposite = 'Lado oposto';
const rear = 'Traseira';
const models = {
  'xiangyuan-sx-sq4': { file: 'sx-sq4', cover: '3', extra: [['sx-sq4-oposto', opposite], ['sx-sq4-rear', 'Traseira a três quartos']] },
  'luzion-tres-rodas': { file: 'sq3', cover: '3', extra: [['sq3-oposto', opposite], ['sq3-traseira', rear]] },
  'xiangyuan-triciclo-lazer': { file: 'leisure', cover: '16', extra: [['leisure-oposto', opposite]] },
  'xiangyuan-sq3-pickup': { file: 'sq3-pickup', cover: '2', extra: [['sq3-pickup-traseira', rear]] },
  'xiangyuan-sq4-pickup': { file: 'sq4-pickup', cover: '2', extra: [['sq4-pickup-traseira', rear]] },
  'xiangyuan-sq4-cargo-box': { file: 'sq4-caixa', cover: '2', extra: [['sq4-caixa-traseira', rear]] }
};

// Indicative swatches transcribed from the numbered photographs in the supplier catalogue.
export const paintColours = [
  ['Azul violeta','566695'],['Branco','e6e5e3'],['Azul-claro e branco','81a4bb'],['Preto','27292b'],['Cinzento escuro','555b60'],
  ['Verde acinzentado','7a8a82'],['Vermelho escuro','8b2332'],['Prateado','afb8bf'],['Branco champanhe','d7ccb7'],['Amarelo','eac229'],
  ['Roxo','674096'],['Laranja','d36a22'],['Azul metalizado','315b87'],['Azul turquesa','2082a1'],['Azul vivo','2348bc'],
  ['Azul-claro','9db4be'],['Verde-claro','a8bb8d'],['Rosa-claro','e6ccd3'],['Cinzento lavanda','9a92a7'],['Verde lima','8db846'],
  ['Castanho','80513c'],['Branco creme','e0d9c8'],['Vermelho metalizado','ad2933'],['Branco e cinzento-claro','c5c7c7'],['Vermelho vivo','d32d32'],
  ['Azul-claro','839eb2'],['Bege champanhe','b8a797'],['Cinzento','858b90'],['Cinzento antracite','535458'],['Verde cinza','526365']
].map(([label, colour], index) => ({ id: String(index + 1), label, hex: '#' + colour }));

const finish = (id, label, image, hex) => ({ id, label, src: directory + image + '.jpg', hex });
export const cabins = [finish('preto','Preto','interior-preto','#292929'),finish('bege','Bege','interior-bege','#c4a982'),finish('branco','Branco','interior-branco','#e6decf')];
export const wheels = [finish('pretas','Pretas','catalogo-z/jantes-pretas','#27282a'),finish('prateadas','Prateadas','catalogo-z/jantes-prateadas','#b5b9bd')];

const modelFor = slug => Object.hasOwn(models, slug) ? models[slug] : null;

export function paintPhotoFor(slug, reference, secondView = false) {
  const model = modelFor(slug);
  if (!model || !paintColours.some(paint => paint.id === reference)) return null;
  return studio + model.file + '-cor-' + reference + (secondView ? '-vista-2' : '') + '.jpg';
}

export function anglesFor(slug) {
  const model = modelFor(slug);
  if (!model) return null;
  return [{src: paintPhotoFor(slug,model.cover), label:front},
    ...model.extra.map(([file,label]) => ({src:studio + file + '.jpg',label}))];
}

export function selectionSummary(slug, params) {
  if (!anglesFor(slug)) return '';
  const paint = paintColours.find(item => item.id === params.get('cor'));
  const cabin = cabins.find(item => item.id === params.get('interior'));
  const wheel = wheels.find(item => item.id === params.get('jantes'));
  return [paint && `Cor exterior ${paint.id} (${paint.label})`, cabin && `Interior ${cabin.label.toLowerCase()}`,
    wheel && `Jantes ${wheel.label.toLowerCase()}`].filter(Boolean).join(' · ');
}
