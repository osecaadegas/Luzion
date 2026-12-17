import { defineConfig } from 'vite';
import { readdirSync } from 'node:fs';

// Mantém também os módulos com URL próprio para separadores abertos antes do deploy.
const modules = readdirSync('cms').filter(name => /^admin\..+\.mjs$/.test(name));
export default defineConfig({
  base: '/admin/',
  publicDir: false,
  envDir: false, // configuração pública vem exclusivamente de /admin/config.json
  build: {
    target: 'es2022',
    outDir: '.vercel-static/admin',
    emptyOutDir: true,
    cssCodeSplit: false,
    rolldownOptions: {
      input: { admin: 'src/main.js', ...Object.fromEntries(modules.map(file => [file, 'cms/' + file])) },
      preserveEntrySignatures: 'strict',
      output: {
        entryFileNames: chunk => chunk.name === 'admin' ? 'admin.js' : '[name]',
        chunkFileNames: 'chunks/[name]-[hash].js',
        assetFileNames: asset => asset.names.some(name => name.endsWith('.css')) ? 'admin.css' : 'chunks/[name]-[hash][extname]'
      }
    }
  }
});
