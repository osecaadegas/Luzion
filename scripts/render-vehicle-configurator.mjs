import { anglesFor, cabins, paintColours, roofFinishes, supplierPaintPhoto, wheels } from '../assets/site/vehicle-configurations.mjs';

export function vehicleGalleryImages(product) {
  return anglesFor(product.slug)?.map(angle => ({ src: angle.src, alt: `${product.name} · ${angle.label}`, angle: angle.label })) || product.images;
}

export function renderVehicleConfigurator(product, escape) {
  if (!anglesFor(product.slug)) return '';
  const paints = paintColours.map(({ id, label }) =>
    `<button type="button" class="vehicle-swatch" data-vehicle-paint="${id}" aria-label="Cor ${id} · ${label}" title="${label}" aria-pressed="false"><img src="${supplierPaintPhoto(id, true)}" width="144" height="92" loading="lazy" decoding="async" alt="">${id}</button>`).join('');
  const finish = (label, name, values) => `<label>${label}<select name="${name}"><option value="">Por escolher</option>${values.map(item =>
    `<option value="${item.id}">${item.label}</option>`).join('')}</select></label>`;
  return `<section class="vehicle-configurator" data-vehicle-config="${escape(product.slug)}" data-vehicle-name="${escape(product.name)}" aria-labelledby="vehicle-config-title" hidden>
    <h2 id="vehicle-config-title">Escolher acabamentos</h2>
    <div class="vehicle-preview-modes" data-preview-modes role="group" aria-label="Tipo de imagem" hidden>
      <button type="button" data-paint-mode="supplier" aria-pressed="false">Amostra do fabricante</button>
      <button type="button" data-paint-mode="model" aria-pressed="true">Vistas do modelo</button>
    </div>
    <p class="vehicle-finish-status" data-finish-status aria-live="polite">Vistas do modelo</p>
    <fieldset class="vehicle-paints"><legend>Cor exterior</legend>
      <div class="vehicle-swatches"><button type="button" class="vehicle-swatch vehicle-swatch--original" data-vehicle-paint="" aria-label="Voltar às vistas do modelo" aria-pressed="true">Vistas</button>${paints}</div>
    </fieldset>
    <div class="vehicle-finishes">
      <div class="vehicle-body-finish">
        <label>Acabamento exterior<select name="acabamento" aria-describedby="vehicle-roof-help">${roofFinishes.map(roof =>
          `<option value="${roof.id}">${roof.label}</option>`).join('')}</select></label>
        <p id="vehicle-roof-help" class="small-note">O capô acompanha a cor da carroçaria.</p>
      </div>
      ${finish('Interior','interior',cabins)}${finish('Jantes','jantes',wheels)}
    </div>
    <div class="vehicle-finish-samples">
      <figure data-finish-sample="interior" hidden><img alt="" width="900" height="675" loading="lazy"><figcaption></figcaption></figure>
      <figure data-finish-sample="jantes" hidden><img alt="" width="900" height="675" loading="lazy"><figcaption></figcaption></figure>
    </div>
    <p class="small-note">As vistas do modelo são ilustrativas. A amostra de cor do fabricante pode mostrar outro modelo.</p>
  </section>`;
}
