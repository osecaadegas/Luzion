import { anglesFor, cabins, paletteFor, finishesFor, vehiclePhotos, wheels } from '../assets/site/vehicle-configurations.mjs';
import { productCutout } from '../assets/site/product-card.mjs';

export function vehicleGalleryImages(product) {
  const views = vehiclePhotos(product.slug, product.name);
  const cutout = productCutout(product.slug);
  if (views) return cutout ? views.map((view,index) => index === 0 ? {...view,src:cutout} : view) : views;
  return cutout ? [{src: cutout, alt: product.name}, ...product.images.filter(item => item.src !== cutout)] : product.images;
}

export function renderVehicleConfigurator(product, escape) {
  if (!anglesFor(product.slug)) return '';
  const finishes = finishesFor(product.slug);
  const paints = paletteFor(product.slug,finishes[0].id).map(({ id, label, hex }) =>
    `<button type="button" class="vehicle-swatch" data-vehicle-paint="${id}" aria-label="Cor ${id} · ${label}" title="${label}" aria-pressed="false"><span class="vehicle-swatch-chip" style="--vehicle-paint:${hex}" aria-hidden="true"></span>${id}</button>`).join('');
  const finish = (label, name, values) => `<label>${label}<select name="${name}"><option value="">Por escolher</option>${values.map(item =>
    `<option value="${item.id}">${item.label}</option>`).join('')}</select></label>`;
  return `<section class="vehicle-configurator" data-vehicle-config="${escape(product.slug)}" data-vehicle-name="${escape(product.name)}" aria-labelledby="vehicle-config-title" hidden>
    <h2 id="vehicle-config-title">Escolher acabamentos</h2>
    <p class="vehicle-finish-status" data-finish-status aria-live="polite">Vistas do modelo</p>
    <fieldset class="vehicle-paints"><legend>Cor exterior</legend>
      <div class="vehicle-swatches"><button type="button" class="vehicle-swatch vehicle-swatch--original" data-vehicle-paint="" aria-label="Voltar às vistas do modelo" aria-pressed="true">Vistas</button>${paints}</div>
    </fieldset>
    <div class="vehicle-finishes">
      <div class="vehicle-body-finish">
        <label>Acabamento exterior<select name="acabamento" aria-describedby="vehicle-roof-help">${finishes.map(roof =>
          `<option value="${roof.id}">${roof.label}</option>`).join('')}</select></label>
        <p id="vehicle-roof-help" class="small-note">${finishes[0].id==='luzion' ? 'As outras opções mostram simulações de tejadilho com uma paleta própria.' : 'O capô acompanha a cor da carroçaria.'}</p>
      </div>
      ${finish('Interior','interior',cabins)}${finish('Jantes','jantes',wheels)}
    </div>
    <div class="vehicle-finish-samples">
      <figure data-finish-sample="interior" hidden><img alt="" width="900" height="675" loading="lazy"><figcaption></figcaption></figure>
      <figure data-finish-sample="jantes" hidden><img alt="" width="900" height="675" loading="lazy"><figcaption></figcaption></figure>
    </div>
    <p class="small-note">As cores e os acabamentos apresentados são ilustrativos.</p>
  </section>`;
}
