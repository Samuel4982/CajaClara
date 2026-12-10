import { currency, getDay } from './format.js';


export async function imageToJpeg(source) {
  let image = source;
  if (source instanceof File) {
    if (source.size > 25 * 1024 * 1024) throw new Error('Elige una imagen de hasta 25 MB.');
    image = await createImageBitmap(source);
  }
  try {
    const width = image.videoWidth || image.width;
    const height = image.videoHeight || image.height;
    if (!width || !height) throw new Error('Espera a que se active la cámara.');
    const ratio = Math.min(1, 1500 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    let result = canvas.toDataURL('image/jpeg', .85).split(',')[1];
    if (result?.length > 2_000_000) result = canvas.toDataURL('image/jpeg', .65).split(',')[1];
    if (!result || result.length > 2_000_000) throw new Error('La imagen es demasiado grande.');
    return result;
  } finally {
    if (source instanceof File) image.close();
  }
}


export function demoReceiptPhoto(preset, captured) {
  const canvas = document.createElement('canvas');
  canvas.width = 760;
  canvas.height = 640;
  const ink = canvas.getContext('2d');
  const wood = ink.createLinearGradient(0, 0, 760, 640);
  wood.addColorStop(0, '#a2704d');
  wood.addColorStop(.53, '#80543a');
  wood.addColorStop(1, '#60412e');
  ink.fillStyle = wood;
  ink.fillRect(0, 0, canvas.width, canvas.height);
  for (let y = 0; y < canvas.height; y += 5) {
    const wave = Math.sin(y * .073) * 13;
    ink.strokeStyle = y % 3 === 0 ? '#3f241e22' : '#e9b58320';
    ink.beginPath();
    ink.moveTo(0, y);
    ink.bezierCurveTo(180, y + wave, 470, y - wave, 760, y + 9);
    ink.stroke();
  }
  ink.translate(380, 320);
  ink.rotate(-.075);
  ink.scale(.88, .88);
  ink.translate(-280, -330);
  ink.shadowColor = '#29190dcc';
  ink.shadowBlur = 25;
  ink.shadowOffsetY = 13;
  ink.fillStyle = '#fffdf7';
  ink.fillRect(34, 30, 492, 600);
  ink.shadowColor = 'transparent';
  ink.fillStyle = '#182b23';
  ink.textAlign = 'center';
  ink.font = '700 30px system-ui';
  ink.fillText(preset.provider, 280, 104, 414);
  ink.font = '700 21px system-ui';
  ink.fillText('BOLETA DE PRUEBA', 280, 151);
  ink.font = '19px monospace';
  ink.fillText(preset.number, 280, 187);
  ink.fillText(getDay(captured).split('-').reverse().join('/'), 280, 226);
  ink.strokeStyle = '#7d8a7e';
  ink.setLineDash([6, 6]);
  ink.beginPath();
  ink.moveTo(70, 268);
  ink.lineTo(490, 268);
  ink.moveTo(70, 399);
  ink.lineTo(490, 399);
  ink.stroke();
  ink.textAlign = 'left';
  ink.font = '21px system-ui';
  ink.fillText(preset.product, 70, 340, 292);
  ink.font = '700 26px system-ui';
  ink.fillText('Total', 70, 472);
  ink.textAlign = 'right';
  ink.fillText(currency(preset.amount), 490, 472);
  ink.textAlign = 'center';
  ink.font = '18px system-ui';
  ink.fillText('Sin valor tributario', 280, 565);
  return canvas.toDataURL('image/jpeg', .88).split(',')[1];
}

export function openShutterAudio() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return null;
  try {
    const audio = new Audio();
    void audio.resume().catch(() => {});
    return audio;
  } catch {
    return null;
  }
}

export function playShutter(audio) {
  if (audio?.state !== 'running') return;
  const sample = audio.createBuffer(1, Math.ceil(audio.sampleRate * .15), audio.sampleRate);
  const noise = sample.getChannelData(0);
  for (let i = 0; i < noise.length; i++) {
    const time = i / audio.sampleRate;
    const clacks = .38 * Math.exp(-time * 115) + (time >= .057 ? .23 * Math.exp(-(time - .057) * 150) : 0);
    noise[i] = (Math.random() * 2 - 1) * clacks;
  }
  const source = audio.createBufferSource();
  source.buffer = sample;
  source.connect(audio.destination);
  source.start();
}
