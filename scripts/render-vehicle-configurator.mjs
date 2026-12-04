import { anglesFor, cabins, paintColours, wheels } from '../assets/site/vehicle-configurations.mjs';

export function vehicleGalleryImages(product) {
  return anglesFor(product.slug)?.map(angle => ({ src: angle.src, alt: `${product.name} · ${angle.label}`, angle: angle.label })) || product.images;
}

export function renderVehicleConfigurator(product, escape) {
  if (!anglesFor(product.slug)) return '';
  const paints = paintColours.map(({ id, label, hex }) =>
    `<button type="button" class="vehicle-swatch" data-vehicle-paint="${id}" style="--swatch:${hex}" aria-label="Cor ${id} · ${label}" title="${label}" aria-pressed="false"><span></span>${id}</button>`).join('');
  const finish = (label, name, values) => `<label>${label}<select name="${name}"><option value="">Por escolher</option>${values.map(item =>
    `<option value="${item.id}">${item.label}</option>`).join('')}</select></label>`;
  return `<section class="vehicle-configurator" data-vehicle-config="${escape(product.slug)}" data-vehicle-name="${escape(product.name)}" aria-labelledby="vehicle-config-title" hidden>
    <h2 id="vehicle-config-title">Escolher acabamentos</h2>
    <fieldset class="vehicle-paints"><legend>Cor exterior</legend>
      <div class="vehicle-swatches"><button type="button" class="vehicle-swatch vehicle-swatch--original" data-vehicle-paint="" aria-label="Voltar às vistas do modelo" aria-pressed="true">Vistas</button>${paints}</div>
      <p class="vehicle-finish-status" data-finish-status aria-live="polite">Vistas do modelo</p>
    </fieldset>
    <div class="vehicle-finishes">${finish('Interior','interior',cabins)}${finish('Jantes','jantes',wheels)}</div>
    <div class="vehicle-finish-samples">
      <figure data-finish-sample="interior" hidden><img alt="" width="900" height="675" loading="lazy"><figcaption></figcaption></figure>
      <figure data-finish-sample="jantes" hidden><img alt="" width="900" height="675" loading="lazy"><figcaption></figcaption></figure>
    </div>
    <p class="small-note">Imagens de catálogo ilustrativas. Confirme a cor, o interior e as jantes com a Luzion.</p>
  </section>`;
}
