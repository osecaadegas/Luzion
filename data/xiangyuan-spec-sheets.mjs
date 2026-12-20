import {productIdentity} from '../assets/site/product-identity.mjs';
const compact = {
  dimensions: '2 260 × 1 000 × 1 510 mm ou 2 310 × 1 100 × 1 540 mm',
  wheelbase: '1 620 mm',
  range: 'Até 80 ou 110 km',
  curbWeight: '270 kg',
  motorPower: '1 500 W (2 000 W na versão EEC)',
  batteryCapacity: '60 V, 58 ou 80 Ah, de chumbo-ácido ou lítio',
  frontTyre: '120/70-12',
  rearTyre: '125/65-12'
};

const pickup = {
  dimensions: '3 000 × 1 100 × 1 540 mm',
  wheelbase: '1 540 mm',
  range: '100 a 180 km',
  curbWeight: '320 kg',
  motorPower: '3, 5 ou 7 kW',
  batteryCapacity: '60 V, 100 ou 200 Ah, de lítio (LiFePO₄)',
  frontTyre: '125/70-12',
  rearTyre: '135/70-12'
};

// Match the six documented product pages. The CMS model field can be abbreviated or shared.
const productSheets = new Map([
  ['xiangyuan-sx-sq4', ['Luzion SQ4', { ...compact, dimensions: '2 300 × 1 000 × 1 495 mm ou 2 310 × 1 100 × 1 540 mm', wheelbase: '1 540 mm', range: 'Até 80 ou 130 km', curbWeight: '282 kg', frontTyre: '125/65-12' }]],
  ['luzion-tres-rodas', ['Luzion SQ3', compact]],
  ['xiangyuan-triciclo-lazer', ['AERA-Tricycle-Leisure', compact]],
  ['xiangyuan-sq3-pickup', ['Luzion SQ3 Pickup', pickup]],
  ['xiangyuan-sq4-pickup', ['Luzion SQ4 Pickup', pickup]],
  ['xiangyuan-sq4-cargo-box', ['Luzion SQ4 Cargo Box', { ...pickup, curbWeight: '360 kg', cargoBoxDimensions: '1 140 × 1 100 × 920 mm' }]]
]);

// Configuração de 1.100 mm registada nas linhas SQ3 e SQ4 da encomenda LUZ-PO-2026-0001.
const orderedVehicleSlugs = new Set(['luzion-tres-rodas', 'xiangyuan-sx-sq4']);
const orderedPowertrain = {
  motorPower: '3 000 W',
  batteryCapacity: 'Chumbo-ácido, 60 V / 100 Ah'
};

export function passengerOffer(product) {
  if (product.categoryId !== 'urban' || !orderedVehicleSlugs.has(productIdentity(product))) return product;
  const basePrice = { amount:7995, mode:'from', vatIncluded:true, currency:'EUR' };
  const price = product.price == null ? basePrice
    : Number(product.price.amount) === basePrice.amount && product.price.vatIncluded == null
      ? { ...product.price, vatIncluded:true } : product.price;
  return { ...product, price,
    seoDescription: product.seoDescription?.replace('Preço e configuração Luzion sob consulta.', 'Carta AM a partir dos 16 anos. Consulte o financiamento.'),
    shortDescription: product.shortDescription?.replace('Versão e preço sob consulta.', 'Carta AM a partir dos 16 anos.'),
    commercialNote: product.commercialNote?.replace('Preço, disponibilidade e versão proposta pela Luzion sob consulta.', 'Confirma a disponibilidade da versão pretendida.') };
}

export function withLuzionVehicleSpecs(product) {
  if (product.categoryId !== 'urban' || !productSheets.has(productIdentity(product))) return product;
  const { motorPower, batteryCapacity, ...specs } = product.specs || {};
  const performance = { range: 'Até 100 km', maxSpeed: '45 km/h',
    ...(orderedVehicleSlugs.has(productIdentity(product)) ? orderedPowertrain : {}) };
  const cardSpecs = product.cardSpecs && Object.fromEntries(
    Object.entries(product.cardSpecs)
      .filter(([key]) => key !== 'motorPower' && key !== 'batteryCapacity')
      .map(([key, value]) => [key, performance[key] ?? value])
  );
  return { ...product, specs: { ...specs, ...performance }, ...(cardSpecs && { cardSpecs }) };
}

export const xiangyuanEquipment = 'Ecrã tátil de 7 polegadas com legendas em inglês, botão de ligar e desligar, câmara de marcha-atrás, vidros elétricos nas portas, rádio, iluminação LED, consola central, cintos de segurança, claraboia e bancos em pele.';

export function xiangyuanSpecSheet(product) {
  const sheet = productSheets.get(productIdentity(product));
  if (!sheet || product.categoryId !== 'urban') return null;
  const [reference, model] = sheet;
  const { range, maxSpeed, motorPower, batteryCapacity } = withLuzionVehicleSpecs(product).specs;

  return {
    reference,
    groups: [
      ['Dimensões e desempenho', [
        ['dimensions', 'Dimensões (C × L × A)', model.dimensions],
        ...(model.cargoBoxDimensions ? [['cargoBoxDimensions', 'Dimensões da caixa de carga', model.cargoBoxDimensions]] : []),
        ['wheelbase', 'Distância entre eixos', model.wheelbase],
        ['maxSpeed', 'Velocidade máxima', maxSpeed],
        ['range', 'Autonomia', range],
        ['seating', 'Lotação', '2 lugares'],
        ['curbWeight', 'Peso em vazio', model.curbWeight],
        ...(motorPower ? [['motorPower', 'Potência do motor', motorPower]] : []),
        ...(batteryCapacity ? [['batteryCapacity', 'Bateria', batteryCapacity]] : [])
      ]],
      ['Travagem', [
        ['brakes', 'Sistema de travagem', 'Hidráulico'],
        ['frontBrake', 'Travões dianteiros', 'Disco'],
        ['rearBrake', 'Travões traseiros', 'Disco']
      ]],
      ['Rodas e pneus', [
        ['frontTyre', 'Pneus dianteiros', model.frontTyre],
        ['rearTyre', 'Pneus traseiros', model.rearTyre],
        ['wheelSize', 'Jantes', 'Liga de alumínio']
      ]],
      ['Cores', [
        ['colours', 'Cores opcionais', 'Rosa Morandi cristal + branco, orquídea glaciar + branco, orquídea névoa cristalina + branco, ou cor personalizada']
      ]]
    ]
  };
}
