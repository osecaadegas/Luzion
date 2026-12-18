import './build-catalogue.mjs';
import { cp, mkdir, rm } from 'node:fs/promises';
import { build } from 'vite';
import './build-finance.mjs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isSupplierPhoto, supplierPhotoDirectories } from '../assets/site/supplier-photos.mjs';

const root = new URL('../', import.meta.url);
const output = new URL('.vercel-static/', root);
const sourceRoot = fileURLToPath(root);
const outputRoot = fileURLToPath(output);
await mkdir(output, { recursive: true });
await build();
for (const directory of supplierPhotoDirectories) {
  const legacy = resolve(outputRoot, '.' + directory);
  const inside = relative(outputRoot, legacy);
  if (!inside || isAbsolute(inside) || inside === '..' || inside.startsWith('..' + sep)) {
    throw new Error('Diretório de publicação inválido.');
  }
  await rm(legacy, { recursive: true, force: true });
}
await cp(new URL('assets/', root), new URL('assets/', output), {
  recursive: true,
  filter: source => !isSupplierPhoto('/' + relative(sourceRoot, source).split(sep).join('/'))
});
console.log('Assets copied for the Vercel CDN. Page routes are served by the CMS.');
