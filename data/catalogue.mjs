// Public catalogue source. A draft never appears in generated customer pages.
// Add specifications only when supported by a product sheet or the supplier.
export const categories = [
  {
    id: 'urban', slug: 'mobilidade-urbana', name: 'Mobilidade Urbana',
    eyebrow: 'Deslocações à sua medida',
    description: 'Veículos compactos para quem procura opções de mobilidade urbana.',
    introduction: 'Conheça a gama de microcarros Luzion e acompanhe a chegada de novas soluções de mobilidade.',
    image: '/assets/site/category-car-red.jpg', imageAlt: 'Microcarro Luzion vermelho numa rua da cidade',
    cardImages: [
      { subcategory: 'microcarros', image: '/assets/site/category-car-red.jpg', imageAlt: 'Microcarro Luzion vermelho numa rua da cidade', label: 'Microcarros' },
      { subcategory: 'scooters-eletricas', image: '/assets/site/category-scooter.jpg', imageAlt: 'Scooter elétrica em circulação numa estrada', label: 'Scooters elétricas' }
    ],
    subcategories: [
      { slug: 'microcarros', name: 'Microcarros elétricos' },
      { slug: 'veiculos-tres-rodas', name: 'Veículos de três rodas' },
      { slug: 'scooters-eletricas', name: 'Scooters elétricas', image: '/assets/site/category-scooter.jpg', imageAlt: 'Scooter elétrica em circulação numa estrada' }
    ],
    applications: ['Deslocações urbanas', 'Percursos diários', 'Mobilidade compacta'],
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
    image: null, imageAlt: '',
    subcategories: [{ slug: 'escavadoras', name: 'Escavadoras compactas' }, { slug: 'retroescavadoras', name: 'Retroescavadoras' }],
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
    subcategories: [{ slug: 'cadeiras-eletricas', name: 'Cadeiras elétricas' }, { slug: 'veiculos-pessoais', name: 'Veículos de mobilidade pessoal' }],
    applications: ['Mobilidade pessoal', 'Instituições', 'Deslocações acompanhadas'],
    faqs: [
      ['Como escolher o equipamento adequado?', 'A equipa pode ajudar a comparar dimensões e características documentadas. Para questões clínicas, procure aconselhamento de um profissional de saúde.'],
      ['Os produtos são dispositivos médicos?', 'A classificação depende da documentação de cada produto. Não a presumimos sem confirmação.']
    ]
  }
];

export const products = [
  {
    id: 'luzion-microcarro-eletrico', slug: 'luzion-microcarro-eletrico',
    status: 'published', featured: true, brand: 'Luzion', model: null,
    name: 'Microcarro elétrico Luzion', categoryId: 'urban', subcategory: 'microcarros',
    shortDescription: 'Um microcarro compacto para deslocações urbanas.',
    description: 'Conheça o microcarro elétrico Luzion e fale com a nossa equipa para confirmar versões, equipamentos e condições comerciais.',
    mainImage: '/assets/site/car1-1200.png', images: [{ src: '/assets/site/car1-1200.png', alt: 'Microcarro elétrico Luzion, imagem de apresentação existente' }],
    videoUrl: 'https://www.youtube.com/embed/lPiB1QwdSkc',
    price: { amount: 7995, currency: 'EUR', mode: 'from', vatIncluded: null },
    stockStatus: null, availability: null,
    specs: { propulsion: 'Elétrica' }, keyFeatures: ['Formato compacto para a cidade'],
    applications: ['Deslocações urbanas'], documentation: [], warranty: null, safety: null,
    variants: [], relatedProducts: [],
    seoTitle: 'Microcarro elétrico Luzion | Mobilidade Urbana',
    seoDescription: 'Conheça o microcarro elétrico Luzion. Preço anunciado desde 7.995 €. Peça informações ou agende um test drive em Braga.',
    publishedAt: null, updatedAt: null
  },
  {
    id: 'luzion-tres-rodas', slug: 'luzion-tres-rodas', status: 'draft', featured: false,
    brand: 'Luzion', model: null, name: 'Luzion de três rodas', categoryId: 'urban',
    subcategory: 'veiculos-tres-rodas', shortDescription: '', description: '',
    mainImage: null, images: [], videoUrl: null, price: null, stockStatus: null,
    availability: null, specs: {}, keyFeatures: [], applications: [], documentation: [],
    warranty: null, safety: null, variants: [], relatedProducts: [],
    seoTitle: '', seoDescription: '', publishedAt: null, updatedAt: null
  }
];

export const publishedProducts = products.filter(product => product.status === 'published');

export const specificationLabels = {
  urban: { propulsion: 'Propulsão', motorPower: 'Potência do motor', batteryCapacity: 'Bateria', range: 'Autonomia', maxSpeed: 'Velocidade máxima', chargingTime: 'Tempo de carregamento', dimensions: 'Dimensões', seating: 'Lugares', homologation: 'Homologação', licence: 'Carta de condução', colours: 'Cores' },
  garden: { motorType: 'Motor', power: 'Potência', cuttingWidth: 'Largura de corte', cuttingHeight: 'Altura de corte', slope: 'Inclinação de trabalho', remoteRange: 'Alcance do comando', productivity: 'Área de corte por hora', driveSystem: 'Tração', weight: 'Peso', dimensions: 'Dimensões', fuelOrBattery: 'Alimentação', emergencyStop: 'Paragem de emergência' },
  machinery: { operatingWeight: 'Peso operacional', enginePower: 'Potência do motor', bucketCapacity: 'Capacidade do balde', diggingDepth: 'Profundidade de escavação', reach: 'Alcance', hydraulics: 'Sistema hidráulico', dimensions: 'Dimensões de transporte', attachments: 'Acessórios', fuelType: 'Combustível' },
  assisted: { userWeight: 'Peso máximo do utilizador', dimensions: 'Dimensões', seatDimensions: 'Dimensões do assento', batteryCapacity: 'Bateria', range: 'Autonomia', maxSpeed: 'Velocidade máxima', turningRadius: 'Raio de viragem', productWeight: 'Peso do produto', folding: 'Dobrável', transport: 'Transporte', safetyFeatures: 'Segurança', conformity: 'Conformidade' }
};

export function getCategory(idOrSlug) { return categories.find(category => category.id === idOrSlug || category.slug === idOrSlug); }
export function getProduct(slug) { return publishedProducts.find(product => product.slug === slug); }
