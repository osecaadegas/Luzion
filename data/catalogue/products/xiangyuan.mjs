import { vehiclePhotos } from '../../../assets/site/vehicle-configurations.mjs';

// Manufacturer brochures describe a range of configurations, not the equipment of a confirmed Luzion unit.
const catalogueVehicleMedia = (slug, name) => {
  const images = vehiclePhotos(slug, name);
  return { mainImage: images[0].src, images, mediaNote: 'As cores e os acabamentos apresentados são ilustrativos.' };
};

const xiangyuanVehicle = ({ slug, model, name, subcategory, additionalSubcategories = [], sourceUrl, shortDescription, description, specs, keyFeatures, applications, safety, seoDescription }) => ({
  id: slug, slug, status: 'published', featured: false, brand: null,
  manufacturer: 'Taizhou Xiangyuan New Energy Technology Co., Ltd.', model, name,
  categoryId: 'urban', subcategory, additionalSubcategories,
  shortDescription, description, sourceUrl, ...catalogueVehicleMedia(slug, name),
  commercialNote: 'Preço, disponibilidade e versão proposta pela Luzion sob consulta.',
  videoUrl: null, price: null, stockStatus: null, availability: null,
  specs, keyFeatures, applications, documentation: [], warranty: null, safety,
  variants: [], relatedProducts: [], enquiryType: 'produto', enquiryLabel: 'Pedir informações',
  seoTitle: `${name} | Luzion`, seoDescription, publishedAt: null, updatedAt: null
});

export const xiangyuanProducts = [
  {
    id: 'luzion-tres-rodas', slug: 'luzion-tres-rodas', status: 'published', featured: false,
    brand: 'Luzion', manufacturer: 'Taizhou Xiangyuan New Energy Technology Co., Ltd.', model: 'AERA-SQ3', name: 'Microcarro Luzion AERA-SQ3 de três rodas', categoryId: 'urban',
    subcategory: 'veiculos-tres-rodas', additionalSubcategories: ['microcarros'],
    sourceUrl: 'https://www.xiangyuan.top/products/eec-electric-tricycle_h93n',
    shortDescription: 'Microcarro de três rodas AERA-SQ3. Consulte as configurações indicadas pelo fabricante e confirme a versão disponível.',
    description: 'O catálogo da Taizhou Xiangyuan identifica este microcarro de três rodas como AERA-SQ3. A ficha do fabricante apresenta alternativas de motor, bateria, dimensões, velocidade e autonomia. Esses valores descrevem a gama, não uma configuração Luzion já confirmada. Peça a ficha da unidade proposta, homologação, preço e disponibilidade à nossa equipa.',
    ...catalogueVehicleMedia('luzion-tres-rodas', 'Microcarro Luzion AERA-SQ3 de três rodas'),
    videoUrl: null, price: null, stockStatus: null, availability: null,
    specs: { wheelCount: '3 rodas', seating: '2 lugares (catálogo do fabricante)', wheelbase: '1620 mm (catálogo do fabricante)', dimensions: '2260 × 1000 × 1510 mm ou 2310 × 1100 × 1540 mm (fabricante)', motorPower: '1500 W ou 2000 W na versão EEC (fabricante)', batteryCapacity: '60 V; 58 ou 80 Ah, chumbo-ácido ou lítio (fabricante)', maxSpeed: '25 ou 45 km/h, conforme a versão (fabricante)', range: 'Até 80 ou 110 km, conforme a configuração (fabricante)', brakes: 'Discos hidráulicos dianteiro e traseiros (fabricante)' },
    keyFeatures: ['Cabina compacta de três rodas', 'Opções de bateria e motorização no catálogo do fabricante'], applications: ['Deslocações urbanas'], documentation: [],
    warranty: null, safety: 'A configuração vendida pela Luzion, a homologação, os requisitos de condução e as condições reais de autonomia ainda não foram confirmados. Solicite a ficha da unidade antes de circular.',
    variants: [], relatedProducts: ['luzion-microcarro-eletrico'],
    enquiryType: 'produto', enquiryLabel: 'Pedir informações',
    seoTitle: 'Microcarro de três rodas AERA-SQ3 | Luzion',
    seoDescription: 'Conheça o AERA-SQ3 de três rodas com vistas Luzion e opções de configuração. Preço e versão disponíveis na Luzion sob consulta.',
    publishedAt: null, updatedAt: null
  },
  xiangyuanVehicle({
    slug: 'xiangyuan-sx-sq4', model: 'SX-SQ4', name: 'Mini carro elétrico SX-SQ4', subcategory: 'microcarros', sourceUrl: 'https://www.xiangyuan.top/products/eec-electric-mini-car',
    shortDescription: 'Mini carro de quatro rodas SX-SQ4 da gama Xiangyuan. Versão e preço Luzion sob consulta.',
    description: 'O catálogo do fabricante identifica esta versão como SX-SQ4 e apresenta diferentes medidas, motores e baterias. A correspondência com o JJ2000DBP vendido pela Luzion não está confirmada; as duas fichas são mantidas separadas. Peça a configuração concreta e a documentação de homologação antes da compra.',
    specs: { wheelCount: '4 rodas', seating: '2 lugares (catálogo do fabricante)', dimensions: '2300 × 1000 × 1495 mm ou 2310 × 1100 × 1540 mm (fabricante)', wheelbase: '1540 mm (fabricante)', motorPower: '1500 W ou 2000 W na versão EEC (fabricante)', batteryCapacity: '60 V; 58 ou 80 Ah, chumbo-ácido ou lítio (fabricante)', maxSpeed: '25 ou 45 km/h, conforme a versão (fabricante)', range: 'Até 80 ou 110 km, conforme a configuração (fabricante)' },
    keyFeatures: ['Cabina compacta de quatro rodas', 'Opções de bateria e motorização no catálogo do fabricante'], applications: ['Deslocações urbanas'],
    safety: 'A equivalência ao JJ2000DBP, a configuração Luzion, a homologação e os requisitos de condução carecem de confirmação.',
    seoDescription: 'Veja o mini carro SX-SQ4 da Xiangyuan, com vistas Luzion e opções técnicas. Preço e configuração Luzion sob consulta.'
  }),
  xiangyuanVehicle({
    slug: 'xiangyuan-sq3-pickup', model: 'AERA-SQ3-Pickup Truck', name: 'Veículo de carga AERA-SQ3 Pickup', subcategory: 'veiculos-comerciais', additionalSubcategories: ['veiculos-tres-rodas'], sourceUrl: 'https://www.xiangyuan.top/products/eec-electric-sq3-pickup-truck',
    shortDescription: 'Pickup elétrico compacto de três rodas da gama Xiangyuan. Preço e configuração sob consulta.',
    description: 'AERA-SQ3 Pickup é uma configuração de carga compacta com três rodas. A ficha do fabricante apresenta alternativas de potência, bateria, velocidade e autonomia. As características da unidade proposta pela Luzion, a capacidade de carga e a homologação devem ser confirmadas antes da encomenda.',
    specs: { wheelCount: '3 rodas', dimensions: '3000 × 1100 × 1540 mm (fabricante)', wheelbase: '1540 mm (fabricante)', seating: '2 lugares (fabricante)', motorPower: '3, 5 ou 7 kW, conforme a versão (fabricante)', batteryCapacity: '60 V; 100 ou 200 Ah, LiFePO4 (fabricante)', maxSpeed: '25 ou 45 km/h, conforme a versão (fabricante)', range: '100 a 180 km, conforme a configuração (fabricante)', curbWeight: '320 kg (fabricante)' },
    keyFeatures: ['Caixa de carga aberta', 'Três rodas'], applications: ['Transporte interno', 'Operações de manutenção'],
    safety: 'Capacidade de carga, homologação, requisitos de condução e versão Luzion por confirmar. Não utilize os valores máximos do catálogo como garantia de desempenho.',
    seoDescription: 'Conheça o veículo de carga de três rodas AERA-SQ3 Pickup da Xiangyuan. Fotografias, opções técnicas e proposta Luzion sob consulta.'
  }),
  xiangyuanVehicle({
    slug: 'xiangyuan-sq4-pickup', model: 'AERA-SQ4-Pickup Truck', name: 'Veículo de carga AERA-SQ4 Pickup', subcategory: 'veiculos-comerciais', sourceUrl: 'https://www.xiangyuan.top/products/eec-electric-sq4-pickup-truck',
    shortDescription: 'Pickup elétrico compacto de quatro rodas da gama Xiangyuan. Preço e configuração sob consulta.',
    description: 'AERA-SQ4 Pickup apresenta uma caixa de carga aberta e quatro rodas. A tabela do fabricante indica várias opções de motor e bateria; confirme com a Luzion a configuração encomendada, a capacidade de carga e a homologação.',
    specs: { wheelCount: '4 rodas', dimensions: '3000 × 1100 × 1540 mm (fabricante)', wheelbase: '1540 mm (fabricante)', seating: '2 lugares (fabricante)', motorPower: '3, 5 ou 7 kW, conforme a versão (fabricante)', batteryCapacity: '60 V; 100 ou 200 Ah, LiFePO4 (fabricante)', maxSpeed: '25 ou 45 km/h, conforme a versão (fabricante)', range: '100 a 180 km, conforme a configuração (fabricante)', curbWeight: '320 kg (fabricante)' },
    keyFeatures: ['Caixa de carga aberta', 'Quatro rodas'], applications: ['Transporte interno', 'Operações de manutenção'],
    safety: 'Capacidade de carga, homologação, requisitos de condução e versão Luzion por confirmar. Não utilize os valores máximos do catálogo como garantia de desempenho.',
    seoDescription: 'Conheça o veículo de carga de quatro rodas AERA-SQ4 Pickup da Xiangyuan. Fotografias, opções técnicas e proposta Luzion sob consulta.'
  }),
  xiangyuanVehicle({
    slug: 'xiangyuan-sq4-cargo-box', model: 'AERA-SQ4-Cargo With Box', name: 'Veículo de carga AERA-SQ4 com caixa', subcategory: 'veiculos-comerciais', sourceUrl: 'https://www.xiangyuan.top/products/eec-electric-cargo-with-box',
    shortDescription: 'Veículo elétrico compacto de quatro rodas com caixa fechada. Configuração e preço sob consulta.',
    description: 'O AERA-SQ4 Cargo With Box combina uma cabina compacta com caixa de carga fechada. A ficha do fabricante descreve opções de bateria e motor, sem confirmar a versão fornecida pela Luzion. Solicite a capacidade de carga, dimensões úteis da caixa, homologação e proposta comercial.',
    specs: { wheelCount: '4 rodas', dimensions: '3000 × 1100 × 1540 mm (fabricante)', cargoBoxDimensions: '1140 × 1100 × 920 mm (fabricante)', wheelbase: '1540 mm (fabricante)', seating: '2 lugares (fabricante)', motorPower: '3, 5 ou 7 kW, conforme a versão (fabricante)', batteryCapacity: '60 V; 100 ou 200 Ah, LiFePO4 (fabricante)', maxSpeed: '25 ou 45 km/h, conforme a versão (fabricante)', range: '100 a 180 km, conforme a configuração (fabricante)', curbWeight: '360 kg (fabricante)' },
    keyFeatures: ['Caixa de carga fechada', 'Quatro rodas'], applications: ['Transporte interno', 'Distribuição em percursos curtos'],
    safety: 'Capacidade de carga, homologação, requisitos de condução e versão Luzion por confirmar. Consulte as condições de utilização antes da compra.',
    seoDescription: 'Conheça o AERA-SQ4 com caixa de carga fechada. Vistas Luzion, opções técnicas e proposta sob consulta.'
  }),
  xiangyuanVehicle({
    slug: 'xiangyuan-triciclo-lazer', model: 'AERA-Tricycle-Leisure', name: 'Triciclo elétrico AERA Leisure', subcategory: 'veiculos-tres-rodas', sourceUrl: 'https://www.xiangyuan.top/products/eec-electric-tricycle-leisure',
    shortDescription: 'Triciclo elétrico de lazer com três rodas. Preço e configuração Luzion sob consulta.',
    description: 'O AERA Tricycle Leisure é distinto do microcarro AERA-SQ3 de cabina rígida e tem uma cobertura lateral flexível. A tabela apresenta várias opções de motor, bateria e dimensões. Peça informações sobre a versão disponível, a utilização prevista e a homologação.',
    specs: { wheelCount: '3 rodas', dimensions: '2260 × 1000 × 1510 mm ou 2310 × 1100 × 1540 mm (fabricante)', wheelbase: '1620 mm (fabricante)', seating: '2 lugares (fabricante)', motorPower: '1500 W ou 2000 W na versão EEC (fabricante)', batteryCapacity: '60 V; 58 ou 80 Ah, chumbo-ácido ou lítio (fabricante)', maxSpeed: '25 ou 45 km/h, conforme a versão (fabricante)', range: 'Até 80 ou 110 km, conforme a configuração (fabricante)' },
    keyFeatures: ['Cobertura lateral flexível', 'Três rodas'], applications: ['Deslocações em percursos curtos'],
    safety: 'A versão, a homologação e os requisitos de condução devem ser confirmados. As opções da ficha do fabricante não descrevem uma unidade Luzion já definida.',
    seoDescription: 'Veja o triciclo elétrico AERA Leisure de três rodas, com vistas Luzion e opções técnicas. Preço Luzion sob consulta.'
  })
];
