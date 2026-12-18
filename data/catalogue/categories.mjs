import { anglesFor } from '../../assets/site/vehicle-configurations.mjs';

export const categories = [
  {
    id: 'urban', slug: 'mobilidade-urbana', name: 'Mobilidade Urbana',
    eyebrow: 'Deslocações à sua medida',
    description: 'Veículos compactos para quem procura opções de mobilidade urbana.',
    introduction: 'Conheça os microcarros de três e quatro rodas Luzion e as scooters elétricas para as suas deslocações.',
    image: '/assets/site/category-car-red.jpg', imageAlt: 'Microcarro Luzion vermelho numa rua da cidade',
    subcategories: [
      { slug: 'microcarros', name: 'Microcarros elétricos', eyebrow: 'Mobilidade Urbana', description: 'Compare os modelos Luzion de três e quatro rodas para deslocações urbanas.', image: '/assets/site/category-car-red.jpg', imageAlt: 'Microcarro Luzion vermelho numa rua da cidade' },
      { slug: 'veiculos-tres-rodas', name: 'Veículos de três rodas', description: 'Conheça o AERA-SQ3 de três rodas. Preço e configuração Luzion sob consulta.', image: anglesFor('luzion-tres-rodas')[0].src, imageAlt: 'Microcarro elétrico Luzion AERA-SQ3 de três rodas', imageNote: 'Vista ilustrativa. Consulte a disponibilidade e a configuração.' },
      { slug: 'veiculos-comerciais', name: 'Veículos comerciais compactos', description: 'Veículos de carga compactos da gama Xiangyuan. Equipamento, disponibilidade e preço sob consulta.', image: anglesFor('xiangyuan-sq3-pickup')[0].src, imageAlt: 'Veículo elétrico de carga AERA-SQ3 Pickup de três rodas', imageNote: 'Vista ilustrativa. Consulte a disponibilidade e a configuração.' },
      { slug: 'scooters-eletricas', name: 'Scooters elétricas', eyebrow: 'Mobilidade Urbana', description: 'Descubra uma opção de mobilidade para as suas deslocações.', image: '/assets/site/category-scooter.jpg', imageAlt: 'Scooter elétrica em circulação numa estrada' }
    ],
    applications: ['Deslocações urbanas', 'Percursos diários', 'Mobilidade compacta'],
    resources: [
      { url: '/assets/manuais/MANUAL DO UTILIZADOR LUZION X.pdf', label: 'Manual do utilizador JJ2000DBP', note: 'Aplica-se apenas à versão indicada e contém uma morada antiga da Luzion.' },
      { url: '/assets/manuais/FICHA TECNICA LUZION JIA JI.pdf', label: 'Ficha técnica JIAJI L6E', note: 'Especificações exclusivas do modelo JIAJI L6E; confirme a versão antes de as utilizar.' }
    ],
    faqs: [
      ['Posso experimentar um veículo?', 'Pode pedir um test drive. A equipa confirmará o modelo disponível e a data.'],
      ['Como sei qual é o modelo adequado?', 'Indique-nos o tipo de utilização pretendida para receber aconselhamento comercial.']
    ]
  },
  {
    id: 'garden', slug: 'jardinagem', name: 'Jardinagem e Manutenção',
    eyebrow: 'Trabalho no terreno',
    description: 'Equipamentos para manutenção de vegetação e espaços exteriores.',
    introduction: 'Ajudamos profissionais a identificar equipamentos de corte e manutenção adequados às condições do terreno.',
    image: '/assets/site/category-garden.jpg', imageAlt: 'Corta-relvas telecomandado a trabalhar num terreno inclinado',
    subcategories: [{ slug: 'corta-relvas-telecomandados', name: 'Corta-relvas telecomandados' }, { slug: 'maquinas-de-rastos', name: 'Máquinas de rastos' }],
    applications: ['Jardinagem profissional', 'Manutenção de terrenos', 'Gestão de vegetação'],
    faqs: [
      ['Existem máquinas para terrenos inclinados?', 'A aptidão para inclinações depende das especificações verificadas de cada modelo. Fale connosco sobre o terreno.'],
      ['É possível pedir uma demonstração?', 'Pode solicitar uma demonstração; a disponibilidade será confirmada pela equipa.']
    ]
  },
  {
    id: 'machinery', slug: 'maquinaria', name: 'Máquinas e Equipamentos',
    eyebrow: 'Equipamento profissional',
    description: 'Soluções de maquinaria para trabalhos de construção e manutenção.',
    introduction: 'Encontre apoio comercial na seleção de maquinaria compacta e equipamentos profissionais.',
    image: '/assets/mini escavadora/Teal Excavator Digging Rural Field.png', imageAlt: 'Mini escavadora de rastos azul a trabalhar num terreno',
    imageNote: 'Equipamento da gama Luzion. Modelo e características técnicas por confirmar.',
    gallery: [
      { src: '/assets/mini escavadora/Mini Excavator Clearing Rural Ground.png', alt: 'Mini escavadora a trabalhar num terreno rural' },
      { src: '/assets/mini escavadora/Red Mini Digger Excavating Field Soil.png', alt: 'Mini escavadora vermelha em trabalho' },
      { src: '/assets/mini escavadora/Red Mini Excavator Digging Soil.png', alt: 'Mini escavadora vermelha a escavar solo' },
      { src: '/assets/mini escavadora/Teal Excavator Digging Rural Field.png', alt: 'Mini escavadora azul em trabalho' }
    ],
    subcategories: [{ slug: 'escavadoras', name: 'Escavadoras compactas', description: 'Conheça as mini escavadoras da gama e contacte a equipa para confirmar modelos e fichas técnicas.', image: '/assets/mini escavadora/Teal Excavator Digging Rural Field.png', imageAlt: 'Mini escavadora de rastos azul a trabalhar num terreno' }, { slug: 'retroescavadoras', name: 'Retroescavadoras' }],
    applications: ['Construção civil', 'Empresas de aluguer', 'Obras e manutenção'],
    faqs: [
      ['Qual é a máquina indicada para a minha obra?', 'Descreva a aplicação, as dimensões do local e os trabalhos previstos para receber orientação comercial.'],
      ['O transporte está incluído?', 'As condições de transporte dependem do equipamento e do destino e são confirmadas na proposta.']
    ]
  },
  {
    id: 'assisted', slug: 'mobilidade-assistida', name: 'Mobilidade Assistida',
    eyebrow: 'Autonomia no dia a dia',
    description: 'Soluções de mobilidade pessoal para diferentes necessidades de utilização.',
    introduction: 'A escolha de uma solução de mobilidade assistida deve considerar medidas, utilização e conforto individuais.',
    image: '/assets/site/category-assisted.jpg', imageAlt: 'Pessoa a utilizar uma cadeira de mobilidade numa loja',
    subcategories: [{ slug: 'cadeiras-eletricas', name: 'Cadeiras elétricas' }, { slug: 'veiculos-pessoais', name: 'Veículos de mobilidade pessoal', description: 'Soluções de mobilidade pessoal para percursos curtos e utilização em espaços interiores.', image: '/assets/cadeiras de mobilidade/cadeira mobilidade.png', imageAlt: 'Imagem de apresentação de uma scooter de mobilidade de quatro rodas' }],
    applications: ['Mobilidade pessoal', 'Instituições', 'Deslocações acompanhadas'],
    faqs: [
      ['Como escolher o equipamento adequado?', 'A equipa pode ajudar a comparar dimensões e características documentadas. Para questões clínicas, procure aconselhamento de um profissional de saúde.'],
      ['Os produtos são dispositivos médicos?', 'A classificação depende da documentação de cada produto. Não a presumimos sem confirmação.']
    ]
  }
];

export const specificationLabels = {
  urban: { manufacturer: 'Fabricante', propulsion: 'Propulsão', motorPower: 'Potência do motor', batteryCapacity: 'Bateria', range: 'Autonomia', maxSpeed: 'Velocidade máxima', chargingTime: 'Tempo de carregamento', dimensions: 'Dimensões', cargoBoxDimensions: 'Dimensões da caixa de carga', seating: 'Lugares', wheelCount: 'Número de rodas', wheelbase: 'Distância entre eixos', curbWeight: 'Peso em vazio', weightWithoutBatteries: 'Peso sem baterias', weightWithBatteries: 'Peso com baterias', wheelSize: 'Pneus', charger: 'Carregador', brakes: 'Travagem', homologation: 'Homologação', licence: 'Carta de condução', colours: 'Cores' },
  garden: { motorType: 'Motor', power: 'Potência', cuttingWidth: 'Largura de corte', cuttingHeight: 'Altura de corte', travelSpeed: 'Velocidade de deslocação', bladeType: 'Tipo de lâmina', slope: 'Inclinação de trabalho', remoteRange: 'Alcance do comando', productivity: 'Área de corte por hora', driveSystem: 'Tração', weight: 'Peso', dimensions: 'Dimensões', fuelOrBattery: 'Alimentação', emergencyStop: 'Paragem de emergência' },
  machinery: { operatingWeight: 'Peso operacional', enginePower: 'Potência do motor', bucketCapacity: 'Capacidade do balde', diggingDepth: 'Profundidade de escavação', reach: 'Alcance', hydraulics: 'Sistema hidráulico', dimensions: 'Dimensões de transporte', attachments: 'Acessórios', fuelType: 'Combustível' },
  assisted: { userWeight: 'Peso máximo do utilizador', dimensions: 'Dimensões', foldedDimensions: 'Dimensões dobrada', seatDimensions: 'Dimensões do assento', motorPower: 'Potência do motor', controllerCurrent: 'Corrente do controlador', batteryCapacity: 'Bateria', range: 'Autonomia', maxSpeed: 'Velocidade máxima', wheelSize: 'Rodas', turningRadius: 'Raio de viragem', productWeight: 'Peso do produto', folding: 'Dobrável', transport: 'Transporte', safetyFeatures: 'Segurança', conformity: 'Conformidade' }
};
