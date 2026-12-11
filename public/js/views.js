import { currency, escape, getDay, groupLabel, icon, periodLabel, receiptName, registrationTime } from './format.js';
import { availableDemoReceipts, demoIsUsed, monthRecords, previewClosing, release, state } from './state.js';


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

function loginView() {
  return `<div class="login-brand">
    <header class="login-wordmark">
      <span class="login-mark">
        <svg class="login-symbol" viewBox="0 0 48 48" aria-hidden="true">
          <path fill="#164c38" d="M5 17.5 24 8l19 9.5V34l-19 9.5L5 34Z"/>
          <path fill="#2a7957" d="M24 27l19-9.5V34l-19 9.5Z"/>
          <path fill="#9ed0a9" d="M5 17.5 24 8l19 9.5L24 27Z"/>
          <path fill="#184733" d="m13 17.5 11-5.5 11 5.5L24 23Z"/>
          <path fill="#f6fff7" d="M18 7a2 2 0 0 1 2-2h9l3 3v11l-8 4-6-3Z"/>
          <path fill="none" stroke="#2b7255" stroke-width="1.7" stroke-linecap="round" d="M21.5 11h7m-7 4h7"/>
        </svg>
      </span>
      <span>Caja Clara</span>
    </header>
    <div class="login-art"><img src="./assets/${release}/login-mascot.webp" alt="" decoding="async"></div>
    <div class="login-caption">
      <p>Tus comprobantes en orden</p>
      <small>Registra las compras de tu bodega y envíalas a tu contador.</small>
    </div>
  </div>
  <section class="login" aria-labelledby="login-title">
    <div class="login-content">
      <div class="login-intro">
        <h1 id="login-title">Ingresa a tu cuenta</h1>
        <p>Usa tu celular y tu código de acceso.</p>
      </div>
      <form class="stack" data-form="login">
        <div class="login-field">
          <label for="login-phone">Número de celular</label>
          <div class="login-input">${icon('phone')}
            <input id="login-phone" name="phone" type="tel" inputmode="numeric"
              autocomplete="username" pattern="9[0-9]{2} ?[0-9]{3} ?[0-9]{3}"
              title="Escribe 9 dígitos empezando con 9." placeholder="Tú Número." required>
          </div>
        </div>
        <div class="login-field">
          <label for="login-code">Código de acceso</label>
          <div class="login-input has-toggle">${icon('lock')}
            <input id="login-code" name="code" type="password" inputmode="numeric"
              autocomplete="current-password" pattern="[0-9]{10}" maxlength="10" placeholder="Código de 10 dígitos" required>
            <button type="button" class="login-reveal" data-action="reveal-code" aria-label="Mostrar código de acceso">${icon('eye')}</button>
          </div>
        </div>
        <button type="button" class="link-btn login-help" data-action="access-help">¿Necesitas tu código?</button>
        <p class="error" role="alert" hidden></p>
        <button class="btn full login-submit">Iniciar sesión</button>
      </form>
      <button class="btn outline full login-install" data-action="install" ${state.installed ? 'hidden' : ''}>${icon('install')} Instalar Caja Clara</button>
    </div>
    <small class="login-watermark">${groupLabel}</small>
  </section>`;
}

function homeView() {
  const items = monthRecords();
  const pending = items.filter((item) => ['draft', 'offline', 'observed'].includes(item.status)).length;
  const flagged = items.filter((item) => item.status === 'observed').length;
  const today = getDay();
  const preview = previewClosing && state.user.role === 'owner';
  const dueSoon = pending > 0 && state.period === today.slice(0, 7) && (Number(today.slice(8)) >= 26 || preview);
  return `${header(periodLabel(state.period))}
    <section class="content stack">
      ${offlineNote()}
      ${flagged ? `<p class="banner bad">${flagged === 1 ? 'Tienes un comprobante observado.' : `Tienes ${flagged} comprobantes observados.`}</p>` : ''}
      ${dueSoon ? `<p class="banner">${preview ? '<strong>Demostración del recordatorio.</strong> ' : ''}Se acerca el cierre del mes. Revisa tus comprobantes pendientes.</p>` : ''}
      <div class="metrics">
        <div class="box metric"><small>Registrados</small><strong class="money">${items.length}</strong></div>
        <div class="box metric"><small>Pendientes</small><strong class="money alert-number">${pending}</strong></div>
      </div>
      <button class="btn capture-btn full" data-go="capture"><span class="plus">${icon('plus')}</span><strong>Registrar comprobante</strong></button>
      <div class="section-head"><h2>Últimos registrados</h2><button class="link-btn" data-go="list">Ver todos</button></div>
      ${items.length ? `<ul class="list">${items.slice(0, 4).map((item) => entry(item, false)).join('')}</ul>` :
        '<p class="box empty">Todavía no registraste comprobantes este mes.</p>'}
      ${state.user.role === 'owner' ? '<button class="btn outline full" data-go="list">Enviar a mi contador</button>' : ''}
    </section>`;
}

function monthInput() {
  return `<label class="field">Mes<input type="month" name="period" value="${escape(state.period)}" min="2000-01" max="2099-12"></label>`;
}

function listView() {
  const items = monthRecords();
  const visible = items.filter((item) => state.filter === 'all' ||
    (state.filter === 'ready' ? item.status === 'draft' : ['observed', 'offline'].includes(item.status)));
  const filters = [['all', 'Todos'], ['ready', 'Listos'], ['missing', 'Faltan']];
  const total = items.filter((item) => item.kind === 'compra').reduce((sum, item) => sum + item.amount, 0);
  return `${header('Mis comprobantes', 'home')}<section class="content stack">
    ${offlineNote()}
    ${monthInput()}
    <div class="row spread box"><small>Compras del mes</small><strong class="money">${currency(total)}</strong></div>
    <div class="tabs" aria-label="Filtrar comprobantes">${filters.map(([key, label]) =>
      `<button class="tab ${key === state.filter ? 'active' : ''}" data-filter="${key}" aria-pressed="${key === state.filter}">${label}</button>`).join('')}</div>
    ${visible.length ? `<ul class="list">${visible.map((item) => entry(item)).join('')}</ul>` :
      '<p class="box empty">No hay comprobantes para este filtro.</p>'}
    ${state.user.role === 'owner' ? `<button class="btn full" data-action="send"
      ${!items.some((item) => item.status === 'draft') || state.offline || state.queue.length ? 'disabled' : ''}>Enviar el mes a mi contador</button>` : ''}
  </section>`;
}

function captureView() {
  const presets = availableDemoReceipts();
  return `${header('Tomar foto', state.draft?.replaces ? 'list' : 'home')}<section class="content camera stack ${presets.length ? 'demo-camera' : ''}">
    <div class="viewfinder"><span>Encuadra el comprobante</span><video autoplay playsinline muted hidden></video><span class="frame"></span></div>
    <div class="camera-controls">
      <button class="link-btn" data-action="gallery">Galería</button>
      <button class="shutter" data-action="photo" aria-label="Tomar foto">${icon('camera')}</button>
      <button class="link-btn" data-action="flash" hidden>Flash</button>
    </div>
    <input type="file" accept="image/*" id="gallery" aria-label="Seleccionar foto" hidden>
    <input type="file" accept="image/*" capture="environment" id="native-camera" aria-label="Tomar foto" hidden>
    ${state.offline ? '<p class="banner">Sin señal. El comprobante se guardará en este dispositivo.</p>' : ''}
    <p class="banner" id="camera-feedback" hidden></p>
    ${presets.length ? `<section class="demo-receipts" aria-labelledby="demo-receipts-title">
      <h2 id="demo-receipts-title">Boletas de prueba</h2>
      <ul class="list">${presets.map((preset) => {
        const used = demoIsUsed(preset);
        return `<li>
        <button class="entry demo-receipt" data-demo-receipt="${escape(preset.number)}" ${used ? 'disabled' : ''}>
          <span class="tile">${icon('receipt')}</span>
          <span class="entry-copy"><strong>${escape(preset.provider)}</strong><small>${escape(preset.product)}</small>
            ${used ? pill('Usada') : preset.random ? pill('Boleta aleatoria') : ''}</span>
          <strong class="money">${currency(preset.amount)}</strong>
        </button>
      </li>`;
      }).join('')}</ul>
    </section>` : ''}
  </section>`;
}

function classifyView() {
  const draft = state.draft;
  return `${header('Clasificar', 'capture')}<section class="content stack">
    <div class="file-preview"><img src="data:image/jpeg;base64,${draft.photo}" alt="Foto del comprobante">
      <div class="entry-copy"><small>Código del registro</small><strong class="money">${escape(draft.code)}</strong></div></div>
    <p class="banner" id="ocr-feedback" hidden></p>
    <form class="stack" data-form="receipt">
      <div class="stack"><span class="field">Tipo de comprobante</span>
        <div class="tabs" aria-label="Tipo de comprobante">
          ${['compra', 'venta'].map((kind) => `<button type="button" class="tab ${draft.kind === kind ? 'active' : ''}" data-kind="${kind}" aria-pressed="${draft.kind === kind}">${kind[0].toUpperCase() + kind.slice(1)}</button>`).join('')}
        </div>
      </div>
      <label class="field">Proveedor<input name="provider" value="${escape(draft.provider)}" maxlength="100" autocomplete="off" required></label>
      <label class="field">Número de comprobante <small>Opcional, si figura en el documento</small><input name="number" value="${escape(draft.number)}" maxlength="40" placeholder="F001-00234"></label>
      <label class="field">Monto total (S/)<input name="total" value="${escape(draft.total)}" inputmode="decimal" placeholder="0.00" required></label>
      <label class="field">Fecha de emisión<input type="text" name="issued" class="fixed-date"
        value="${escape(draft.issued.split('-').reverse().join('/'))}" readonly></label>
      <small>Hora de registro automática · ${escape(registrationTime(draft.captured_at))}</small>
      <p class="error" role="alert" hidden></p>
      <button class="btn full">${draft.replaces ? 'Enviar corrección' : 'Guardar comprobante'}</button>
      ${draft.replaces ? '' : '<button class="btn outline full" name="next" value="capture">Guardar y tomar otra foto</button>'}
    </form></section>`;
}

function confirmationView() {
  const batch = state.confirmation;
  return `${header('Enviar', 'list')}<section class="content stack confirm">
    <span class="checkmark">${icon('check')}</span><h1>Enviado correctamente</h1>
    <p class="muted">${batch.count} ${batch.count === 1 ? 'comprobante' : 'comprobantes'} de ${escape(periodLabel(batch.period))}</p>
    <div class="box"><small>Recibido en la bandeja de</small><br><strong>Katerstein S.A.C.</strong><br>
      <small>${escape(new Date(batch.created).toLocaleString('es-PE', { timeZone: 'America/Lima' }))}</small></div>
    <button class="btn outline full" data-go="home">Volver al inicio</button>
  </section>`;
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

function exportLink(client, items) {
  return items.some((item) => item.status === 'approved')
    ? `<a class="btn" href="./api/export/${client.id}/${state.period}" download>Exportar para declarar</a>` : '';
}

export function reviewButtons(item) {
  return `<div class="row review-actions">
    <button class="btn outline" data-observe="${escape(item.id)}">Observar</button>
    <button class="btn" data-approve="${escape(item.id)}">Aprobar</button></div>`;
}

function mobileAccountantView(records, selected, items) {
  if (state.clientOpen && selected) {
    return `${header(selected.name, 'dashboard')}<div class="content stack">
      ${monthInput()}
      <div class="section-head"><h2>Comprobantes del mes</h2><small>${receiptCount(items.length)}</small></div>
      ${items.length ? `<ul class="list">${items.map((item) => entry(item)).join('')}</ul>` :
        '<p class="box empty">Este cliente todavía no ha enviado comprobantes del mes.</p>'}
      ${exportLink(selected, items)}
      ${state.offline ? '<p class="banner">Sin conexión. Conéctate para actualizar el tablero.</p>' : ''}
    </div>`;
  }
  const total = records.reduce((sum, item) => sum + item.amount, 0);
  const clients = state.clients.filter((client) => client.name.toLocaleLowerCase('es').includes(state.query.toLocaleLowerCase('es')));
  return `${header('Mis clientes')}<div class="content stack">
    ${monthInput()}
    <div class="box total-box"><small>Acumulado de ${escape(periodLabel(state.period).toLowerCase())}</small>
      <strong class="money">${currency(total)}</strong><small>${state.clients.length} ${state.clients.length === 1 ? 'cliente' : 'clientes'}</small></div>
    <label class="field">Buscar cliente<input type="search" id="search-client" value="${escape(state.query)}" placeholder="Nombre del negocio"></label>
    <ul class="list" id="mobile-clients">${clients.map((client) => clientEntry(client, records, false)).join('')}</ul>
  </div>`;
}

function accountantView() {
  const records = state.records.filter((item) => item.issued.startsWith(state.period));
  const selected = state.clients.find((client) => client.id === state.chosenClient) || state.clients[0];
  const items = records.filter((item) => item.business === selected?.id);
  const observed = items.filter((item) => item.status === 'observed').length;
  if (selected && !state.chosenClient) state.chosenClient = selected.id;
  return `<section class="mobile-dashboard">${mobileAccountantView(records, selected, items)}</section>
  <aside class="desk-sidebar"><h1>Caja Clara</h1><h2>Mis clientes</h2>
    <ul class="list">${state.clients.map((client) => clientEntry(client, records, true)).join('')}</ul>
    <button class="btn outline" data-action="menu">Opciones</button>
  </aside>
  <section class="desk-main stack">
    <div class="section-head">
      <div class="stack"><h1>${escape(selected?.name || 'Mis clientes')}</h1>
        <small>${escape(periodLabel(state.period))} · ${receiptCount(items.length)} · ${observed} ${observed === 1 ? 'observado' : 'observados'}</small>
      </div>
      ${exportLink(selected, items) || '<button class="btn" disabled>Exportar para declarar</button>'}
    </div>
    ${monthInput()}
    ${items.length ? `<div class="table-wrap"><table class="desk-table">
      <thead><tr><th>Comprobante</th><th>Proveedor</th><th>Monto</th><th>Estado</th><th>Acciones</th></tr></thead>
      <tbody>${items.map((item) => `<tr>
        <td><button class="link-btn" data-record="${escape(item.id)}">${escape(receiptName(item))}</button></td>
        <td>${escape(item.provider)}</td><td class="money">${currency(item.amount)}</td><td>${itemPill(item)}</td>
        <td>${item.status === 'sent' ? reviewButtons(item) :
          `<button class="link-btn" data-record="${escape(item.id)}">Ver detalle</button>`}</td></tr>`).join('')}</tbody></table></div>` :
      '<p class="box empty">Este cliente todavía no ha enviado comprobantes del mes.</p>'}
    ${state.offline ? '<p class="banner">Sin conexión. Conéctate para actualizar el tablero.</p>' : ''}
  </section>`;
}

export const views = { login: loginView, home: homeView, list: listView, capture: captureView,
  classify: classifyView, confirm: confirmationView, dashboard: accountantView };
