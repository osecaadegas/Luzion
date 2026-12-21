import { productIdentity } from './product-identity.mjs';

export const isRefrigeratedCargo = slug => productIdentity(slug) === 'xiangyuan-sq4-cargo-box';
// Keep the numbering and filenames of the supplied refrigerated Cargo photo series.
export const cargoColours = [
  {
    "id": "1",
    "label": "Branco Glaciar",
    "hex": "#e9edf0",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/01_Branco_Glaciar.jpg"
  },
  {
    "id": "2",
    "label": "Azul Luzion",
    "hex": "#3985bd",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/02_Azul_Luzion.jpg"
  },
  {
    "id": "3",
    "label": "Vermelho Rubi",
    "hex": "#a82038",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/03_Vermelho_Rubi.jpg"
  },
  {
    "id": "4",
    "label": "Amarelo Sol",
    "hex": "#ebc735",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/04_Amarelo_Sol.jpg"
  },
  {
    "id": "5",
    "label": "Verde Menta",
    "hex": "#91c9b2",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/05_Verde_Menta.jpg"
  },
  {
    "id": "6",
    "label": "Preto Obsidiana",
    "hex": "#23262b",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/06_Preto_Obsidiana.jpg"
  },
  {
    "id": "7",
    "label": "Cinza Prata",
    "hex": "#adb4ba",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/07_Cinza_Prata.jpg"
  },
  {
    "id": "8",
    "label": "Rosa Morandi",
    "hex": "#cfaeb6",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/08_Rosa_Morandi.jpg"
  },
  {
    "id": "9",
    "label": "Laranja Cítrico",
    "hex": "#e17c2d",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/09_Laranja_Citrico.jpg"
  },
  {
    "id": "10",
    "label": "Azul Elétrico",
    "hex": "#2675cc",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/10_Azul_Eletrico.jpg"
  },
  {
    "id": "11",
    "label": "Champanhe",
    "hex": "#ccba9c",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/11_Champanhe.jpg"
  },
  {
    "id": "12",
    "label": "Roxo Violeta",
    "hex": "#80529b",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/12_Roxo_Violeta.jpg"
  },
  {
    "id": "13",
    "label": "Verde Floresta",
    "hex": "#2d6549",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/13_Verde_Floresta.jpg"
  },
  {
    "id": "14",
    "label": "Castanho Bronze",
    "hex": "#8d6651",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/14_Castanho_Bronze.jpg"
  },
  {
    "id": "15",
    "label": "Turquesa Oceano",
    "hex": "#2c9b9d",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/15_Turquesa_Oceano.jpg"
  },
  {
    "id": "16",
    "label": "Bordeaux Vinho",
    "hex": "#713040",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/16_Bordeaux_Vinho.jpg"
  },
  {
    "id": "17",
    "label": "Cinza Antracite",
    "hex": "#4a5058",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/17_Cinza_Antracite.jpg"
  },
  {
    "id": "18",
    "label": "Azul Celeste",
    "hex": "#9cc9df",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/18_Azul_Celeste.jpg"
  },
  {
    "id": "19",
    "label": "Verde Lima",
    "hex": "#a5c841",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/19_Verde_Lima.jpg"
  },
  {
    "id": "20",
    "label": "Rosa Pastel",
    "hex": "#e6b7c5",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/20_Rosa_Pastel.jpg"
  },
  {
    "id": "21",
    "label": "Champanhe (Lote 3)",
    "hex": "#c6b294",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/21_Champanhe_Lote3.jpg"
  },
  {
    "id": "22",
    "label": "Azul Noite",
    "hex": "#273e61",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/22_Azul_Noite.jpg"
  },
  {
    "id": "23",
    "label": "Vermelho Coral",
    "hex": "#d96559",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/23_Vermelho_Coral.jpg"
  },
  {
    "id": "24",
    "label": "Amarelo Mostarda",
    "hex": "#b99b32",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/24_Amarelo_Mostarda.jpg"
  },
  {
    "id": "25",
    "label": "Verde Oliva",
    "hex": "#73794d",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/25_Verde_Oliva.jpg"
  },
  {
    "id": "26",
    "label": "Azul Ciano",
    "hex": "#2ba6c9",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/26_Azul_Ciano.jpg"
  },
  {
    "id": "27",
    "label": "Terracota",
    "hex": "#ad6950",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/27_Terracota.jpg"
  },
  {
    "id": "28",
    "label": "Roxo Violeta (Lote 3)",
    "hex": "#79539b",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/28_Roxo_Violeta_Lote3.jpg"
  },
  {
    "id": "29",
    "label": "Verde Água",
    "hex": "#91c6bc",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/29_Verde_Agua.jpg"
  },
  {
    "id": "30",
    "label": "Cinza Titânio",
    "hex": "#7e8993",
    "src": "/assets/configurador-xiangyuan/cores-luzion/cargo-refrigerado/30_Cinza_Titanio.jpg"
  }
];
export const cargoPhoto = id => cargoColours.find(colour => colour.id === id)?.src ?? null;
