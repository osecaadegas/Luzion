// Public catalogue source. A draft never appears in generated customer pages.
// Add specifications only when supported by a product sheet or the supplier.
import {withStudioCover} from '../assets/site/product-studio.mjs';
export const categories = [
  {
    id: 'urban', slug: 'mobilidade-urbana', name: 'Mobilidade Urbana',
    eyebrow: 'Deslocações à sua medida',
    description: 'Veículos compactos para quem procura opções de mobilidade urbana.',
    introduction: 'Conheça os microcarros de três e quatro rodas Luzion e as scooters elétricas para as suas deslocações.',
    image: '/assets/site/category-car-red.jpg', imageAlt: 'Microcarro Luzion vermelho numa rua da cidade',
    subcategories: [
      { slug: 'microcarros', name: 'Microcarros elétricos', eyebrow: 'Mobilidade Urbana', description: 'Compare os modelos Luzion de três e quatro rodas para deslocações urbanas.', image: '/assets/site/category-car-red.jpg', imageAlt: 'Microcarro Luzion vermelho numa rua da cidade' },
      { slug: 'veiculos-tres-rodas', name: 'Veículos de três rodas', description: 'Conheça o AERA-SQ3 de três rodas. Preço e configuração Luzion sob consulta.', image: '/assets/manufacturer/xiangyuan/aera-sq3-blue-front.png', imageAlt: 'Triciclo elétrico AERA-SQ3 azul e branco, fotografia do fabricante', imageNote: 'Fotografia do fabricante. Cor e configuração disponíveis na Luzion por confirmar.' },
      { slug: 'veiculos-comerciais', name: 'Veículos comerciais compactos', description: 'Veículos de carga compactos da gama Xiangyuan. Equipamento, disponibilidade e preço sob consulta.', image: '/assets/manufacturer/xiangyuan/sq3-pickup-1200.jpg', imageAlt: 'Veículo elétrico de carga AERA-SQ3 Pickup de três rodas', imageNote: 'Fotografia do fabricante. Configuração e disponibilidade na Luzion por confirmar.' },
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

// Manufacturer brochures describe a range of configurations, not the equipment of a confirmed Luzion unit.
const xiangyuanVehicle = ({ slug, model, name, subcategory, additionalSubcategories = [], sourceUrl, shortDescription, description, images, specs, keyFeatures, applications, safety, seoDescription }) => ({
  id: slug, slug, status: 'published', featured: false, brand: null,
  manufacturer: 'Taizhou Xiangyuan New Energy Technology Co., Ltd.', model, name,
  categoryId: 'urban', subcategory, additionalSubcategories,
  shortDescription, description, mainImage: images[0].src, images, sourceUrl,
  mediaNote: 'Fotografias do fabricante. Cor, equipamentos e configuração disponíveis na Luzion sujeitos a confirmação.',
  commercialNote: 'Preço, disponibilidade e versão proposta pela Luzion sob consulta.',
  videoUrl: null, price: null, stockStatus: null, availability: null,
  specs, keyFeatures, applications, documentation: [], warranty: null, safety,
  variants: [], relatedProducts: [], enquiryType: 'produto', enquiryLabel: 'Pedir informações',
  seoTitle: `${name} | Luzion`, seoDescription, publishedAt: null, updatedAt: null
});

export const products = [
  {
    id: 'luzion-microcarro-eletrico', slug: 'luzion-microcarro-eletrico',
    status: 'published', featured: true, brand: 'Luzion', model: 'JJ2000DBP',
    name: 'Microcarro elétrico Luzion JJ2000DBP', categoryId: 'urban', subcategory: 'microcarros',
    shortDescription: 'Microcarro elétrico de quatro rodas para deslocações urbanas, com dois lugares na versão Luzion.',
    description: 'O manual da versão JJ2000DBP documenta um microcarro elétrico de dois lugares, com velocidade máxima de 45 km/h e autonomia superior a 45 km. Confirme a versão, o equipamento e as condições comerciais com a nossa equipa.',
    mainImage: '/assets/Luzion-carros/luzion-red-city.jpeg', images: [
      { src: '/assets/Luzion-carros/luzion-red-city.jpeg', alt: 'Microcarro Luzion vermelho numa rua de Braga' },
      { src: '/assets/Luzion-carros/luzion-green-side.jpeg', alt: 'Microcarro Luzion verde visto de lado' },
      { src: '/assets/site/car1-1200.png', alt: 'Microcarro elétrico Luzion, imagem de apresentação' }
    ],
    mediaNote: 'Imagens de apresentação da gama Luzion. A cor e a configuração disponíveis devem ser confirmadas com a equipa.',
    videoUrl: 'https://www.youtube.com/embed/lPiB1QwdSkc',
    price: { amount: 7995, currency: 'EUR', mode: 'from', vatIncluded: null },
    stockStatus: null, availability: null,
    specs: { range: 'Mais de 45 km', maxSpeed: '45 km/h', motorPower: '1500 ou 2000 W, conforme a versão', seating: '2 lugares (versão Luzion)', wheelCount: '4 rodas', propulsion: 'Elétrica', dimensions: '2300 × 1000 × 1495 mm', wheelbase: '1540 mm', weightWithoutBatteries: '290 kg', wheelSize: '125/65-12', charger: 'Externo' },
    keyFeatures: ['Formato compacto para a cidade', 'Carregador externo segundo o manual'],
    applications: ['Deslocações urbanas'], documentation: [{ url: '/assets/manuais/MANUAL DO UTILIZADOR LUZION X.pdf', label: 'Manual do utilizador JJ2000DBP' }],
    documentationNote: 'O manual contém uma morada antiga da Luzion. Para visitas, utilize a morada atual indicada na página de contactos.',
    warranty: null, safety: 'Consulte o manual antes de conduzir. Os requisitos de carta de condução e homologação devem ser confirmados para a versão fornecida.',
    variants: [], relatedProducts: [],
    seoTitle: 'Microcarro elétrico Luzion JJ2000DBP | Mobilidade Urbana',
    seoDescription: 'Conheça o microcarro elétrico Luzion. Preço anunciado desde 7.995 €. Peça informações ou agende um test drive em Braga.',
    publishedAt: null, updatedAt: null
  },
  {
    id: 'corta-relvas-amd', slug: 'corta-relvas-amd', status: 'published', featured: false,
    brand: 'AMD', model: 'R80 / R100 / R120', name: 'Corta-relvas telecomandados AMD', categoryId: 'garden', subcategory: 'corta-relvas-telecomandados',
    shortDescription: 'Série de corta-relvas de rastos telecomandados em três larguras de corte.',
    description: 'Os modelos AMD-R80, AMD-R100 e AMD-R120 destinam-se à manutenção de vegetação. A largura de corte e a produtividade indicativa variam por modelo; a motorização e a configuração devem ser confirmadas na proposta.',
    mainImage: '/assets/site/category-garden.jpg', images: [
      { src: '/assets/site/category-garden.jpg', alt: 'Corta-relvas telecomandado a trabalhar num terreno inclinado' },
      { src: '/assets/corta relvas/corta relvas e comando.png', alt: 'Corta-relvas de rastos com comando remoto' }
    ],
    mediaNote: 'Imagens de apresentação dos equipamentos da gama. Confirme a versão, a motorização e os acessórios antes da compra.',
    videoUrl: null, price: null, stockStatus: null, availability: null,
    specs: { cuttingWidth: '800 / 1000 / 1200 mm, conforme o modelo', cuttingHeight: '20–200 mm', travelSpeed: '0–5 km/h', bladeType: 'Lâmina de martelo ou lâmina em Y', driveSystem: 'Rastos', fuelOrBattery: 'Motor de combustão com sistema elétrico de 24 V', emergencyStop: 'Botão no comando remoto' },
    keyFeatures: ['Três larguras de corte documentadas', 'Operação por comando remoto', 'Altura de corte ajustável'],
    applications: ['Manutenção de vegetação', 'Trabalhos em terrenos com acesso condicionado'],
    documentation: [
      { url: '/assets/manuais/MANUAL TRADUZIDO MOINHO CORTAR RELVA.pdf', label: 'Manual de operação da série AMD' },
      { url: '/assets/manuais/Especificaçoes tecnicas ROÇADEIRA.png', label: 'Tabela de especificações AMD-R80/R100/R120' }
    ],
    warranty: null,
    safety: 'O manual apresenta valores diferentes para a inclinação máxima na descrição e na tabela técnica. Confirme o limite aplicável à versão fornecida antes de trabalhar em declives.',
    variants: [
      { name: 'AMD-R80', specs: { cuttingWidth: '800 mm', productivity: '0,4 ha/h', weight: '338 kg', dimensions: '1560 × 980 × 820 mm' } },
      { name: 'AMD-R100', specs: { cuttingWidth: '1000 mm', productivity: '0,5 ha/h', weight: '346 kg', dimensions: '1560 × 1170 × 820 mm' } },
      { name: 'AMD-R120', specs: { cuttingWidth: '1200 mm', productivity: '0,6 ha/h', weight: '356 kg', dimensions: '1560 × 1380 × 820 mm' } }
    ],
    relatedProducts: [], seoTitle: 'Corta-relvas telecomandados AMD | Luzion',
    seoDescription: 'Conheça os corta-relvas telecomandados AMD-R80, R100 e R120. Consulte larguras de corte, documentação e peça uma proposta à Luzion.',
    publishedAt: null, updatedAt: null
  },
  {
    id: 'scooter-mobilidade-ms03', slug: 'scooter-mobilidade-ms03', status: 'published', featured: false,
    brand: 'Luzion', model: 'MS-03', name: 'Scooter de mobilidade dobrável MS-03', categoryId: 'assisted', subcategory: 'veiculos-pessoais',
    shortDescription: 'Scooter de mobilidade de quatro rodas, dobrável e pensada para percursos curtos.',
    description: 'A ficha técnica MS-03 descreve uma scooter de mobilidade dobrável com uma ou duas baterias de lítio. A autonomia depende da configuração escolhida; confirme a adequação às suas necessidades com a equipa.',
    mainImage: '/assets/cadeiras de mobilidade/cadeira mobilidade.png', images: [
      { src: '/assets/cadeiras de mobilidade/cadeira mobilidade.png', alt: 'Imagem de apresentação de scooter de mobilidade dobrável de quatro rodas' },
      { src: '/assets/cadeiras de mobilidade/cadeira mobilidade no supermercado.png', alt: 'Imagem ilustrativa da utilização de uma scooter de mobilidade em loja' }
    ],
    mediaNote: 'Imagens de apresentação. Confirme com a equipa a configuração e o aspeto do modelo MS-03 disponível.',
    videoUrl: null, price: null, stockStatus: null, availability: null,
    specs: { range: '13 km com 1 bateria; até 25 km com 2', maxSpeed: '6 km/h', motorPower: '260 W', batteryCapacity: '24 V · 6,6 Ah (1 ou 2 baterias)', controllerCurrent: '12 A', productWeight: '16,9 kg', foldedDimensions: '755 × 510 × 330 mm', wheelSize: '4 rodas de 7 polegadas', folding: 'Sim', safetyFeatures: 'Travão eletromagnético automático' },
    keyFeatures: ['Dobrável para arrumação e transporte', 'Configuração com uma ou duas baterias', 'Travagem automática ao largar o comando'],
    applications: ['Deslocações em espaços interiores', 'Percursos curtos'],
    documentation: [{ url: '/assets/manuais/Ficha Técnica - Scooter Elétrica Dobrável MS-03 (Luzion).pdf', label: 'Ficha técnica MS-03' }],
    warranty: null, safety: 'A ficha técnica não substitui aconselhamento individual. Confirme dimensões, capacidade de carga e documentação de conformidade antes da compra.',
    variants: [], relatedProducts: [], seoTitle: 'Scooter de mobilidade dobrável MS-03 | Luzion',
    seoDescription: 'Conheça a scooter de mobilidade dobrável MS-03: motor de 260 W, até 25 km com duas baterias e ficha técnica disponível. Preço sob consulta.',
    publishedAt: null, updatedAt: null
  },
  {
    id: 'raider-s4', slug: 'raider-s4', status: 'published', featured: false,
    brand: null, model: 'Raider S4', name: 'Scooter elétrica Raider S4', categoryId: 'urban', subcategory: 'scooters-eletricas',
    shortDescription: 'Scooter elétrica Raider S4 com top case e opção de segunda bateria de lítio.',
    description: 'O cartaz comercial Luzion fornecido apresenta a Raider S4 com autonomia indicada de 50 a 90 km, alarme, segunda chave, top case, travão de disco e entrada USB. A bateria adicional de lítio é opcional. Confirme a configuração e a autonomia correspondentes antes da compra.',
    mainImage: '/assets/E-scooters/E-scooter.png', images: [
      { src: '/assets/E-scooters/E-scooter.png', alt: 'Scooter elétrica Raider S4 branca com top case, vista de frente' },
      { src: '/assets/E-scooters/E-scooter na estrada.png', alt: 'Scooter elétrica Raider S4 branca em circulação' }
    ],
    mediaNote: 'Imagens de apresentação da Raider S4. Confirme a configuração e o equipamento disponíveis com a equipa.',
    commercialNote: 'Dados e preço indicados no cartaz comercial fornecido pela Luzion. Autonomia, IVA e condições finais a confirmar.',
    videoUrl: null, price: { amount: 1400, currency: 'EUR', mode: 'fixed', vatIncluded: null }, stockStatus: null, availability: null,
    specs: { range: '50 a 90 km (indicação comercial)' },
    keyFeatures: ['Alarme e segunda chave', 'Top case incluído', 'Travão de disco e entrada USB', 'Possibilidade de acrescentar segunda bateria de lítio'],
    applications: ['Deslocações urbanas'], documentation: [], warranty: null,
    safety: 'A velocidade máxima, a potência, a homologação e os requisitos de condução não constam do cartaz fornecido. Confirme estes dados antes de circular.',
    variants: [], relatedProducts: [], seoTitle: 'Scooter elétrica Raider S4 | Luzion',
    seoDescription: 'Conheça a Raider S4: autonomia indicada de 50 a 90 km, top case incluído e preço anunciado de 1.400 €. Confirme a configuração com a Luzion.',
    publishedAt: null, updatedAt: null
  },
  {
    id: 'luzion-jiaji-l6e', slug: 'luzion-jiaji-l6e', status: 'draft', featured: false,
    brand: 'Luzion', model: 'JIAJI L6E', name: 'Luzion JIAJI L6E', categoryId: 'urban', subcategory: 'microcarros',
    shortDescription: 'Microcarro elétrico JIAJI L6E com motor de 3000 W e bateria de chumbo-ácido.',
    description: 'A ficha técnica JIAJI L6E indica velocidade limitada a 45 km/h e autonomia de 70 a 100 km. As duas configurações de dimensões e o equipamento fornecido devem ser confirmados com a equipa antes da publicação.',
    mainImage: null, images: [], videoUrl: null,
    price: { amount: 7995, currency: 'EUR', mode: 'from', vatIncluded: null },
    stockStatus: null, availability: null,
    specs: { motorPower: '3000 W', batteryCapacity: '5 baterias de chumbo-ácido de 12 V / 100 Ah', range: '70–100 km (ficha técnica)', maxSpeed: '45 km/h', wheelbase: '1540 mm', weightWithoutBatteries: '282 kg', weightWithBatteries: '357 kg', brakes: 'Hidráulicos, discos dianteiros e traseiros' },
    keyFeatures: ['Câmara de marcha-atrás', 'Vidros elétricos', 'Cinto de segurança'], applications: ['Deslocações urbanas'],
    documentation: [{ url: '/assets/manuais/FICHA TECNICA LUZION JIA JI.pdf', label: 'Ficha técnica JIAJI L6E' }],
    warranty: null, safety: 'Confirmar a homologação, os lugares autorizados e os requisitos de condução para a versão comercializada.',
    variants: [], relatedProducts: [], seoTitle: 'Luzion JIAJI L6E | Mobilidade Urbana',
    seoDescription: 'Ficha técnica do JIAJI L6E: motor de 3000 W, autonomia indicada de 70 a 100 km e bateria de chumbo-ácido.', publishedAt: null, updatedAt: null
  },
  {
    id: 'vespy', slug: 'vespy', status: 'published', featured: false,
    brand: null, model: 'Vespy', name: 'Scooter elétrica Vespy', categoryId: 'urban', subcategory: 'scooters-eletricas',
    shortDescription: 'Scooter elétrica Vespy com autonomia indicada de 50 km e top case incluído.',
    description: 'O cartaz comercial Luzion apresenta a Vespy com autonomia indicada de 50 km, alarme, segunda chave, top case, travão de disco e entrada USB. Confirme a versão, as condições de utilização e o equipamento antes da compra.',
    mainImage: '/assets/E-scooters/cartaz-vespy-raider.png', images: [
      { src: '/assets/E-scooters/cartaz-vespy-raider.png', alt: 'Cartaz comercial Luzion com a Vespy à esquerda e a Raider S4 à direita' }
    ],
    mediaNote: 'O cartaz comercial mostra a Vespy à esquerda. A fotografia individual deste modelo ainda não foi fornecida.',
    commercialNote: 'Dados e preço indicados no cartaz comercial fornecido pela Luzion. Autonomia, IVA e condições finais a confirmar.',
    videoUrl: null,
    price: { amount: 1200, currency: 'EUR', mode: 'fixed', vatIncluded: null }, stockStatus: null, availability: null,
    specs: { range: '50 km (indicação comercial)' },
    keyFeatures: ['Alarme e segunda chave', 'Top case incluído', 'Travão de disco e entrada USB'],
    applications: ['Deslocações urbanas'], documentation: [], warranty: null,
    safety: 'A velocidade máxima, a potência, a bateria, a homologação e os requisitos de condução não constam do cartaz fornecido. Confirme estes dados antes de circular.',
    variants: [], relatedProducts: ['raider-s4'],
    seoTitle: 'Scooter elétrica Vespy | Luzion',
    seoDescription: 'Conheça a Vespy: autonomia comercial indicada de 50 km, top case incluído e preço anunciado de 1.200 €. Confirme a configuração com a Luzion.',
    publishedAt: null, updatedAt: null
  },
  {
    id: 'luzion-tres-rodas', slug: 'luzion-tres-rodas', status: 'published', featured: false,
    brand: 'Luzion', manufacturer: 'Taizhou Xiangyuan New Energy Technology Co., Ltd.', model: 'AERA-SQ3', name: 'Microcarro Luzion AERA-SQ3 de três rodas', categoryId: 'urban',
    subcategory: 'veiculos-tres-rodas', additionalSubcategories: ['microcarros'],
    sourceUrl: 'https://www.xiangyuan.top/products/eec-electric-tricycle_h93n',
    shortDescription: 'Microcarro de três rodas AERA-SQ3. Consulte as configurações indicadas pelo fabricante e confirme a versão disponível.',
    description: 'O catálogo da Taizhou Xiangyuan identifica este microcarro de três rodas como AERA-SQ3. A ficha do fabricante apresenta alternativas de motor, bateria, dimensões, velocidade e autonomia. Esses valores descrevem a gama, não uma configuração Luzion já confirmada. Peça a ficha da unidade proposta, homologação, preço e disponibilidade à nossa equipa.',
    mainImage: '/assets/manufacturer/xiangyuan/aera-sq3-blue-front.png', images: [
      { src: '/assets/manufacturer/xiangyuan/aera-sq3-blue-front.png', alt: 'Microcarro AERA-SQ3 azul e branco visto de frente e de lado' },
      { src: '/assets/manufacturer/xiangyuan/aera-sq3-blue-side.png', alt: 'Microcarro AERA-SQ3 azul e branco visto do lado oposto' },
      { src: '/assets/manufacturer/xiangyuan/aera-sq3-green-front.png', alt: 'Microcarro AERA-SQ3 verde e branco visto de frente e de lado' },
      { src: '/assets/manufacturer/xiangyuan/aera-sq3-green-rear.png', alt: 'Microcarro AERA-SQ3 verde e branco visto de trás' }
    ],
    mediaNote: 'Fotografias do catálogo do fabricante; as cores e a configuração disponíveis na Luzion podem ser diferentes.',
    videoUrl: null, price: null, stockStatus: null, availability: null,
    specs: { wheelCount: '3 rodas', seating: '2 lugares (catálogo do fabricante)', wheelbase: '1620 mm (catálogo do fabricante)', dimensions: '2260 × 1000 × 1510 mm ou 2310 × 1100 × 1540 mm (fabricante)', motorPower: '1500 W ou 2000 W na versão EEC (fabricante)', batteryCapacity: '60 V; 58 ou 80 Ah, chumbo-ácido ou lítio (fabricante)', maxSpeed: '25 ou 45 km/h, conforme a versão (fabricante)', range: 'Até 80 ou 110 km, conforme a configuração (fabricante)', brakes: 'Discos hidráulicos dianteiro e traseiros (fabricante)' },
    keyFeatures: ['Cabina compacta de três rodas', 'Opções de bateria e motorização no catálogo do fabricante'], applications: ['Deslocações urbanas'], documentation: [],
    warranty: null, safety: 'A configuração vendida pela Luzion, a homologação, os requisitos de condução e as condições reais de autonomia ainda não foram confirmados. Solicite a ficha da unidade antes de circular.',
    variants: [], relatedProducts: ['luzion-microcarro-eletrico'],
    enquiryType: 'produto', enquiryLabel: 'Pedir informações',
    seoTitle: 'Microcarro de três rodas AERA-SQ3 | Luzion',
    seoDescription: 'Conheça o AERA-SQ3 de três rodas com imagens e configurações do fabricante. Preço e versão disponíveis na Luzion sob consulta.',
    publishedAt: null, updatedAt: null
  },
  xiangyuanVehicle({
    slug: 'xiangyuan-sx-sq4', model: 'SX-SQ4', name: 'Mini carro elétrico SX-SQ4', subcategory: 'microcarros', sourceUrl: 'https://www.xiangyuan.top/products/eec-electric-mini-car',
    shortDescription: 'Mini carro de quatro rodas SX-SQ4 da gama Xiangyuan. Versão e preço Luzion sob consulta.',
    description: 'O catálogo do fabricante identifica esta versão como SX-SQ4 e apresenta diferentes medidas, motores e baterias. A correspondência com o JJ2000DBP vendido pela Luzion não está confirmada; as duas fichas são mantidas separadas. Peça a configuração concreta e a documentação de homologação antes da compra.',
    images: [
      { src: '/assets/manufacturer/xiangyuan/sx-sq4-blue-front.png', alt: 'Mini carro SX-SQ4 azul e branco visto de frente e de lado' },
      { src: '/assets/manufacturer/xiangyuan/sx-sq4-blue-side.png', alt: 'Mini carro SX-SQ4 azul e branco visto do lado oposto' }
    ],
    specs: { wheelCount: '4 rodas', seating: '2 lugares (catálogo do fabricante)', dimensions: '2300 × 1000 × 1495 mm ou 2310 × 1100 × 1540 mm (fabricante)', wheelbase: '1540 mm (fabricante)', motorPower: '1500 W ou 2000 W na versão EEC (fabricante)', batteryCapacity: '60 V; 58 ou 80 Ah, chumbo-ácido ou lítio (fabricante)', maxSpeed: '25 ou 45 km/h, conforme a versão (fabricante)', range: 'Até 80 ou 110 km, conforme a configuração (fabricante)' },
    keyFeatures: ['Cabina compacta de quatro rodas', 'Opções de bateria e motorização no catálogo do fabricante'], applications: ['Deslocações urbanas'],
    safety: 'A equivalência ao JJ2000DBP, a configuração Luzion, a homologação e os requisitos de condução carecem de confirmação.',
    seoDescription: 'Veja o mini carro SX-SQ4 da Xiangyuan, com imagens e opções técnicas do fabricante. Preço e configuração Luzion sob consulta.'
  }),
  xiangyuanVehicle({
    slug: 'xiangyuan-sq3-pickup', model: 'AERA-SQ3-Pickup Truck', name: 'Veículo de carga AERA-SQ3 Pickup', subcategory: 'veiculos-comerciais', additionalSubcategories: ['veiculos-tres-rodas'], sourceUrl: 'https://www.xiangyuan.top/products/eec-electric-sq3-pickup-truck',
    shortDescription: 'Pickup elétrico compacto de três rodas da gama Xiangyuan. Preço e configuração sob consulta.',
    description: 'AERA-SQ3 Pickup é uma configuração de carga compacta com três rodas. A ficha do fabricante apresenta alternativas de potência, bateria, velocidade e autonomia. As características da unidade proposta pela Luzion, a capacidade de carga e a homologação devem ser confirmadas antes da encomenda.',
    images: [
      { src: '/assets/manufacturer/xiangyuan/sq3-pickup-1200.jpg', alt: 'Pickup AERA-SQ3 branca de três rodas, vista lateral dianteira' },
      { src: '/assets/manufacturer/xiangyuan/sq3-pickup-side-1200.jpg', alt: 'Pickup AERA-SQ3 de três rodas em outra perspetiva' }
    ],
    specs: { wheelCount: '3 rodas', dimensions: '3000 × 1100 × 1540 mm (fabricante)', wheelbase: '1540 mm (fabricante)', seating: '2 lugares (fabricante)', motorPower: '3, 5 ou 7 kW, conforme a versão (fabricante)', batteryCapacity: '60 V; 100 ou 200 Ah, LiFePO4 (fabricante)', maxSpeed: '25 ou 45 km/h, conforme a versão (fabricante)', range: '100 a 180 km, conforme a configuração (fabricante)', curbWeight: '320 kg (fabricante)' },
    keyFeatures: ['Caixa de carga aberta', 'Três rodas'], applications: ['Transporte interno', 'Operações de manutenção'],
    safety: 'Capacidade de carga, homologação, requisitos de condução e versão Luzion por confirmar. Não utilize os valores máximos do catálogo como garantia de desempenho.',
    seoDescription: 'Conheça o veículo de carga de três rodas AERA-SQ3 Pickup da Xiangyuan. Fotografias, opções técnicas e proposta Luzion sob consulta.'
  }),
  xiangyuanVehicle({
    slug: 'xiangyuan-sq4-pickup', model: 'AERA-SQ4-Pickup Truck', name: 'Veículo de carga AERA-SQ4 Pickup', subcategory: 'veiculos-comerciais', sourceUrl: 'https://www.xiangyuan.top/products/eec-electric-sq4-pickup-truck',
    shortDescription: 'Pickup elétrico compacto de quatro rodas da gama Xiangyuan. Preço e configuração sob consulta.',
    description: 'AERA-SQ4 Pickup apresenta uma caixa de carga aberta e quatro rodas. A tabela do fabricante indica várias opções de motor e bateria; confirme com a Luzion a configuração encomendada, a capacidade de carga e a homologação.',
    images: [
      { src: '/assets/manufacturer/xiangyuan/sq4-pickup-front-1200.jpg', alt: 'Pickup AERA-SQ4 branca de quatro rodas, vista lateral dianteira' },
      { src: '/assets/manufacturer/xiangyuan/sq4-pickup-side-1200.jpg', alt: 'Pickup AERA-SQ4 de quatro rodas em outra perspetiva' }
    ],
    specs: { wheelCount: '4 rodas', dimensions: '3000 × 1100 × 1540 mm (fabricante)', wheelbase: '1540 mm (fabricante)', seating: '2 lugares (fabricante)', motorPower: '3, 5 ou 7 kW, conforme a versão (fabricante)', batteryCapacity: '60 V; 100 ou 200 Ah, LiFePO4 (fabricante)', maxSpeed: '25 ou 45 km/h, conforme a versão (fabricante)', range: '100 a 180 km, conforme a configuração (fabricante)', curbWeight: '320 kg (fabricante)' },
    keyFeatures: ['Caixa de carga aberta', 'Quatro rodas'], applications: ['Transporte interno', 'Operações de manutenção'],
    safety: 'Capacidade de carga, homologação, requisitos de condução e versão Luzion por confirmar. Não utilize os valores máximos do catálogo como garantia de desempenho.',
    seoDescription: 'Conheça o veículo de carga de quatro rodas AERA-SQ4 Pickup da Xiangyuan. Fotografias, opções técnicas e proposta Luzion sob consulta.'
  }),
  xiangyuanVehicle({
    slug: 'xiangyuan-sq4-cargo-box', model: 'AERA-SQ4-Cargo With Box', name: 'Veículo de carga AERA-SQ4 com caixa', subcategory: 'veiculos-comerciais', sourceUrl: 'https://www.xiangyuan.top/products/eec-electric-cargo-with-box',
    shortDescription: 'Veículo elétrico compacto de quatro rodas com caixa fechada. Configuração e preço sob consulta.',
    description: 'O AERA-SQ4 Cargo With Box combina uma cabina compacta com caixa de carga fechada. A ficha do fabricante descreve opções de bateria e motor, sem confirmar a versão fornecida pela Luzion. Solicite a capacidade de carga, dimensões úteis da caixa, homologação e proposta comercial.',
    images: [
      { src: '/assets/manufacturer/xiangyuan/sq4-cargo-front-1200.jpg', alt: 'Veículo AERA-SQ4 com caixa de carga fechada visto de frente e de lado' },
      { src: '/assets/manufacturer/xiangyuan/sq4-cargo-side-1200.jpg', alt: 'Veículo AERA-SQ4 com caixa de carga fechada visto do lado oposto' }
    ],
    specs: { wheelCount: '4 rodas', dimensions: '3000 × 1100 × 1540 mm (fabricante)', cargoBoxDimensions: '1140 × 1100 × 920 mm (fabricante)', wheelbase: '1540 mm (fabricante)', seating: '2 lugares (fabricante)', motorPower: '3, 5 ou 7 kW, conforme a versão (fabricante)', batteryCapacity: '60 V; 100 ou 200 Ah, LiFePO4 (fabricante)', maxSpeed: '25 ou 45 km/h, conforme a versão (fabricante)', range: '100 a 180 km, conforme a configuração (fabricante)', curbWeight: '360 kg (fabricante)' },
    keyFeatures: ['Caixa de carga fechada', 'Quatro rodas'], applications: ['Transporte interno', 'Distribuição em percursos curtos'],
    safety: 'Capacidade de carga, homologação, requisitos de condução e versão Luzion por confirmar. Consulte as condições de utilização antes da compra.',
    seoDescription: 'Conheça o AERA-SQ4 com caixa de carga fechada. Fotografias do fabricante, opções técnicas e proposta Luzion sob consulta.'
  }),
  xiangyuanVehicle({
    slug: 'xiangyuan-triciclo-lazer', model: 'AERA-Tricycle-Leisure', name: 'Triciclo elétrico AERA Leisure', subcategory: 'veiculos-tres-rodas', sourceUrl: 'https://www.xiangyuan.top/products/eec-electric-tricycle-leisure',
    shortDescription: 'Triciclo elétrico de lazer com três rodas. Preço e configuração Luzion sob consulta.',
    description: 'O AERA Tricycle Leisure é distinto do microcarro AERA-SQ3 de cabina rígida: as fotografias do fabricante mostram uma cobertura lateral flexível. A tabela apresenta várias opções de motor, bateria e dimensões. Peça informações sobre a versão disponível, a utilização prevista e a homologação.',
    images: [
      { src: '/assets/manufacturer/xiangyuan/tricycle-leisure-front-1200.jpg', alt: 'Triciclo AERA Leisure azul com cobertura lateral flexível visto de lado' },
      { src: '/assets/manufacturer/xiangyuan/tricycle-leisure-side-1200.jpg', alt: 'Triciclo AERA Leisure azul visto noutra perspetiva' }
    ],
    specs: { wheelCount: '3 rodas', dimensions: '2260 × 1000 × 1510 mm ou 2310 × 1100 × 1540 mm (fabricante)', wheelbase: '1620 mm (fabricante)', seating: '2 lugares (fabricante)', motorPower: '1500 W ou 2000 W na versão EEC (fabricante)', batteryCapacity: '60 V; 58 ou 80 Ah, chumbo-ácido ou lítio (fabricante)', maxSpeed: '25 ou 45 km/h, conforme a versão (fabricante)', range: 'Até 80 ou 110 km, conforme a configuração (fabricante)' },
    keyFeatures: ['Cobertura lateral flexível nas fotografias do fabricante', 'Três rodas'], applications: ['Deslocações em percursos curtos'],
    safety: 'A versão, a homologação e os requisitos de condução devem ser confirmados. As opções da ficha do fabricante não descrevem uma unidade Luzion já definida.',
    seoDescription: 'Veja o triciclo elétrico AERA Leisure de três rodas, com fotografias e opções técnicas do fabricante. Preço Luzion sob consulta.'
  })
].map(withStudioCover);

export const publishedProducts = products.filter(product => product.status === 'published');

export const specificationLabels = {
  urban: { manufacturer: 'Fabricante', propulsion: 'Propulsão', motorPower: 'Potência do motor', batteryCapacity: 'Bateria', range: 'Autonomia', maxSpeed: 'Velocidade máxima', chargingTime: 'Tempo de carregamento', dimensions: 'Dimensões', cargoBoxDimensions: 'Dimensões da caixa de carga', seating: 'Lugares', wheelCount: 'Número de rodas', wheelbase: 'Distância entre eixos', curbWeight: 'Peso em vazio', weightWithoutBatteries: 'Peso sem baterias', weightWithBatteries: 'Peso com baterias', wheelSize: 'Pneus', charger: 'Carregador', brakes: 'Travagem', homologation: 'Homologação', licence: 'Carta de condução', colours: 'Cores' },
  garden: { motorType: 'Motor', power: 'Potência', cuttingWidth: 'Largura de corte', cuttingHeight: 'Altura de corte', travelSpeed: 'Velocidade de deslocação', bladeType: 'Tipo de lâmina', slope: 'Inclinação de trabalho', remoteRange: 'Alcance do comando', productivity: 'Área de corte por hora', driveSystem: 'Tração', weight: 'Peso', dimensions: 'Dimensões', fuelOrBattery: 'Alimentação', emergencyStop: 'Paragem de emergência' },
  machinery: { operatingWeight: 'Peso operacional', enginePower: 'Potência do motor', bucketCapacity: 'Capacidade do balde', diggingDepth: 'Profundidade de escavação', reach: 'Alcance', hydraulics: 'Sistema hidráulico', dimensions: 'Dimensões de transporte', attachments: 'Acessórios', fuelType: 'Combustível' },
  assisted: { userWeight: 'Peso máximo do utilizador', dimensions: 'Dimensões', foldedDimensions: 'Dimensões dobrada', seatDimensions: 'Dimensões do assento', motorPower: 'Potência do motor', controllerCurrent: 'Corrente do controlador', batteryCapacity: 'Bateria', range: 'Autonomia', maxSpeed: 'Velocidade máxima', wheelSize: 'Rodas', turningRadius: 'Raio de viragem', productWeight: 'Peso do produto', folding: 'Dobrável', transport: 'Transporte', safetyFeatures: 'Segurança', conformity: 'Conformidade' }
};

export function getCategory(idOrSlug) { return categories.find(category => category.id === idOrSlug || category.slug === idOrSlug); }
export function getProduct(slug) { return publishedProducts.find(product => product.slug === slug); }
