const directory = '/assets/configurador-xiangyuan/';
const studio = directory + 'catalogo-z/';
const supplierSamples = directory + 'amostras-fabricante/';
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

// The supplier catalogue uses numbered references and suggested colour names.
export const paintColours = [
  'Azul violeta', 'Branco', 'Azul-claro / branco', 'Preto', 'Cinzento escuro',
  'Verde acinzentado', 'Vermelho escuro', 'Prateado', 'Branco champanhe', 'Amarelo',
  'Roxo', 'Laranja', 'Azul metalizado', 'Azul turquesa', 'Azul vivo',
  'Azul-claro', 'Verde-claro', 'Rosa-claro', 'Cinzento lavanda', 'Verde lima',
  'Castanho', 'Branco creme', 'Vermelho metalizado', 'Branco / cinzento-claro', 'Vermelho vivo',
  'Azul-claro', 'Bege champanhe', 'Cinzento', 'Cinzento antracite', 'Verde acinzentado'
].map((label, index) => ({ id: String(index + 1), label }));

const finish = (id, label, image, hex) => ({ id, label, src: directory + image + '.jpg', hex });
export const cabins = [finish('preto','Preto','interior-preto','#292929'),finish('bege','Bege','interior-bege','#c4a982'),finish('branco','Branco','interior-branco','#e6decf')];
export const wheels = [finish('pretas','Pretas','catalogo-z/jantes-pretas','#27282a'),finish('prateadas','Prateadas','catalogo-z/jantes-prateadas','#b5b9bd')];
export const roofFinishes = [
  { id: 'mesma-cor', label: 'Carro todo da mesma cor', album: 'tejadilho-capo' },
  { id: 'branco', label: 'Tejadilho branco', album: 'tejadilho-branco' },
  { id: 'preto', label: 'Tejadilho preto', album: 'tejadilho-preto' }
];

const modelFor = slug => Object.hasOwn(models, slug) ? models[slug] : null;
export const defaultPaintFor = slug => modelFor(slug)?.cover || '';

export function supplierPaintPhoto(reference, thumbnail = false) {
  if (!paintColours.some(paint => paint.id === reference)) return null;
  return supplierSamples + (thumbnail ? 'thumb-' : 'cor-') + reference + '.jpg';
}

export function paintPhotoFor(slug, reference, secondView = false, finish = roofFinishes[0].id) {
  const model = modelFor(slug);
  const roof = roofFinishes.find(item => item.id === finish);
  if (!model || !roof || !paintColours.some(paint => paint.id === reference)) return null;
  return directory + roof.album + '/' + model.file + '-cor-' + reference + (secondView ? '-vista-2' : '') + '.jpg';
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
  const roof = roofFinishes.find(item => item.id === params.get('acabamento'));
  return [paint && `Cor exterior ${paint.id} (${paint.label})`, cabin && `Interior ${cabin.label.toLowerCase()}`,
    wheel && `Jantes ${wheel.label.toLowerCase()}`, roof?.label].filter(Boolean).join(' · ');
}
