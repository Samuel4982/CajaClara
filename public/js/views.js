import { currency, escape, getDay, icon, periodLabel, receiptName, registrationTime } from './format.js';
import { availableDemoReceipts, demoIsUsed, monthRecords, previewClosing, state } from './state.js';


const states = {
  draft: ['Listo', ''], sent: ['Enviado', 'good'], approved: ['Aprobado', 'good'],
  observed: ['Observado', 'bad'], offline: ['Por sincronizar', 'warn']
};


function header(title, back) {
  return `<header class="top">
    ${back ? `<button class="icon-button" data-go="${back}" aria-label="Volver">${icon('back')}</button>` : ''}
    <h1>${escape(title)}</h1>
    ${back ? '' : `<button class="icon-button" data-action="menu" aria-label="Opciones">${icon('more')}</button>`}
  </header>`;
}

function offlineNote() {
  if (state.offline) return '<p class="banner">Sin señal. Puedes guardar fotos y sincronizarlas cuando vuelva la conexión.</p>';
  if (state.queue.length) return `<p class="banner">${state.queue.length} por sincronizar. <button class="link-btn" data-action="sync">Sincronizar ahora</button></p>`;
  return '';
}

function pill(label, tone = '') {
  return `<span class="pill ${tone}">${escape(label)}</span>`;
}

export function itemPill(item) {
  return pill(...states[item.status]);
}

function entry(item, showStatus = true) {
  return `<li><button class="entry" data-record="${escape(item.id)}">
    <span class="tile">${icon('receipt')}</span>
    <span class="entry-copy"><strong>${escape(receiptName(item))}</strong>
    <small>${escape(item.number || item.code ? item.provider : item.issued)}</small>${showStatus ? itemPill(item) : ''}</span>
    <strong class="money">${currency(item.amount)}</strong>
  </button></li>`;
}

function copyTemplate(name) {
  return document.getElementById(name + '-template').content.cloneNode(true);
}

function addHeader(content, title, back) {
  const heading = document.createElement('template');
  heading.innerHTML = header(title, back);
  content.prepend(heading.content);
  return content;
}

function loginView() {
  const content = copyTemplate('login');
  content.querySelector('[data-action="install"]').hidden = state.installed;
  return content;
}

function showReceiptList(content, items, showStatus = true) {
  const list = content.querySelector('.list');
  list.innerHTML = items.map((item) => entry(item, showStatus)).join('');
  list.hidden = !items.length;
  content.querySelector('.empty').hidden = Boolean(items.length);
}

function homeView() {
  const items = monthRecords();
  const pending = items.filter((item) => ['draft', 'offline', 'observed'].includes(item.status)).length;
  const flagged = items.filter((item) => item.status === 'observed').length;
  const today = getDay();
  const preview = previewClosing && state.user.role === 'owner';
  const dueSoon = pending > 0 && state.period === today.slice(0, 7) && (Number(today.slice(8)) >= 26 || preview);
  const content = copyTemplate('home');
  const section = content.querySelector('section');
  let notices = offlineNote();
  if (flagged) {
    const message = flagged === 1 ? 'Tienes un comprobante observado.' : `Tienes ${flagged} comprobantes observados.`;
    notices += `<p class="banner bad">${message}</p>`;
  }
  if (dueSoon) {
    notices += `<p class="banner">${preview ? '<strong>Demostración del recordatorio.</strong> ' : ''}Se acerca el cierre del mes. Revisa tus comprobantes pendientes.</p>`;
  }
  section.insertAdjacentHTML('afterbegin', notices);
  content.querySelector('[data-registered]').textContent = items.length;
  content.querySelector('[data-pending]').textContent = pending;
  content.querySelector('[data-send-only]').hidden = state.user.role !== 'owner';
  showReceiptList(content, items.slice(0, 4), false);
  return addHeader(content, periodLabel(state.period));
}

function listView() {
  const items = monthRecords();
  let visible = items;
  if (state.filter === 'ready') visible = items.filter((item) => item.status === 'draft');
  if (state.filter === 'missing') visible = items.filter((item) => ['observed', 'offline'].includes(item.status));
  const total = items.filter((item) => item.kind === 'compra').reduce((sum, item) => sum + item.amount, 0);
  const content = copyTemplate('list');
  content.querySelector('section').insertAdjacentHTML('afterbegin', offlineNote());
  content.querySelector('input[name="period"]').value = state.period;
  content.querySelector('[data-month-total]').textContent = currency(total);
  const currentFilter = content.querySelector(`[data-filter="${state.filter}"]`);
  currentFilter.classList.add('active');
  currentFilter.setAttribute('aria-pressed', 'true');
  showReceiptList(content, visible);
  const send = content.querySelector('[data-action="send"]');
  send.hidden = state.user.role !== 'owner';
  send.disabled = state.offline || state.queue.length > 0 || !items.some((item) => item.status === 'draft');
  return addHeader(content, 'Mis comprobantes', 'home');
}

function demoReceiptCard(preset) {
  const used = demoIsUsed(preset);
  return `<li>
    <button class="entry demo-receipt" data-demo-receipt="${escape(preset.number)}" ${used ? 'disabled' : ''}>
      <span class="tile">${icon('receipt')}</span>
      <span class="entry-copy"><strong>${escape(preset.provider)}</strong><small>${escape(preset.product)}</small>
        ${used ? pill('Usada') : preset.random ? pill('Boleta aleatoria') : ''}</span>
      <strong class="money">${currency(preset.amount)}</strong>
    </button>
  </li>`;
}

function captureView() {
  const presets = availableDemoReceipts();
  const content = copyTemplate('capture');
  content.querySelector('[data-offline-capture]').hidden = !state.offline;
  if (presets.length) {
    content.querySelector('.camera').classList.add('demo-camera');
    const samples = content.querySelector('.demo-receipts');
    samples.hidden = false;
    samples.querySelector('ul').innerHTML = presets.map(demoReceiptCard).join('');
  }
  return addHeader(content, 'Tomar foto', state.draft?.replaces ? 'list' : 'home');
}

function classifyView() {
  const draft = state.draft;
  const content = copyTemplate('classify');
  const form = content.querySelector('form');
  content.querySelector('img').src = 'data:image/jpeg;base64,' + draft.photo;
  content.querySelector('[data-receipt-code]').textContent = draft.code;
  content.querySelector('[data-capture-time]').textContent = registrationTime(draft.captured_at);
  form.elements.provider.value = draft.provider;
  form.elements.number.value = draft.number;
  form.elements.total.value = draft.total;
  form.elements.issued.value = draft.issued.split('-').reverse().join('/');
  const kind = form.querySelector(`[data-kind="${draft.kind}"]`);
  kind.classList.add('active');
  kind.setAttribute('aria-pressed', 'true');
  if (draft.replaces) {
    form.querySelector('[data-save-receipt]').textContent = 'Enviar corrección';
    form.elements.next.remove();
  }
  return addHeader(content, 'Clasificar', 'capture');
}

function confirmationView() {
  const batch = state.confirmation;
  const content = copyTemplate('confirm');
  const label = batch.count === 1 ? 'comprobante' : 'comprobantes';
  content.querySelector('[data-batch-summary]').textContent = `${batch.count} ${label} de ${periodLabel(batch.period)}`;
  content.querySelector('[data-batch-date]').textContent = new Date(batch.created).toLocaleString('es-PE', { timeZone: 'America/Lima' });
  return addHeader(content, 'Enviar', 'list');
}

export function clientEntry(client, records, desktop) {
  const items = records.filter((item) => item.business === client.id);
  const status = !items.length ? ['No ha enviado', 'bad'] :
    items.every((item) => item.status === 'approved') ? ['Completo', ''] : ['Por revisar', 'warn'];
  const content = `<span class="tile round">${escape(client.name[0])}</span><span class="entry-copy">
    <strong>${escape(client.name)}</strong><small>${items.length ? receiptCount(items.length) : 'Sin envío este mes'}</small>
    ${pill(...status)}</span>`;
  return `<li><button class="entry" data-client="${client.id}"${desktop ? ` aria-current="${state.chosenClient === client.id}"` : ''}>
    ${content}${desktop ? '' : `<span class="client-chevron">${icon('forward')}</span>`}</button></li>`;
}

function receiptCount(count) {
  return count === 1 ? '1 comprobante' : `${count} comprobantes`;
}

function showExport(content, client, items) {
  const link = content.querySelector('[data-export]');
  link.hidden = !items.some((item) => item.status === 'approved');
  if (!link.hidden) link.href = `./api/export/${client.id}/${state.period}`;
}

export function reviewButtons(item) {
  return `<div class="row review-actions">
    <button class="btn outline" data-observe="${escape(item.id)}">Observar</button>
    <button class="btn" data-approve="${escape(item.id)}">Aprobar</button></div>`;
}

function mobileAccountantView(records, selected, items) {
  if (state.clientOpen && selected) {
    const content = copyTemplate('client');
    content.querySelector('input[name="period"]').value = state.period;
    content.querySelector('[data-receipt-count]').textContent = receiptCount(items.length);
    content.querySelector('[data-offline-dashboard]').hidden = !state.offline;
    showReceiptList(content, items);
    showExport(content, selected, items);
    return addHeader(content, selected.name, 'dashboard');
  }

  const content = copyTemplate('clients');
  const total = records.reduce((sum, item) => sum + item.amount, 0);
  const clients = state.clients.filter((client) => client.name.toLocaleLowerCase('es').includes(state.query.toLocaleLowerCase('es')));
  content.querySelector('input[name="period"]').value = state.period;
  content.querySelector('[data-total-label]').textContent = 'Acumulado de ' + periodLabel(state.period).toLowerCase();
  content.querySelector('[data-month-total]').textContent = currency(total);
  content.querySelector('[data-client-count]').textContent = state.clients.length === 1 ? '1 cliente' : `${state.clients.length} clientes`;
  content.querySelector('#search-client').value = state.query;
  content.querySelector('#mobile-clients').innerHTML = clients.map((client) => clientEntry(client, records, false)).join('');
  return addHeader(content, 'Mis clientes');
}

function receiptRow(item) {
  const id = escape(item.id);
  const actions = item.status === 'sent'
    ? reviewButtons(item) : `<button class="link-btn" data-record="${id}">Ver detalle</button>`;
  return `<tr>
    <td><button class="link-btn" data-record="${id}">${escape(receiptName(item))}</button></td>
    <td>${escape(item.provider)}</td><td class="money">${currency(item.amount)}</td>
    <td>${itemPill(item)}</td><td>${actions}</td>
  </tr>`;
}

function accountantView() {
  const content = copyTemplate('dashboard');
  const records = state.records.filter((item) => item.issued.startsWith(state.period));
  const selected = state.clients.find((client) => client.id === state.chosenClient) || state.clients[0];
  const items = records.filter((item) => item.business === selected?.id);
  const observed = items.filter((item) => item.status === 'observed').length;
  if (selected && !state.chosenClient) state.chosenClient = selected.id;

  content.querySelector('.mobile-dashboard').append(mobileAccountantView(records, selected, items));
  content.querySelector('.desk-sidebar ul').innerHTML = state.clients.map((client) => clientEntry(client, records, true)).join('');

  const desktop = content.querySelector('.desk-main');
  desktop.querySelector('[data-client-name]').textContent = selected?.name || 'Mis clientes';
  const observedLabel = observed === 1 ? '1 observado' : `${observed} observados`;
  desktop.querySelector('[data-review-summary]').textContent = `${periodLabel(state.period)} · ${receiptCount(items.length)} · ${observedLabel}`;
  desktop.querySelector('input[name="period"]').value = state.period;
  desktop.querySelector('tbody').innerHTML = items.map(receiptRow).join('');
  desktop.querySelector('.table-wrap').hidden = !items.length;
  desktop.querySelector('.empty').hidden = Boolean(items.length);
  desktop.querySelector('[data-offline-dashboard]').hidden = !state.offline;
  showExport(desktop, selected, items);
  desktop.querySelector('[data-export-disabled]').hidden = !desktop.querySelector('[data-export]').hidden;
  return content;
}

export const views = { login: loginView, home: homeView, list: listView, capture: captureView,
  classify: classifyView, confirm: confirmationView, dashboard: accountantView };
