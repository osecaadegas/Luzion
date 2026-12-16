export const supplierPhotoDirectories = [
  '/assets/manufacturer/xiangyuan',
  '/assets/configurador-xiangyuan/amostras-fabricante'
];

export function isSupplierPhoto(value) {
  if (typeof value !== 'string' || !value.startsWith('/')) return false;
  try {
    const path = decodeURIComponent(value.split(/[?#]/, 1)[0]).toLowerCase().replace(/\/+/g, '/');
    return supplierPhotoDirectories.some(directory => path === directory || path.startsWith(directory + '/'));
  } catch {
    return false;
  }
}
