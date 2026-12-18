import {build} from 'vite';
import tailwind from '@tailwindcss/vite';
await build({configFile:false,publicDir:false,plugins:[tailwind()],build:{
  outDir:'assets/site/finance-dist',cssCodeSplit:false,
  rolldownOptions:{input:'src/finance.jsx',output:{entryFileNames:'finance.js',assetFileNames:'finance.[ext]'}}
}});
