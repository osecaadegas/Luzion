import {build} from 'vite';
import tailwind from '@tailwindcss/vite';
await build({configFile:false,publicDir:false,plugins:[tailwind()],build:{
  outDir:'assets/site/catalogue-dist',cssCodeSplit:false,
  rolldownOptions:{input:'src/catalogue.jsx',output:{entryFileNames:'catalogue.js',assetFileNames:'catalogue.[ext]'}}
}});
