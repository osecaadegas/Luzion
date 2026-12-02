import { cp, mkdir } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const output = new URL('.vercel-static/', root);
await mkdir(output, { recursive: true });
await cp(new URL('assets/', root), new URL('assets/', output), { recursive: true });
console.log('Assets copied for the Vercel CDN. Page routes are served by the CMS.');
