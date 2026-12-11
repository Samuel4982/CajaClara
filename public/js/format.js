export const groupLabel = 'GRUPO 06';


const rules = {
  receipt: '<path d="M6 3h12v18l-2-1.5L14 21l-2-1.5L10 21l-2-1.5L6 21Z"/><path d="M9 8h6m-6 4h6"/>',
  forward: '<path d="m10 6 6 6-6 6"/>'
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
