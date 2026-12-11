import { api } from './data.js';
import { getDay, proposedCode } from './format.js';
import { demoReceiptPhoto, imageToJpeg, openShutterAudio, playShutter } from './media.js';
import { availableDemoReceipts, demoIsUsed, state } from './state.js';

export function createCaptureController(app, go, toast) {
  let photoRequest = 0;

  function stopCamera() {
    photoRequest += 1;
    state.stream?.getTracks().forEach((track) => track.stop());
    state.stream = null;
  }

  async function openCamera() {
    if (!navigator.mediaDevices?.getUserMedia) return;
    const video = app.querySelector('video');
    try {
      if (availableDemoReceipts().length) {
        const permission = await navigator.permissions?.query({ name: 'camera' });
        if (permission?.state !== 'granted' || video !== app.querySelector('video')) return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      if (state.screen !== 'capture' || video !== app.querySelector('video') ||
          video.parentElement.classList.contains('demo-capturing')) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      state.stream = stream;
      video.srcObject = stream;
      video.hidden = false;
      const capabilities = stream.getVideoTracks()[0].getCapabilities?.();
      app.querySelector('[data-action="flash"]').hidden = !capabilities?.torch;
    } catch {
      if (video === app.querySelector('video')) {
        const feedback = document.querySelector('#camera-feedback');
        feedback.textContent = 'Puedes abrir la cámara con el botón central o elegir una foto de la galería.';
        feedback.hidden = false;
      }
    }
  }


  function openReceiptDraft(photo, captured = new Date(), fields = {}) {
    const id = crypto.randomUUID();
    const draft = state.draft = { kind: 'compra', provider: '', number: '', total: '', issued: getDay(captured),
      code: proposedCode(id), ...state.draft, ...fields, id, photo, captured_at: captured.toISOString() };
    go('classify', { keepDraft: true });
    return draft;
  }


  async function useDemoReceipt(number) {
    if (state.screen !== 'capture') return;
    const preset = availableDemoReceipts().find((item) => item.number === number);
    const viewfinder = app.querySelector('.viewfinder');
    if (!preset || demoIsUsed(preset) || viewfinder.classList.contains('demo-capturing')) return;
    const captured = new Date();
    const photo = demoReceiptPhoto(preset, captured);
    const audio = openShutterAudio();
    const controls = [...app.querySelectorAll('button[data-demo-receipt], [data-action="gallery"], [data-action="photo"], [data-action="flash"]')]
      .filter((button) => !button.disabled);
    const scene = document.createElement('img');
    scene.className = 'demo-scene';
    scene.alt = 'Boleta de prueba sobre una mesa';
    scene.src = 'data:image/jpeg;base64,' + photo;
    stopCamera();
    viewfinder.classList.add('demo-capturing');
    viewfinder.prepend(scene);
    controls.forEach((button) => { button.disabled = true; });
    viewfinder.scrollIntoView({ block: 'nearest' });
    try {
      await new Promise((resolve) => setTimeout(resolve, 780));
      if (!viewfinder.isConnected) return;
      viewfinder.classList.add('demo-flash');
      try { playShutter(audio); } catch { /* El navegador puede bloquear el audio. La captura sigue. */ }
      await new Promise((resolve) => setTimeout(resolve, 220));
      if (!viewfinder.isConnected) return;
      openReceiptDraft(photo, captured, {
        provider: preset.provider, number: preset.number, total: (preset.amount / 100).toFixed(2),
        demo_preset: preset.random ? undefined : preset.number
      });
    } finally {
      controls.forEach((button) => { button.disabled = false; });
      viewfinder.classList.remove('demo-capturing', 'demo-flash');
      scene.remove();
      if (audio) void audio.close().catch(() => {});
    }
  }

  async function pickPhoto(source) {
    const request = ++photoRequest;
    const viewfinder = app.querySelector('.viewfinder');
    if (!viewfinder || viewfinder.classList.contains('demo-capturing')) return;
    const captured = new Date();
    let photo;
    try {
      photo = await imageToJpeg(source);
    } catch (error) {
      if (request === photoRequest && viewfinder.isConnected) {
        toast(error instanceof DOMException ? 'No se pudo abrir la imagen. Prueba con otra foto.' : error.message);
      }
      return;
    }
    if (request !== photoRequest || !viewfinder.isConnected) return;
    const draft = openReceiptDraft(photo, captured);
    if (state.offline) return;
    const feedback = document.querySelector('#ocr-feedback');
    feedback.hidden = false;
    feedback.textContent = 'Leyendo la foto… Puedes completar los datos mientras tanto.';
    try {
      const suggestion = await api('ocr', { photo });
      if (state.draft !== draft || state.screen !== 'classify') return;
      const form = document.querySelector('form[data-form="receipt"]');
      for (const key of ['provider', 'number', 'total']) {
        if (suggestion[key] && !form.elements[key].value && document.activeElement !== form.elements[key]) {
          form.elements[key].value = suggestion[key];
        }
      }
      feedback.textContent = Object.values(suggestion).some(Boolean) ?
        'Revisa los datos sugeridos antes de guardar.' : 'Completa los datos que aparecen en el comprobante.';
    } catch {
      if (feedback.isConnected) feedback.textContent = 'Puedes completar los datos de la foto manualmente.';
    }
  }

  return { openCamera, stopCamera, pickPhoto, useDemoReceipt };
}
