const streetAddress = 'Rua 1º de Janeiro, n.º 2';
const postalArea = '4700-112 Ferreiros, Braga';

export const business = {
  name: 'Luzion Import, Lda.',
  brand: 'Luzion',
  strapline: 'Mobilidade, Tecnologia e Soluções.',
  domain: 'https://luzion.pt',
  streetAddress,
  postalArea,
  address: `${streetAddress}, ${postalArea}`,
  mapCoordinates: '41.5350596,-8.440873',
  hours: 'Segunda a sexta-feira, das 10h às 19h',
  phone: '+351 924 698 832',
  phoneHref: '+351924698832',
  email: 'contato@luzion.pt'
};

export const mainRoutes = [
  ['/', 'Início'], ['/produtos/', 'Produtos'], ['/empresas/', 'Empresas'],
  ['/sobre-nos/', 'Sobre nós'], ['/assistencia/', 'Assistência'], ['/contactos/', 'Contactos']
];
