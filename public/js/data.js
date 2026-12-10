import { state } from './state.js';


const dbReady = new Promise((resolve, reject) => {
  const request = indexedDB.open('caja-clara-v1', 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore('queue', { keyPath: 'id' });
    request.result.createObjectStore('account');
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
dbReady.catch(() => {});

export async function local(table, mode, operation) {
  const database = await dbReady;
  return new Promise((resolve, reject) => {
    const tx = database.transaction(table, mode);
    const request = operation(tx.objectStore(table));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error || request.error);
    tx.onerror = () => reject(tx.error || request.error);
  });
}

export async function api(path, data) {
  const headers = data === undefined ? {} : { 'Content-Type': 'application/json', 'X-Caja-Request': '1' };
  if (state.user) headers['X-Caja-User'] = String(state.user.id);
  const response = await fetch('./api/' + path, {
    method: data === undefined ? 'GET' : 'POST', headers, credentials: 'same-origin',
    body: data === undefined ? undefined : JSON.stringify(data), cache: 'no-store',
    signal: AbortSignal.timeout(20000)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error || 'No se pudo completar la solicitud. Intenta otra vez.');
    error.status = response.status;
    error.code = result.code;
    throw error;
  }
  return result;
}


export async function loadQueue() {
  const user = state.user;
  if (!user) return;
  const saved = await local('queue', 'readonly', (store) => store.getAll()).catch(() => []);
  if (state.user === user) state.queue = saved.filter((item) => item.owner === user.id);
}

export async function startAccount(user) {
  const cached = await local('account', 'readonly', (store) => store.get('active')).catch(() => null);
  if (cached && cached.user.id !== user.id) {
    await local('account', 'readwrite', (store) => store.delete('active')).catch(() => {});
  }
  state.user = user;
  state.usedDemoReceipts = new Set(cached?.user.id === user.id ? cached.usedDemoReceipts : []);
  await loadQueue();
}

export async function refresh() {
  const user = state.user;
  if (!user || !navigator.onLine) return;
  const data = await api('dashboard');
  if (state.user !== user) return;
  state.offline = !navigator.onLine;
  state.records = data.records;
  state.clients = data.clients || [];
  state.usedDemoReceipts = new Set(data.used_demo_receipts || []);
  if (user.role !== 'accountant') {
    await local('account', 'readwrite', (store) => store.put({
      user, records: state.records, usedDemoReceipts: [...state.usedDemoReceipts], saved: Date.now()
    }, 'active')).catch(() => {});
  }
}


export async function queueReceipt(item) {
  let duplicate = false;
  try {
    await local('queue', 'readwrite', (store) => {
      if (!item.demo_preset) return store.put(item);
      const request = store.getAll();
      request.onsuccess = () => {
        duplicate = request.result.some((saved) => saved.id !== item.id && saved.owner === item.owner &&
          saved.demo_preset === item.demo_preset);
        if (duplicate) store.transaction.abort();
        else store.put(item);
      };
      return request;
    });
  } catch {
    if (duplicate) {
      await loadQueue();
      throw new Error('Esta boleta de prueba ya se usó en este dispositivo.');
    }
    throw new Error('No se pudo guardar la foto en este dispositivo. Deja esta pantalla abierta e intenta otra vez.');
  }
  await loadQueue();
}
