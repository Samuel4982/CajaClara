export const groupLabel = 'GRUPO 06';


const rules = {
  receipt: '<path d="M6 3h12v18l-2-1.5L14 21l-2-1.5L10 21l-2-1.5L6 21Z"/><path d="M9 8h6m-6 4h6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  back: '<path d="m14 6-6 6 6 6"/>',
  forward: '<path d="m10 6 6 6-6 6"/>',
  check: '<path d="m5 12 5 5L19 7"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  camera: '<path d="M3 8h4l2-3h6l2 3h4v11H3Z"/><circle cx="12" cy="13" r="3"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 4v3"/>',
  eye: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/>',
  eyeOff: '<path d="m3 3 18 18M10 6.3c.6-.2 1.3-.3 2-.3 6 0 10 6 10 6a16 16 0 0 1-3.2 3.4m-2.9 1.8c-1.2.5-2.5.8-3.9.8-6 0-10-6-10-6a16 16 0 0 1 4.7-4.4m3.6 2.7a2.5 2.5 0 0 0 3.5 3.5"/>',
  install: '<path d="M12 3v11m-4-4 4 4 4-4M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/>'
};
export const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${rules[name]}</svg>`;
export const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));
export const currency = (cents) => 'S/ ' + (Number(cents) / 100).toLocaleString('en-US', {
  minimumFractionDigits: 2, maximumFractionDigits: 2
});
export const getDay = (date = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima', dateStyle: 'short' }).format(date);
export const registrationTime = (timestamp) => new Date(timestamp).toLocaleTimeString('es-PE', {
  timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hour12: false
});
export const proposedCode = (id) => 'CC-' + id.replaceAll('-', '').slice(0, 12).toUpperCase();
export const receiptName = (item) => item.number || item.code || item.provider;


export const periodLabel = (month) => {
  const value = new Date(month + '-15T12:00:00Z').toLocaleDateString('es-PE', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return value[0].toUpperCase() + value.slice(1);
};
