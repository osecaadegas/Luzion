// Transcribed from the YC20 supplier sheet supplied by Luzion, 20 December 2026.
export const yc20Labels={
  packagingWeight:'Peso embalado',packagingDimensions:'Dimensões da embalagem (C × L × A)',
  bucketCapacity:'Capacidade do balde',bucketWidth:'Largura do balde',boomLength:'Comprimento da lança',stickLength:'Comprimento do braço',
  gradeability:'Capacidade de subida indicada',engine:'Motor',enginePower:'Potência do motor',theoreticalFuelConsumption:'Consumo teórico de combustível',
  diggingDepth:'Profundidade máxima de escavação',diggingHeight:'Altura máxima de escavação',unloadingHeight:'Altura máxima de descarga',
  chassisWidth:'Largura do chassis',trackShoeWidth:'Largura da sapata do rasto',trackGroundLength:'Comprimento de contacto do rasto com o solo',
  travelSpeed:'Velocidade de deslocação',hydraulics:'Bomba hidráulica',controls:'Comandos',rotationAngle:'Ângulo de rotação'
};
export const yc20Specs={packagingWeight:'1 400 kg',packagingDimensions:'3 060 × 1 230 × 1 600 mm',bucketCapacity:'0,03 m³',bucketWidth:'430 mm',
  boomLength:'1 500 mm',stickLength:'950 mm',gradeability:'35°',engine:'Kubota D722',enginePower:'14 HP',theoreticalFuelConsumption:'1,1–1,3 L/h',
  diggingDepth:'2 000 mm',diggingHeight:'3 000 mm',unloadingHeight:'2 000 mm',chassisWidth:'1 130 mm',trackShoeWidth:'180 mm',trackGroundLength:'1 200 mm',
  travelSpeed:'3 km/h',hydraulics:'Bomba de engrenagem dupla',controls:'Pilotados',rotationAngle:'360°'};
export const yc20Videos=[
  {src:'/assets/products/yc20/apresentacao-1.mp4',poster:'/assets/products/yc20/apresentacao-1.jpg',title:'YC20 — apresentação 1',description:'Vídeo de apresentação fornecido pela Luzion.',duration:37.8},
  {src:'/assets/products/yc20/apresentacao-2.mp4',poster:'/assets/products/yc20/apresentacao-2.jpg',title:'YC20 — apresentação 2',description:'Vídeo de apresentação fornecido pela Luzion.',duration:70.5}
];
export const yc20Data={
  shortDescription:'Mini escavadora hidráulica YC20 com motor Kubota D722 de 14 HP, rotação de 360° e profundidade de escavação até 2 000 mm.',
  description:'Equipamento compacto de rastos para escavação, construção e manutenção. A ficha do fornecedor indica balde de 0,03 m³, comandos pilotados e bomba hidráulica de engrenagem dupla. Confirme a configuração, os acessórios, a disponibilidade e as condições da proposta com a Luzion.',
  specs:yc20Specs,specLabels:yc20Labels,videos:yc20Videos,
  summarySpecKeys:['engine','enginePower','diggingDepth','bucketCapacity'],
  mainImage:'/assets/products/yc20/yc20-sem-fundo.png',
  images:[{src:'/assets/products/yc20/yc20-sem-fundo.png',alt:'Mini escavadora hidráulica YC20 verde, com rastos e cobertura do operador',fit:'contain'}],
  additionalSubcategories:['escavadoras'],
  keyFeatures:['Motor Kubota D722 de 14 HP','Balde de 0,03 m³','Rotação de 360°','Comandos pilotados'],
  applications:['Construção civil','Escavação e manutenção de terrenos','Trabalhos em espaços compactos'],
  documentation:[{url:'/assets/products/yc20/ficha-tecnica-yc20.png',label:'Ficha técnica YC20 fornecida pelo fabricante'}],
  safety:'Dados da ficha do fornecedor. Os 1 400 kg e as dimensões indicadas referem-se à embalagem, não ao peso operacional nem às dimensões da máquina em trabalho. O consumo é teórico e varia com a utilização. Confirme a configuração e as condições de segurança antes da compra.',
  enquiryType:'orcamento',enquiryLabel:'Pedir proposta',seoTitle:'Mini escavadora hidráulica YC20 — Kubota D722 | Luzion',
  seoDescription:'Conheça a mini escavadora hidráulica YC20: motor Kubota D722 de 14 HP, balde de 0,03 m³, rotação de 360° e dois vídeos de apresentação. Peça proposta à Luzion.'
};
export const yc20Product={...yc20Data,id:'retroescavadora',slug:'retroescavadora',name:'Mini escavadora hidráulica YC20',model:'YC20',categoryId:'machinery',subcategory:'retroescavadoras',
  status:'published',featured:false,price:{mode:'request'},variants:[],colours:[],videoUrl:null,warranty:null,financing:null};
