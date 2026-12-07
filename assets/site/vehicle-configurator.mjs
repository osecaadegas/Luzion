import { anglesFor, cabins, defaultPaintFor, paintColours, paintPhotoFor, roofFinishes, supplierPaintPhoto, wheels } from './vehicle-configurations.mjs?v=cores-fabricante';

export function mountConfigurator(config) {
  const gallery = config.closest('[data-product-gallery]');
  const slug = config.dataset.vehicleConfig;
  const angles = anglesFor(slug);
  if (!angles || !gallery) return;

  const main = gallery.querySelector('.gallery-main img');
  const zoom = document.querySelector('#image-dialog img');
  const thumbnails = [...gallery.querySelectorAll('[data-gallery-index]')];
  const thumbnailStrip = gallery.querySelector('.gallery-thumbs');
  const toolbar = gallery.querySelector('.gallery-toolbar');
  const position = gallery.querySelector('[data-gallery-position]');
  const status = config.querySelector('[data-finish-status]');
  const buttons = [...config.querySelectorAll('[data-vehicle-paint]')];
  const modeGroup = config.querySelector('[data-preview-modes]');
  const modes = [...modeGroup.querySelectorAll('[data-paint-mode]')];
  const roofInput = config.querySelector('[name=acabamento]');
  const cabinInput = config.querySelector('[name=interior]');
  const rimInput = config.querySelector('[name=jantes]');
  const enquiry = [...document.querySelectorAll('.product-summary .actions a, .category-cta .button')]
    .map(link => [link, new URL(link.href)]).filter(([,url]) => url.pathname === '/contactos/' && url.searchParams.get('produto') === slug);
  let paintId = '';
  let previewMode = 'model';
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

  function displayPhoto(src, alt, { supplier = false, rotated = false } = {}) {
    for (const img of [main, zoom].filter(Boolean)) {
      img.src = src;
      img.alt = alt;
      img.style.objectFit = supplier ? 'scale-down' : '';
      img.toggleAttribute('data-rotate-quarter', rotated);
    }
  }

  function modelView(paint, index) {
    const views = paint ? angles.slice(0, 2).map((angle, i) => ({
      ...angle,
      src: paintPhotoFor(slug, paint.id, i === 1, roofInput.value)
    })) : angles;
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
    }
    if (position) position.textContent = `${selected+1} de ${views.length} imagens`;
    const { src, label } = views[selected];
    return { src, alt: `${config.dataset.vehicleName} · ${label}` };
  }

  async function showPhoto(index) {
    const request = ++version;
    const paint = paintColours.find(item => item.id === paintId);
    const fromSupplier = Boolean(paint && previewMode === 'supplier');
    if (toolbar) toolbar.hidden = fromSupplier;
    if (thumbnailStrip) thumbnailStrip.hidden = fromSupplier;
    modeGroup.hidden = !paint;
    modes.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.paintMode === previewMode)));
    if (!paint) {
      const { src, alt } = modelView(null, index);
      gallery.removeAttribute('aria-busy');
      displayPhoto(src, alt);
      status.textContent = 'Vistas do modelo';
      return;
    }

    const roof = roofFinishes.find(item => item.id === roofInput.value);
    const label = fromSupplier ? `Amostra original do fabricante · Ref. ${paint.id} · ${paint.label}` :
      `Vista ilustrativa · Ref. ${paint.id} · ${roof.label}`;
    const view = fromSupplier ? { src: supplierPaintPhoto(paint.id), alt: label } : modelView(paint, index);
    const photo = new Image();
    photo.src = view.src;
    gallery.setAttribute('aria-busy', 'true');
    status.textContent = `A carregar a imagem da cor ${paint.id}…`;
    try {
      await photo.decode();
      if (request !== version) return;
      displayPhoto(view.src, fromSupplier ? view.alt : `${view.alt} · ${label}`, {
        supplier: fromSupplier,
        rotated: fromSupplier && paint.id === '1'
      });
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
    previewMode = 'model';
    if (!paintId) roofInput.selectedIndex = 0;
    syncSelection();
    void showPhoto();
  }));
  modes.forEach(button => button.addEventListener('click', () => {
    previewMode = button.dataset.paintMode;
    void showPhoto();
  }));
  roofInput.addEventListener('change', () => {
    if (!paintId) paintId = defaultPaintFor(slug);
    previewMode = 'model';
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
