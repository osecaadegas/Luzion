export const normalize = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-PT');
export const euro = new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'});
export const todayInLisbon=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Lisbon',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export {formatDay,lisbonDateTime,VAT_RATE,vatAmount,withVat,withoutVat,productNetPrice,productGrossPrice} from '../../cms/admin.ui.mjs';
