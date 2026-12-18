const streetAddress = 'Rua 1º de Janeiro, n.º 2';
const postalCode = '4700-112';
const locality = 'Braga';
const postalArea = `${postalCode} Ferreiros, ${locality}`;

export const supportAssistantName = 'Marta';

export const supportAssistantName = 'Marta';

export const business = {
  name: 'Luzion Import, Lda.',
  brand: 'Luzion',
  strapline: 'Mobilidade, Tecnologia e Soluções.',
  domain: 'https://luzion.pt',
  streetAddress,
  postalArea,
  postalCode,
  locality,
  address: `${streetAddress}, ${postalArea}`,
  mapCoordinates: '41.5350596,-8.440873',
  hours: 'Segunda a sexta-feira, das 08h às 19h',
  openingHours: { dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], opens: '08:00', closes: '19:00' },
  phone: '+351 924 698 832',
  phoneHref: '+351924698832',
  email: 'contato@luzion.pt',
  socialLinks: [
    { label: 'WhatsApp', url: 'https://wa.me/351924698832' },
    { label: 'Instagram', url: 'https://www.instagram.com/luzion.pt/' },
    { label: 'Facebook', url: 'https://www.facebook.com/luzion.pt' },
    { label: 'TikTok', url: 'https://www.tiktok.com/@luzionimport' }
  ]
};

export const mainRoutes = [
  ['/', 'Início'], ['/produtos/', 'Produtos'], ['/empresas/', 'Empresas'],
  ['/sobre-nos/', 'Sobre nós'], ['/assistencia/', 'Assistência'], ['/contactos/', 'Contactos']
];
