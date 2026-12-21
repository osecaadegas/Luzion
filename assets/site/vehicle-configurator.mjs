import { anglesFor, cabins, defaultPaintFor, paletteFor, paintPhotoFor, finishesFor, wheels, selectionSummary } from './vehicle-configurations.mjs?v=cargo-refrigerado-1';
import { productCutout } from './product-card.mjs';
import {applyProductImageMask} from './product-image-mask.mjs';

export function mountConfigurator(config) {
  const gallery = config.closest('[data-product-gallery]');
  const slug = config.dataset.vehicleConfig;
  const angles = anglesFor(slug)?.map((view,index) => index === 0 && productCutout(slug) ? {...view,src:productCutout(slug)} : view);
  if (!angles || !gallery) return;

  const main = gallery.querySelector('.gallery-main img');
  const zoom = document.querySelector('#image-dialog img');
  const thumbnails = [...gallery.querySelectorAll('[data-gallery-index]')];
  const position = gallery.querySelector('[data-gallery-position]');
  const status = config.querySelector('[data-finish-status]');
  const selection = gallery.querySelector('[data-product-selection]');
  const buttons = [...config.querySelectorAll('[data-vehicle-paint]')];
  const roofInput = config.querySelector('[name=acabamento]');
  const cabinInput = config.querySelector('[name=interior]');
  const rimInput = config.querySelector('[name=jantes]');
  const enquiry = [...document.querySelectorAll('.product-summary .actions a, .category-cta .button')]
    .map(link => [link, new URL(link.href)]).filter(([,url]) => url.pathname === '/contactos/' && url.searchParams.get('produto') === slug);
  let paintId = '';
  let baseIndex = 0;
  let paintIndex = 0;
  let version = 0;

  function showSample(key, option) {
    const figure = config.querySelector(`[data-finish-sample="${key}"]`);
    figure.hidden = !option;
    if (!option) return;
    const img = figure.querySelector('img');
    const label = option.label.toLowerCase();
    img.src = option.src;
    img.alt = key === 'interior' ? `Amostra de banco em ${label}` : `Amostra de jante ${label} com o emblema Z da Luzion`;
    figure.querySelector('figcaption').textContent = key === 'interior' ? `Interior ${label}` : `Jantes ${label}`;
  }

  function displayPhoto(src, alt) {
    for (const img of [main, zoom].filter(Boolean)) {
      img.src = src;
      img.alt = alt;
      applyProductImageMask(img,src);
    }
  }

  function modelView(paint, index) {
    const views = paint && roofInput.value === "luzion" ? [{src:paintPhotoFor(slug,paint.id,false,roofInput.value),label:paint.label}] : paint ? angles.slice(0, 2).map((angle, i) => ({
      ...angle,
      src: paintPhotoFor(slug, paint.id, i === 1, roofInput.value)
    })) : angles;
    for (const control of gallery.querySelectorAll('[data-gallery-previous],[data-gallery-next]')) control.hidden = views.length < 2;
    const selected = Math.min(index ?? (paint ? paintIndex : baseIndex), views.length - 1);
    if (paint) paintIndex = selected;
    else baseIndex = selected;
    for (const [i, button] of thumbnails.entries()) {
      const view = views[i];
      button.hidden = !view;
      button.setAttribute('aria-pressed',String(i===selected));
      if (!view) continue;
      const thumbnail = button.querySelector('img');
      if (thumbnail.getAttribute('src') !== view.src) thumbnail.src = view.src;
      thumbnail.alt = view.label;
      applyProductImageMask(thumbnail,view.src);
    }
    if (position) position.textContent = `${selected+1} de ${views.length} imagens`;
    const { src, label } = views[selected];
    return { src, alt: `${config.dataset.vehicleName} · ${label}` };
  }

  async function showPhoto(index) {
    const request = ++version;
    const paint = paletteFor(slug,roofInput.value).find(item => item.id === paintId);
    if (!paint) {
      const { src, alt } = modelView(null, index);
      gallery.removeAttribute('aria-busy');
      displayPhoto(src, alt);
      status.textContent = 'Vistas do modelo';
      return;
    }

    const roof = finishesFor(slug).find(item => item.id === roofInput.value);
    const label = `Vista ilustrativa · Ref. ${paint.id} · ${paint.label} · ${roof.label}`;
    const view = modelView(paint, index);
    const photo = new Image();
    photo.src = view.src;
    gallery.setAttribute('aria-busy', 'true');
    status.textContent = `A carregar a imagem da cor ${paint.id}…`;
    try {
      await photo.decode();
      if (request !== version) return;
      displayPhoto(view.src, `${view.alt} · ${label}`);
      status.textContent = label;
    } catch {
      if (request !== version) return;
      // A labelled model view is safer than showing another colour as the selected finish.
      displayPhoto(angles[0].src, `${config.dataset.vehicleName} · Vista do modelo`);
      status.textContent = `Cor ${paint.id} selecionada. Fotografia temporariamente indisponível.`;
    } finally {
      if (request === version) gallery.removeAttribute('aria-busy');
    }
  }

  function syncSelection() {
    buttons.forEach(button => button.setAttribute('aria-pressed',String(button.dataset.vehiclePaint === paintId)));
    showSample('interior',cabins.find(item => item.id === cabinInput.value));
    showSample('jantes',wheels.find(item => item.id === rimInput.value));
    if (selection) {
      const params = new URLSearchParams({cor: paintId, interior: cabinInput.value, jantes: rimInput.value, acabamento: paintId ? roofInput.value : ''});
      selection.textContent = selectionSummary(slug, params) || 'Vistas do modelo · acabamentos por escolher';
    }
    for (const [link, base] of enquiry) {
      const url = new URL(base);
      for (const [key, value] of [['cor', paintId], ['interior', cabinInput.value], ['jantes', rimInput.value], ['acabamento', paintId && roofInput.value]]) {
        if (value) url.searchParams.set(key, value);
      }
      link.href = url;
    }
  }

  buttons.forEach(button => button.addEventListener('click', () => {
    paintId = button.dataset.vehiclePaint;
    if (!paintId) { roofInput.selectedIndex = 0; refreshPalette(); }
    syncSelection();
    void showPhoto();
  }));
  let palette = paletteFor(slug,roofInput.value);
  function refreshPalette() {
    const next = paletteFor(slug,roofInput.value);
    if (palette === next) return;
    palette = next;
    paintId = '';
    for (const button of buttons) {
      const paint = palette.find(item=>item.id===button.dataset.vehiclePaint);
      if (!paint) continue;
      button.title = paint.label;
      button.setAttribute('aria-label','Cor '+paint.id+' · '+paint.label);
      button.querySelector('.vehicle-swatch-chip').style.setProperty('--vehicle-paint',paint.hex);
    }
  }
  roofInput.addEventListener('change', () => {
    refreshPalette();
    if (!paintId) paintId = defaultPaintFor(slug);
    syncSelection();
    void showPhoto();
  });
  cabinInput.addEventListener('change',syncSelection);
  rimInput.addEventListener('change',syncSelection);
  gallery.addEventListener('luzion:gallery-change', event => { void showPhoto(event.detail); });
  gallery.dataset.vehicleMounted = 'true';
  config.hidden = false;
  void showPhoto();
}
