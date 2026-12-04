import { anglesFor, cabins, paintColours, wheels } from './vehicle-configurations.mjs';

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

function layerMask(width, height, paintPath, rims, mirror) {
  const mask = document.createElement('canvas');
  mask.width = width;
  mask.height = height;
  const ctx = mask.getContext('2d', { willReadFrequently: true });
  ctx.scale(width / 300, height / 225);
  if (mirror) { ctx.translate(300,0); ctx.scale(-1,1); }
  if (paintPath) ctx.fill(new Path2D(paintPath));
  for (const [x, y, rx, ry] of rims) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
    ctx.fill();
  }
  return ctx.getImageData(0, 0, width, height).data;
}

function renderAngle(image, angle, paint, rim, scale = 1) {
  const canvas = document.createElement('canvas');
  const width = canvas.width = Math.round(image.naturalWidth * scale);
  const height = canvas.height = Math.round(image.naturalHeight * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0, width, height);
  const frame = ctx.getImageData(0, 0, width, height);
  const pixels = frame.data;
  const body = paint && layerMask(width, height, angle.body, [], angle.mirror);
  const rims = rim && layerMask(width, height, '', angle.rims, angle.mirror);
  const colour = paint?.hex.match(/[0-9a-f]{2}/gi).map(pair => Number.parseInt(pair, 16));
  const cleanBlueEdge = paint && /sx-sq4-(?:frente|oposto)\.jpg$/.test(angle.src);
  for (let i = 0; i < pixels.length; i += 4) {
    const blueEdge = cleanBlueEdge && pixels[i+2] - pixels[i] > 22 && pixels[i+2] > pixels[i+1] + 3 && pixels[i] > 68;
    const coverage = blueEdge ? 255 : body?.[i+3];
    if (!coverage && !rims?.[i+3]) continue;
    const luminance = pixels[i] * .2126 + pixels[i+1] * .7152 + pixels[i+2] * .0722;
    if (rims?.[i+3] && luminance > 52) {
      const neutral = Math.max(pixels[i],pixels[i+1],pixels[i+2]) - Math.min(pixels[i],pixels[i+1],pixels[i+2]) < 45;
      if (neutral) {
        const ratio = rim.id === 'pretas' ? .4 : 1.24;
        const weight = rims[i+3] / 255;
        for (let ch = 0; ch < 3; ch++) pixels[i+ch] += (clamp(luminance * ratio, 0, 255) - pixels[i+ch]) * weight;
      }
    } else if (coverage && luminance > 45) {
      const weight = coverage / 255 * clamp((luminance - 45) / 58, 0, 1) * .95;
      const shade = clamp(luminance / 194, .36, 1.35);
      const reflection = Math.max(0, luminance - 207) * .52;
      for (let ch = 0; ch < 3; ch++) {
        const target = clamp(colour[ch] * shade + reflection, 0, 255);
        pixels[i+ch] += (target - pixels[i+ch]) * weight;
      }
    }
  }
  ctx.putImageData(frame, 0, 0);
  return canvas.toDataURL('image/webp', .92);
}

export function mountConfigurator(config) {
  const gallery = config.closest('[data-product-gallery]');
  const angles = anglesFor(config.dataset.vehicleConfig);
  if (!angles || !gallery) return;
  const main = gallery.querySelector('.gallery-main img');
  const thumbnails = [...gallery.querySelectorAll('[data-gallery-index] img')];
  const zoom = document.querySelector('#image-dialog img');
  const status = config.querySelector('[data-finish-status]');
  const buttons = [...config.querySelectorAll('[data-vehicle-paint]')];
  const cabinInput = config.querySelector('[name=interior]');
  const rimInput = config.querySelector('[name=jantes]');
  const enquiry = [...document.querySelectorAll('.product-summary .actions a, .category-cta .button')]
    .map(link => [link, new URL(link.href)]).filter(([,url]) => url.pathname === '/contactos/' && url.searchParams.get('produto') === config.dataset.vehicleConfig);
  const photos = new Map();
  let paintId = '';
  let version = 0;
  let thumbnailVersion = 0;

  function loadPhoto(src) {
    if (!photos.has(src)) {
      const source = new Image();
      source.src = src;
      const result = source.decode().then(() => source).catch(error => { photos.delete(src); throw error; });
      photos.set(src, result);
    }
    return photos.get(src);
  }

  function showSample(key, option) {
    const figure = config.querySelector(`[data-finish-sample="${key}"]`);
    figure.hidden = !option;
    if (!option) return;
    const img = figure.querySelector('img');
    img.src = option.src;
    img.alt = key === 'interior' ? `Amostra de banco em ${option.label.toLowerCase()}` : `Amostra de jante ${option.label.toLowerCase()}`;
    figure.querySelector('figcaption').textContent = key === 'interior' ? `Interior ${option.label.toLowerCase()}` : `Jantes ${option.label.toLowerCase()}`;
  }

  async function update(index) {
    const request = ++version;
    const active = gallery.querySelector('[data-gallery-index][aria-pressed=true]');
    const angle = angles[index ?? Number(active?.dataset.galleryIndex || 0)];
    if (!angle) return;
    const paint = paintColours.find(item => item.id === paintId);
    const rim = wheels.find(item => item.id === rimInput.value);
    const alt = `${config.dataset.vehicleName} · ${angle.label}${paint ? ` · Cor ${paint.id} (${paint.label})` : ''}`;
    try {
      const src = paint || (rim && angle.rims.length) ? renderAngle(await loadPhoto(angle.src), angle, paint, rim) : angle.src;
      if (request !== version) return;
      main.src = src;
      main.alt = alt;
      if (zoom) { zoom.src = src; zoom.alt = alt; }
    } catch {
      if (request !== version) return;
      main.src = angle.src;
      if (zoom) { zoom.src = angle.src; zoom.alt = alt; }
      status.textContent = 'A simulação deste ângulo está indisponível. A seleção continua guardada no pedido.';
    }
  }

  function updateThumbnails(paint, rim) {
    const request = ++thumbnailVersion;
    for (const [index, angle] of angles.entries()) {
      const thumbnail = thumbnails[index];
      if (!paint && !rim) {
        thumbnail.src = angle.src;
        continue;
      }
      void loadPhoto(angle.src).then(photo => {
        if (request === thumbnailVersion) thumbnail.src = renderAngle(photo, angle, paint, rim, 1/3);
      }).catch(() => {
        if (request === thumbnailVersion) thumbnail.src = angle.src;
      });
    }
  }

  function select() {
    const paint = paintColours.find(item => item.id === paintId);
    const cabin = cabins.find(item => item.id === cabinInput.value);
    const rim = wheels.find(item => item.id === rimInput.value);
    buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.vehiclePaint === paintId)));
    status.textContent = paint ? `Cor ${paint.id} · ${paint.label}` : 'Cor da fotografia';
    showSample('interior', cabin);
    showSample('jantes', rim);
    for (const [link, base] of enquiry) {
      const url = new URL(base);
      for (const [key, value] of [['cor', paintId], ['interior', cabinInput.value], ['jantes', rimInput.value]]) {
        if (value) url.searchParams.set(key, value);
      }
      link.href = url;
    }
    void update();
    updateThumbnails(paint,wheels.find(item => item.id === rimInput.value));
  }

  buttons.forEach(button => button.addEventListener('click', () => { paintId = button.dataset.vehiclePaint; select(); }));
  cabinInput.addEventListener('change', select);
  rimInput.addEventListener('change', select);
  gallery.addEventListener('luzion:gallery-change', event => { void update(event.detail); });
  gallery.dataset.vehicleMounted = 'true';
  config.hidden = false;
  void update();
}
