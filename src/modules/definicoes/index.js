import {element} from '../../components/controls.js';
import {normalize} from '../../core/formatters.js';
import {icon} from '../../../cms/admin.ui.mjs';

export function settingsNavigation({main,form,search,button,areas,openArea,identity,contact,hours,providers,menus,notifications}){
  const layout=element('div',null,main);layout.className='settings-layout';
  const menu=element('div',null,layout);
  const toggle=button('Escolher secção ▾',menu,()=>expand(toggle.getAttribute('aria-expanded')!=='true'));
  toggle.className='settings-toggle';
  const nav=element('nav',null,menu);nav.setAttribute('aria-label','Secções das definições');
  nav.id='settings-sections';
  toggle.setAttribute('aria-controls',nav.id);
  function expand(open){toggle.setAttribute('aria-expanded',String(open));}
  const content=element('div',null,layout);
  const title=element('h2','Dados da empresa',content);
  content.append(form);
  const pages=[
    ['Empresa',[
      ['Dados da empresa','box',identity],['Contactos e redes sociais','phone',contact],['Horários','calendar',hours]]],
    ['Website',[
      ['Páginas e conteúdos','file','Páginas'],['Multimédia','eye','Multimédia'],['Menu de navegação','layers',menus],
      ['Marketing e píxeis','chart',providers],['Integrações','link','Integrações']]],
    ['CRM',[
      ['Configuração comercial','sliders','Equipa comercial'],['Fornecedores e catálogo','truck','Configurações de fornecedores'],
      ['Utilizadores e permissões','users','Utilizadores'],['Aprendizagem da Marta','message','Aprendizagem da Marta'],
      ['Notificações','bell',notifications],['Histórico de alterações','receipt','Histórico de alterações']]]
  ];
  const entries=[];
  const banner=element('p',null,content);
  banner.setAttribute('role','status');
  function show(entry){
    expand(false);
    title.textContent=entry.name;
    for(const item of entries){
      if(item===entry)item.control.setAttribute('aria-current','page');
      else item.control.removeAttribute('aria-current');
      if(item.node)item.node.hidden=item!==entry;
    }
    form.hidden=entry.node===notifications;
  }
  for(const [category,links] of pages){
    const group=element('section',null,nav);
    element('h3',category,group);
    for(const [name,glyph,target] of links){
      const area=typeof target==='string'?areas.get(target):null;
      if(!area&&typeof target==='string')continue;
      const entry={name,node:area?null:target};
      entry.control=button(name,group,()=>area?openArea(area):show(entry));
      entry.control.prepend(icon(glyph));entries.push(entry);
    }
    if(!group.querySelector('button'))group.remove();
  }
  const actions=element('div',null,form);actions.className='actions settings-actions';
  const state=element('span',null,actions);state.className='save-state';state.setAttribute('role','status');
  actions.append(form.querySelector('button[type=submit]'));
  content.append(notifications);
  const logo=element('img',null,identity);logo.alt='Luzion';logo.src='/assets/logo.avif';logo.className='identity-logo';
  identity.querySelector('legend').after(logo);
  form.addEventListener('invalid',event=>{
    const entry=entries.find(e=>e.node?.contains(event.target));
    if(entry)show(entry);
  },true);
  search.oninput=()=>{
    const term=normalize(search.value.trim());
    const results=[];
    for(const entry of entries){
      const matches=normalize(entry.name+' '+(entry.node?.textContent||'')).includes(term);
      entry.control.hidden=!matches;
      if(matches)results.push(entry);
    }
    for(const group of nav.children)group.hidden=![...group.querySelectorAll('button')].some(b=>!b.hidden);
    const first=results.find(e=>e.node);
    if(first)show(first);
    expand(Boolean(term));
    banner.textContent=results.length?'':'Nenhuma definição encontrada.';
  };
  show(entries[0]);
}
