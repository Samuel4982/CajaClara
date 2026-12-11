import { getDay } from './format.js';


export const release = document.documentElement.dataset.release;
export const previewClosing = new URLSearchParams(location.search).get('demo') === 'cierre';
const standalone = matchMedia('(display-mode: standalone)');
export const opensAsApp = () => standalone.matches || navigator.standalone === true;


const demoReceipts = {
  'owner:1': [{ provider: 'Abarrotes Central', number: 'B001-000101', amount: 1850, product: 'Aceite y fideos' }],
  'owner:2': [
    { provider: 'Distribuidora Norte', number: 'B001-000201', amount: 2490, product: 'Arroz y azúcar' },
    { provider: 'Abarrotes Central', number: 'B001-000202', amount: 1510, product: 'Galletas y bebidas' }
  ],
  'owner:3': [{ provider: 'Distribuidora Norte', number: 'B001-000301', amount: 2500, product: 'Productos de limpieza' }],
  'helper:1': [{ provider: 'Distribuidora Norte', number: 'B001-000401', amount: 1150, product: 'Abarrotes para la bodega' }]
};
const randomSamples = [
  { provider: 'Mercado San Miguel', product: 'Frutas y verduras' },
  { provider: 'Distribuciones El Sol', product: 'Harina y aceite' },
  { provider: 'Abarrotes La Esquina', product: 'Café y galletas' },
  { provider: 'Comercial Las Palmas', product: 'Jabón y detergente' }
];
let randomDemoReceipts = [];


export const state = {
  user: null, records: [], clients: [], queue: [], usedDemoReceipts: new Set(), screen: 'login', period: getDay().slice(0, 7),
  filter: 'all', chosenClient: null, clientOpen: false, query: '', draft: null, confirmation: null, stream: null,
  syncing: false, offline: !navigator.onLine, install: null, installed: opensAsApp(), sendPreview: null
};


export function monthRecords() {
  const map = new Map(state.records.map((item) => [item.id, item]));
  for (const item of state.queue) {
    if (item.replaces) map.delete(item.replaces);
    map.set(item.id, { ...item, status: 'offline' });
  }
  return [...map.values()].filter((item) => item.issued.startsWith(state.period))
    .sort((a, b) => b.created.localeCompare(a.created));
}


function fixedDemoReceipts() {
  if (!state.user || state.draft?.replaces) return [];
  return demoReceipts[`${state.user.role}:${state.user.business}`] || [];
}

export function renewRandomDemoReceipts() {
  const used = new Set();
  randomDemoReceipts = fixedDemoReceipts().map((_, index) => {
    const previous = randomDemoReceipts[index]?.provider;
    const choices = randomSamples.filter((sample) => sample.provider !== previous && !used.has(sample.provider));
    const sample = choices[Math.floor(Math.random() * choices.length)];
    used.add(sample.provider);
    return {
      ...sample, random: true, amount: 800 + Math.floor(Math.random() * 5200),
      number: 'T001-' + crypto.randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()
    };
  });
}

export function availableDemoReceipts() {
  return fixedDemoReceipts().flatMap((fixed, index) => [fixed, randomDemoReceipts[index]]);
}

export function demoIsUsed(preset) {
  return state.usedDemoReceipts.has(preset.number) || state.queue.some((item) =>
    item.demo_preset === preset.number || (item.number === preset.number && item.provider === preset.provider &&
      item.amount === preset.amount && item.kind === 'compra'));
}
