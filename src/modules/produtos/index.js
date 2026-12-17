import {element,field} from '../../components/controls.js';
import {productPhoto} from '../../components/productPhoto.js';
import {euro,VAT_RATE,withVat,withoutVat} from '../../core/formatters.js';

export function quickProduct({product,parent,status,priceModes,db,button,submitButton,edit,change,dialog}){
  const summary=element('div',null,parent);summary.className='quick-product';
  productPhoto(element('img',null,summary),db,product,{canSign:true});
  element('strong',product.name,summary);
  element('small',product.sku||product.model||product.slug,summary);
  const form=element('form',null,parent);form.className='price-editor';
  const state=field(form,'Estado',product.status,'text',status);
  const mode=field(form,'Mostrar preço como',product.price_mode,'text',priceModes);
  function amount(label,key){
    const origin=product[key]==null?null:product.vat_included===false?Number(product[key]):withoutVat(product[key]);
    const input=field(form,label,origin,'number');input.min='0';input.step='.01';
    const value=()=>input.value===''?null:input.valueAsNumber;
    return {input,value,changed:()=>value()!==origin,gross:()=>value()===origin&&product.vat_included!==false
      ?product[key]:withVat(value())};
  }
  const regular=amount('Preço sem IVA (€)','price');
  const promo=amount('Promoção sem IVA (€)','promotional_price');
  const vat=element('p',null,form);
  const total=element('output',null,form);total.setAttribute('aria-live','polite');
  function update(){
    const special=mode.value==='promotion';
    const shown=special?promo:regular;
    promo.input.parentElement.hidden=!special;
    promo.input.required=special;
    regular.input.required=['fixed','from','promotion'].includes(mode.value);
    const gross=shown.gross();
    vat.textContent='IVA ('+VAT_RATE+'%) · '+(gross==null?'—':euro.format(gross-shown.value()));
    total.textContent=regular.input.required?'Preço com IVA · '+(gross==null?'—':euro.format(gross)):priceModes[mode.value];
  }
  form.oninput=update;mode.onchange=update;update();
  submitButton(form,'Guardar alterações',async()=>{
    if(state.value==='published'&&!String(product.data?.shortDescription||'').trim())
      throw Error('Acrescenta uma descrição na ficha completa antes de publicar.');
    if(state.value==='archived'&&product.status!=='archived'&&!confirm('Arquivar este produto?'))return;
    if(mode.value==='promotion' && promo.gross()>=Number(regular.gross()))
      throw Error('O preço promocional deve ser inferior ao preço normal.');
    const patch={status:state.value,price_mode:mode.value};
    if(regular.changed()||promo.changed()){
      patch.price=regular.gross();
      patch.promotional_price=promo.gross();
      if(patch.promotional_price!=null && (patch.price==null||Number(patch.promotional_price)>=Number(patch.price)))
        throw Error('Revê o valor da promoção antes de alterar o preço.');
      patch.vat_included=patch.price==null&&patch.promotional_price==null?null:true;
    }
    await change(product,patch,'Produto atualizado.');
    dialog.close();
  });
  button('Editar ficha completa',parent,()=>{dialog.close();return edit(product);});
}
