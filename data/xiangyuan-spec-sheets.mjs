const compact = {
  dimensions: '2 260 × 1 000 × 1 510 mm ou 2 310 × 1 100 × 1 540 mm',
  wheelbase: '1 620 mm',
  range: 'Até 100 km',
  curbWeight: '270 kg',
  motorPower: '1 500 W (2 000 W na versão EEC)',
  batteryCapacity: '60 V, 58 ou 80 Ah, de chumbo-ácido ou lítio',
  frontTyre: '120/70-12',
  rearTyre: '125/65-12'
};

const pickup = {
  dimensions: '3 000 × 1 100 × 1 540 mm',
  wheelbase: '1 540 mm',
  range: 'Até 100 km',
  curbWeight: '320 kg',
  motorPower: '3, 5 ou 7 kW',
  batteryCapacity: '60 V, 100 ou 200 Ah, de lítio (LiFePO₄)',
  frontTyre: '125/70-12',
  rearTyre: '135/70-12'
};

// Match the six documented product pages. The CMS model field can be abbreviated or shared.
const productSheets = new Map([
  ['xiangyuan-sx-sq4', ['SX-SQ4', { ...compact, dimensions: '2 300 × 1 000 × 1 495 mm ou 2 310 × 1 100 × 1 540 mm', wheelbase: '1 540 mm', range: 'Até 100 km', curbWeight: '282 kg', frontTyre: '125/65-12' }]],
  ['luzion-tres-rodas', ['AERA-SQ3', { ...compact, range: 'Até 100 km' }]],
  ['xiangyuan-triciclo-lazer', ['AERA-Tricycle-Leisure', compact]],
  ['xiangyuan-sq3-pickup', ['AERA-SQ3-Pickup Truck', pickup]],
  ['xiangyuan-sq4-pickup', ['AERA-SQ4-Pickup Truck', pickup]],
  ['xiangyuan-sq4-cargo-box', ['AERA-SQ4-Cargo With Box', { ...pickup, curbWeight: '360 kg', cargoBoxDimensions: '1 140 × 1 100 × 920 mm' }]]
]);

export const xiangyuanEquipment = 'Ecrã tátil de 7 polegadas com legendas em inglês, botão de ligar e desligar, câmara de marcha-atrás, vidros elétricos nas portas, rádio, iluminação LED, consola central, cintos de segurança, claraboia e bancos em pele.';

export function xiangyuanSpecSheet(product) {
  const sheet = productSheets.get(product.slug);
  if (!sheet || product.categoryId !== 'urban') return null;
  const [reference, model] = sheet;

  return {
    reference,
    range: model.range,
    groups: [
      ['Dimensões e desempenho', [
        ['dimensions', 'Dimensões (C × L × A)', model.dimensions],
        ...(model.cargoBoxDimensions ? [['cargoBoxDimensions', 'Dimensões da caixa de carga', model.cargoBoxDimensions]] : []),
        ['wheelbase', 'Distância entre eixos', model.wheelbase],
        ['maxSpeed', 'Velocidade máxima', '25 ou 45 km/h'],
        ['range', 'Autonomia', `${model.range}, conforme a bateria e a versão`],
        ['seating', 'Lotação', '2 lugares'],
        ['curbWeight', 'Peso em vazio', model.curbWeight],
        ['motorPower', 'Potência do motor', model.motorPower],
        ['batteryCapacity', 'Bateria', model.batteryCapacity]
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
