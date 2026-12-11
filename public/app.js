import { createCaptureController } from './js/capture.js';
import { api, loadQueue, local, queueReceipt, refresh, startAccount } from './js/data.js';
import { currency, escape, groupLabel, icon, periodLabel, proposedCode, receiptName, registrationTime } from './js/format.js';
import { monthRecords, opensAsApp, release, renewRandomDemoReceipts, state } from './js/state.js';
import { clientEntry, itemPill, reviewButtons, views } from './js/views.js';


const app = document.querySelector('#app');
const notice = document.querySelector('#notice');
const dialog = document.querySelector('#dialog');
const { openCamera, stopCamera, pickPhoto, useDemoReceipt } = createCaptureController(app, go, toast);


function toast(message) {
  notice.textContent = message;
  notice.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { notice.hidden = true; }, 5000);
}


function render() {
  app.classList.toggle('login-layout', state.screen === 'login');
  app.classList.toggle('desk', state.screen === 'dashboard');
  app.replaceChildren(views[state.screen]());
  if (state.screen !== 'login') {
    const watermark = document.createElement('small');
    watermark.className = 'app-watermark';
    watermark.textContent = groupLabel;
    app.append(watermark);
  }
  app.removeAttribute('aria-busy');
}

function go(screen, { keepDraft = false } = {}) {
  if (screen !== 'capture') stopCamera();
  if (screen !== 'classify' && !keepDraft) state.draft = null;
  if (screen === 'dashboard') state.clientOpen = false;
  if (screen === 'capture') renewRandomDemoReceipts();
  state.screen = screen;
  render();
  window.scrollTo(0, 0);
  if (screen === 'capture') openCamera();
}

function refreshView() {
  if (['home', 'list', 'dashboard'].includes(state.screen) && !dialog.open &&
      !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) render();
}


async function sync({ report = false } = {}) {
  const user = state.user;
  if (state.syncing || !user || !navigator.onLine) return;
  state.syncing = true;
  let removed = 0;
  let duplicates = 0;
  try {
    if (state.offline) await refresh();
    if (state.user !== user || state.offline) return;
    await loadQueue();
    for (const item of state.queue) {
      if (state.user !== user || state.offline) return;
      const { owner, created, code, issued, ...body } = item;
      try {
        await api('receipts', { ...body, captured_at: body.captured_at || created });
      } catch (error) {
        if (error.code === 'demo_receipt_used') duplicates += 1;
        else if (error.status === 410) removed += 1;
        else throw error;
      }
      await local('queue', 'readwrite', (store) => store.delete(item.id));
      if (state.user !== user) return;
      state.queue = state.queue.filter((candidate) => candidate.id !== item.id);
    }
    if (state.user !== user || state.offline) return;
    await refresh();
    if (state.user !== user || state.offline) return;
    if (duplicates) toast('Las boletas de prueba que ya estaban guardadas se quitaron de la cola.');
    else if (removed) toast('Se retiraron de la cola los comprobantes anteriores al reinicio o eliminados.');
    else if (report) toast('Comprobantes sincronizados.');
  } catch (error) {
    if (state.user !== user) return;
    if (error.status === 401) toast('Vuelve a ingresar para sincronizar tus comprobantes.');
    else if (report || error.status) toast(error.message);
  } finally {
    state.syncing = false;
    refreshView();
  }
}

function showDialog(title, content) {
  dialog.innerHTML = `<div class="stack"><div class="section-head"><h2 id="dialog-title">${escape(title)}</h2>
    <button class="icon-button" data-action="close" aria-label="Cerrar">${icon('close')}</button></div>${content}
    <small class="dialog-watermark">${groupLabel}</small></div>`;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}

function showRecord(id) {
  const item = state.queue.find((rec) => rec.id === id) || state.records.find((rec) => rec.id === id);
  if (!item) return;
  const registeredBy = item.registered_by || (item.owner === state.user.id ? state.user.name : '');
  const photo = item.photo ? 'data:image/jpeg;base64,' + item.photo : './api/receipts/' + encodeURIComponent(id) + '/photo';
  showDialog(receiptName(item), `<div class="stack">
    <div class="row spread"><strong>${escape(item.provider)}</strong><strong class="money">${currency(item.amount)}</strong></div>
    <div class="row spread"><small>Fecha de emisión · ${escape(item.issued)}</small>${itemPill({ status: item.status || 'offline' })}</div>
    <small>Hora de registro · ${escape(registrationTime(item.captured_at || item.created))}</small>
    ${item.code && item.number ? `<small>Código del registro · ${escape(item.code)}</small>` : ''}
    ${registeredBy ? `<small>Registrado por ${escape(registeredBy)}</small>` : ''}
    ${item.note ? `<p class="banner bad">${escape(item.note)}</p>` : ''}
    ${state.offline && !item.photo ? '<p class="banner">Conéctate para ver la foto.</p>' :
      `<img class="document-photo" src="${photo}" alt="Foto del comprobante">`}
    ${state.user.role === 'accountant' && item.status === 'sent' ? reviewButtons(item) : ''}
    ${item.status === 'observed' && state.user.role !== 'accountant' ? `<button class="btn" data-correct="${id}">Corregir comprobante</button>` : ''}
    </div>`);
}

async function install() {
  if (state.installed || opensAsApp()) return;
  if (state.install) {
    const event = state.install;
    state.install = null;
    await event.prompt();
    return;
  }
  showDialog('Instalar Caja Clara', `<div class="stack">
    <p><strong>Android.</strong> En Chrome, abre el menú ⋮ y toca «Instalar aplicación» o «Añadir a pantalla de inicio».</p>
    <p><strong>iPhone.</strong> En Safari, toca Compartir y selecciona «Añadir a pantalla de inicio».</p></div>`);
}

function hideInstallOption() {
  state.installed = true;
  state.install = null;
  document.querySelectorAll('[data-action="install"]').forEach((button) => { button.hidden = true; });
}

async function checkInstallation() {
  if (opensAsApp()) return hideInstallOption();
  try {
    const related = await navigator.getInstalledRelatedApps?.();
    if (related?.some((application) => application.platform === 'webapp')) hideInstallOption();
  } catch {}
}

function menu() {
  showDialog('Opciones', `<div class="stack">
    <p>${escape(state.user.name)}</p>
    <button class="btn outline full" data-action="install" ${state.installed ? 'hidden' : ''}>Instalar Caja Clara</button>
    <button class="btn outline full" data-action="refresh">Actualizar</button>
    <button class="btn full" data-action="logout">Cerrar sesión</button></div>`);
}

async function action(name) {
  if (name === 'close') return dialog.close();
  if (name === 'menu') return menu();
  if (name === 'install') return install();
  if (name === 'access-help') return showDialog('Código de acceso',
    '<p>Si necesitas un código o ya no lo tienes, pídeselo a la persona que administra las cuentas de Caja Clara.</p>');
  if (name === 'reveal-code') {
    const field = document.querySelector('#login-code');
    const button = app.querySelector('[data-action="reveal-code"]');
    const visible = field.type === 'password';
    field.type = visible ? 'text' : 'password';
    button.setAttribute('aria-label', visible ? 'Ocultar código de acceso' : 'Mostrar código de acceso');
    button.innerHTML = icon(visible ? 'eyeOff' : 'eye');
    return;
  }
  if (name === 'sync' || name === 'refresh') {
    if (dialog.open) dialog.close();
    if (!navigator.onLine) return toast('Conéctate para actualizar.');
    return sync({ report: true });
  }
  if (name === 'gallery') return document.querySelector('#gallery').click();
  if (name === 'photo') {
    const video = app.querySelector('video');
    return !video?.videoWidth ? document.querySelector('#native-camera').click() : pickPhoto(video);
  }
  if (name === 'flash') {
    const track = state.stream?.getVideoTracks()[0];
    if (track) await track.applyConstraints({ advanced: [{ torch: !track.getSettings().torch }] });
  }
  if (name === 'send') {
    const items = monthRecords().filter((item) => item.status === 'draft');
    if (!items.length) return toast('No hay comprobantes listos para enviar en ese mes.');
    const receiptIds = items.map((item) => item.id).sort();
    const previous = state.sendPreview;
    const id = previous?.period === state.period && previous.receipt_ids.join() === receiptIds.join()
      ? previous.id : crypto.randomUUID();
    state.sendPreview = { id, period: state.period, receipt_ids: receiptIds };
    const count = items.length;
    showDialog('Enviar el mes a mi contador', `<form class="stack" data-form="send">
      <p>${count === 1 ? 'Se enviará' : 'Se enviarán'} <strong>${count}</strong> ${count === 1 ? 'comprobante' : 'comprobantes'} de ${escape(periodLabel(state.period).toLowerCase())} a Katerstein S.A.C.</p>
      <ul class="list send-list" aria-label="Comprobantes incluidos">${items.map((item) => `<li class="entry">
        <span class="tile">${icon('receipt')}</span><span class="entry-copy">
          <strong>${escape(receiptName(item))}</strong>
          ${item.number || item.code ? `<small>${escape(item.provider)}</small>` : ''}
        </span><strong class="money">${currency(item.amount)}</strong></li>`).join('')}</ul>
      <p class="error" role="alert" hidden></p><button class="btn full">Confirmar envío</button></form>`);
  }
  if (name === 'logout') {
    if (!navigator.onLine) return toast('Conéctate para cerrar la sesión.');
    await loadQueue();
    if (state.queue.length) return toast('Sincroniza tus comprobantes antes de cerrar sesión.');
    try {
      await api('logout', {});
    } catch (error) {
      if (error.status !== 401) throw error;
    }
    await local('account', 'readwrite', (store) => store.delete('active')).catch(() => {});
    Object.assign(state, { user: null, records: [], clients: [], queue: [], usedDemoReceipts: new Set(),
      chosenClient: null, confirmation: null, sendPreview: null });
    dialog.close();
    go('login');
  }
}

document.addEventListener('click', async (event) => {
  const button = event.target.closest('button');
  if (!button || button.disabled) return;
  const { go: screen, filter, action: name, record, client, approve, observe, correct, kind, demoReceipt } = button.dataset;
  try {
    if (screen) return go(screen, { keepDraft: screen === 'capture' && Boolean(state.draft?.replaces) });
    if (name) return await action(name);
    if (demoReceipt !== undefined) return await useDemoReceipt(demoReceipt);
    if (record) return showRecord(record);
    if (filter) { state.filter = filter; return render(); }
    if (client) {
      state.chosenClient = Number(client);
      state.clientOpen = Boolean(button.closest('.mobile-dashboard'));
      render();
      if (state.clientOpen) window.scrollTo(0, 0);
      return;
    }
    if (kind) {
      state.draft.kind = kind;
      for (const tab of app.querySelectorAll('[data-kind]')) {
        const active = tab.dataset.kind === kind;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-pressed', active);
      }
    }
    if (observe) return showDialog('Observar comprobante', `<form class="stack" data-form="observe" data-id="${observe}">
      <label class="field">¿Qué debe corregir el comerciante?<textarea name="note" maxlength="400" required></textarea></label>
      <p class="error" role="alert" hidden></p><button class="btn">Enviar observación</button></form>`);
    if (approve) {
      button.disabled = true;
      try {
        await api('review', { id: approve, action: 'approved' });
        await refresh();
        if (dialog.open) dialog.close();
        render();
        toast('Comprobante aprobado.');
      } finally { button.disabled = false; }
    }
    if (correct) {
      const item = state.records.find((rec) => rec.id === correct);
      if (!item) return;
      state.draft = { replaces: correct, kind: item.kind, provider: item.provider, number: item.number,
        total: (item.amount / 100).toFixed(2), issued: item.issued, code: item.code || proposedCode(item.id) };
      dialog.close();
      go('capture', { keepDraft: true });
    }
  } catch (error) { toast(error.message); }
});

document.addEventListener('change', (event) => {
  const input = event.target;
  if (input.name === 'period' && /^20\d{2}-(0[1-9]|1[0-2])$/.test(input.value)) {
    state.period = input.value;
    state.sendPreview = null;
    render();
  }
  if (['gallery', 'native-camera'].includes(input.id) && input.files[0]) void pickPhoto(input.files[0]);
});

const phoneDigits = (value) => value.replace(/[^0-9]/g, '');

function formatLoginPhone(input) {
  const raw = input.value;
  const cursor = input.selectionStart;
  const digits = phoneDigits(raw).slice(0, 9);
  if (digits && !digits.startsWith('9')) {
    input.value = input.dataset.acceptedPhone || '';
    input.setSelectionRange(cursor, cursor);
    return;
  }
  const formatted = digits.match(/[0-9]{1,3}/g)?.join(' ') || '';
  input.dataset.acceptedPhone = formatted;
  if (raw === formatted) return;
  const digitsBeforeCursor = Math.min(phoneDigits(raw.slice(0, cursor)).length, digits.length);
  const position = digitsBeforeCursor + Math.floor(Math.max(0, digitsBeforeCursor - 1) / 3);
  input.value = formatted;
  input.setSelectionRange(position, position);
}

document.addEventListener('beforeinput', (event) => {
  const input = event.target;
  if (input.id !== 'login-phone' || !event.cancelable || input.selectionStart !== input.selectionEnd) return;
  const cursor = input.selectionStart;
  if (event.inputType === 'deleteContentBackward' && input.value[cursor - 1] === ' ') {
    event.preventDefault();
    input.setRangeText('', cursor - 2, cursor, 'start');
    formatLoginPhone(input);
  }
  if (event.inputType === 'deleteContentForward' && input.value[cursor] === ' ') {
    event.preventDefault();
    input.setRangeText('', cursor, cursor + 2, 'start');
    formatLoginPhone(input);
  }
});

document.addEventListener('input', (event) => {
  if (event.target.id === 'login-phone') return formatLoginPhone(event.target);
  if (event.target.id !== 'search-client') return;
  state.query = event.target.value;
  const results = state.clients.filter((client) => client.name.toLocaleLowerCase('es').includes(state.query.toLocaleLowerCase('es')));
  const records = state.records.filter((item) => item.issued.startsWith(state.period));
  document.querySelector('#mobile-clients').innerHTML = results.map((client) => clientEntry(client, records, false)).join('') ||
    '<li class="box empty">Ningún cliente coincide con la búsqueda.</li>';
});


async function save(form, next) {
  const draft = state.draft;
  const values = Object.fromEntries(new FormData(form));
  const total = values.total.trim().replace(',', '.');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(total) || +total <= 0 || +total > 1_000_000) throw new Error('Ingresa un monto válido.');
  if (!values.provider.trim()) throw new Error('Escribe el nombre del proveedor.');
  const receipt = { id: draft.id, photo: draft.photo, kind: draft.kind, provider: values.provider.trim(),
    number: values.number.trim(), amount: Math.round(+total * 100),
    replaces: draft.replaces, captured_at: draft.captured_at, demo_preset: draft.demo_preset };
  const item = { ...receipt, issued: draft.issued, code: draft.code, owner: state.user.id, created: new Date().toISOString() };
  let uploaded = false;
  if (!state.offline) {
    try {
      const saved = await api('receipts', receipt);
      item.code = saved.code || item.code;
      item.issued = saved.issued || item.issued;
      if (draft.demo_preset) state.usedDemoReceipts.add(draft.demo_preset);
      uploaded = true;
    } catch (error) {
      if (error.code === 'demo_receipt_used') state.usedDemoReceipts.add(draft.demo_preset);
      if (error.status && ![429, 502, 503, 504].includes(error.status)) throw error;
    }
  }
  if (!uploaded) {
    await queueReceipt(item);
  } else {
    const { photo, ...meta } = item;
    state.records = [{ ...meta, status: draft.replaces ? 'sent' : 'draft', note: '' },
      ...state.records.filter((rec) => rec.id !== meta.id && rec.id !== draft.replaces)];
    await refresh().catch(() => {});
  }
  state.period = item.issued.slice(0, 7);
  go(next === 'capture' ? 'capture' : draft.replaces ? 'list' : 'home');
  toast(uploaded ? (draft.replaces ? 'Corrección enviada.' : 'Comprobante guardado.') :
    'Guardado en este dispositivo. Se sincronizará cuando haya conexión.');
}

document.addEventListener('submit', async (event) => {
  const form = event.target;
  const which = form.dataset.form;
  if (!which) return;
  event.preventDefault();
  if (form.getAttribute('aria-busy') === 'true') return;
  form.setAttribute('aria-busy', 'true');
  const values = Object.fromEntries(new FormData(form));
  const buttons = [...form.querySelectorAll('button')];
  const errorText = form.querySelector('.error');
  buttons.forEach((button) => { button.disabled = true; });
  errorText.hidden = true;
  try {
    if (which === 'login') {
      const result = await api('login', { ...values, phone: phoneDigits(values.phone) });
      state.records = [];
      state.clients = [];
      state.offline = false;
      await startAccount(result.user);
      await refresh().catch((error) => toast(error.message));
      go(state.user.role === 'accountant' ? 'dashboard' : 'home');
      void sync();
    }
    if (which === 'receipt') await save(form, event.submitter?.value);
    if (which === 'send') {
      const result = await api('send', state.sendPreview);
      state.confirmation = result.batch;
      state.sendPreview = null;
      await refresh().catch(() => {});
      dialog.close();
      go('confirm');
    }
    if (which === 'observe') {
      await api('review', { id: form.dataset.id, action: 'observed', note: values.note });
      await refresh();
      dialog.close();
      render();
      toast('Observación enviada al comerciante.');
    }
  } catch (error) {
    if (which === 'send' && error.status === 409) {
      state.sendPreview = null;
      await refresh().catch(() => {});
      dialog.close();
      refreshView();
      toast(error.message);
      return;
    }
    errorText.textContent = error.status ? error.message : (error.name === 'TypeError' || error.name === 'TimeoutError') ?
      'No hay conexión con Caja Clara. Intenta otra vez.' : error.message;
    errorText.hidden = false;
  } finally {
    form.removeAttribute('aria-busy');
    buttons.forEach((button) => { button.disabled = false; });
  }
});

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  if (!state.installed) state.install = event;
});
window.addEventListener('appinstalled', hideInstallOption);
window.addEventListener('focus', checkInstallation);
window.addEventListener('offline', () => { state.offline = true; refreshView(); });
window.addEventListener('online', () => { state.offline = false; void sync(); });
window.addEventListener('pagehide', stopCamera);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && navigator.onLine) void sync();
});
setInterval(() => {
  if (state.user && navigator.onLine && document.visibilityState === 'visible') void sync();
}, 45000);

async function start() {
  void checkInstallation();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register(`./sw-${release}.js`, { updateViaCache: 'none' }).catch(() => {});
  }
  try {
    const result = await api('session');
    await startAccount(result.user);
    await refresh().catch((error) => toast(error.message));
  } catch (error) {
    if (!error.status || [502, 503, 504].includes(error.status)) {
      state.offline = true;
      const cached = await local('account', 'readonly', (store) => store.get('active')).catch(() => null);
      if (cached && Date.now() - cached.saved < 7 * 86400000) {
        state.user = cached.user;
        state.records = cached.records;
        state.usedDemoReceipts = new Set(cached.usedDemoReceipts || []);
        await loadQueue();
      }
    } else if (error.status === 401) {
      await local('account', 'readwrite', (store) => store.delete('active')).catch(() => {});
    }
  }
  go(state.user ? (state.user.role === 'accountant' ? 'dashboard' : 'home') : 'login');
  if (state.user && state.queue.length) void sync();
}

void start();
