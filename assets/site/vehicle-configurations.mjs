import { cargoColours, cargoPhoto, isRefrigeratedCargo } from './cargo-colours.mjs';
import { hasLuzionColours, luzionColours, luzionPhoto } from './luzion-colours.mjs';
import {productIdentity} from './product-identity.mjs';
export const directory = '/assets/configurador-xiangyuan/';
const studio = directory + 'catalogo-z/';
const front = 'Frente a três quartos';
const opposite = 'Lado oposto';
const rear = 'Traseira';
export const models = {
  'xiangyuan-sx-sq4': { file: 'sx-sq4', cover: '3', extra: [['sx-sq4-oposto', opposite], ['sx-sq4-rear', 'Traseira a três quartos']] },
  'luzion-tres-rodas': { file: 'sq3', cover: '3', extra: [['sq3-oposto', opposite, 'png'], ['sq3-traseira', rear, 'png']] },
  'xiangyuan-triciclo-lazer': { file: 'leisure', cover: '16', extra: [['leisure-oposto', opposite]] },
  'xiangyuan-sq3-pickup': { file: 'sq3-pickup', cover: '2', extra: [['sq3-pickup-traseira', rear]] },
  'xiangyuan-sq4-pickup': { file: 'sq4-pickup', cover: '2', extra: [['sq4-pickup-traseira', rear]] },
  'xiangyuan-sq4-cargo-box': { file: 'sq4-caixa', cover: '2', extra: [['sq4-caixa-traseira', rear]] }
};

// Each chip samples the body paint in the corresponding Luzion studio preview.
export const paintColours = [
  ['Azul violeta', '#555f95'], ['Branco', '#d6d6d6'], ['Azul-claro / branco', '#7592ad'],
  ['Preto', '#2e2e2e'], ['Cinzento escuro', '#646c72'], ['Verde acinzentado', '#79847e'],
  ['Vermelho escuro', '#841427'], ['Prateado', '#a0a7b1'], ['Branco champanhe', '#d7ccc3'],
  ['Amarelo', '#f7c415'], ['Roxo', '#663c80'], ['Laranja', '#e46617'],
  ['Azul metalizado', '#366c98'], ['Azul turquesa', '#0288a7'], ['Azul vivo', '#0142c4'],
  ['Azul-claro', '#a1b3c1'], ['Verde-claro', '#a2ae87'], ['Rosa-claro', '#edbec2'],
  ['Cinzento lavanda', '#9a92a5'], ['Verde lima', '#97c040'], ['Castanho', '#926353'],
  ['Branco creme', '#dbd2c5'], ['Vermelho metalizado', '#ae2c2e'], ['Branco / cinzento-claro', '#c1c1c1'],
  ['Vermelho vivo', '#e3313c'], ['Azul-claro', '#899faf'], ['Bege champanhe', '#bea998'],
  ['Cinzento', '#828689'], ['Cinzento antracite', '#545454'], ['Verde acinzentado', '#616f6f']
].map(([label, hex], index) => ({ id: String(index + 1), label, hex }));

const finish = (id, label, image, hex) => ({ id, label, src: directory + image + '.jpg', hex });
export const cabins = [finish('preto','Preto','interior-preto','#292929'),finish('bege','Bege','interior-bege','#c4a982'),finish('branco','Branco','interior-branco','#e6decf')];
export const wheels = [finish('pretas','Pretas','catalogo-z/jantes-pretas','#27282a'),finish('prateadas','Prateadas','catalogo-z/jantes-prateadas','#b5b9bd')];
export const roofFinishes = [
  { id: 'mesma-cor', label: 'Carro todo da mesma cor', album: 'tejadilho-capo' },
  { id: 'branco', label: 'Tejadilho branco', album: 'tejadilho-branco' },
  { id: 'preto', label: 'Tejadilho preto', album: 'tejadilho-preto' }
];

const modelFor = slug => Object.hasOwn(models, productIdentity(slug)) ? models[productIdentity(slug)] : null;
export const defaultPaintFor = slug => modelFor(slug)?.cover || '';

export function paintPhotoFor(slug, reference, secondView = false, finish = roofFinishes[0].id) {
  const model = modelFor(slug);
  if (finish==='luzion') return secondView ? null : isRefrigeratedCargo(slug) ? cargoPhoto(reference) : luzionPhoto(slug,reference);
  const roof = roofFinishes.find(item => item.id === finish);
  if (!model || !roof || !paintColours.some(paint => paint.id === reference)) return null;
  // Optional per-model root, e.g. /assets/cores/sq3/ with the same roof albums.
  return (model.paintDirectory ?? directory) + roof.album + '/' + model.file + '-cor-' + reference + (secondView ? '-vista-2' : '') + '.jpg';
}

export const paletteFor = (slug,finish) => isRefrigeratedCargo(slug) && finish==='luzion' ? cargoColours : hasLuzionColours(slug) && finish==='luzion' ? luzionColours : paintColours;
export const finishesFor = slug => isRefrigeratedCargo(slug) ? [{id:'luzion',label:'Cores Luzion'},...roofFinishes] : hasLuzionColours(slug)
  ? [{id:'luzion',label:'Cores Luzion'},...roofFinishes] : roofFinishes;

export function anglesFor(slug) {
  const model = modelFor(slug);
  if (!model) return null;
  return [{src: luzionPhoto(slug,model.cover) ?? paintPhotoFor(slug,model.cover), label:front},
    ...model.extra.map(([file,label,format='jpg']) => ({src:studio + file + '.' + format,label}))];
}

export function vehiclePhotos(slug, name) {
  return anglesFor(slug)?.map(({ src, label }) => ({ src, alt: `${name} · ${label}`, angle: label }));
}

export function selectionSummary(slug, params) {
  if (!anglesFor(slug)) return '';
  const paint = paletteFor(slug,params.get('acabamento')).find(item => item.id === params.get('cor'));
  const cabin = cabins.find(item => item.id === params.get('interior'));
  const wheel = wheels.find(item => item.id === params.get('jantes'));
  const roof = finishesFor(slug).find(item => item.id === params.get('acabamento'));
  return [paint && `Cor exterior ${paint.id} (${paint.label})`, cabin && `Interior ${cabin.label.toLowerCase()}`,
    wheel && `Jantes ${wheel.label.toLowerCase()}`, roof?.label].filter(Boolean).join(' · ');
}
