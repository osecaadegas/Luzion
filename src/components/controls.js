export function element(tag,text,parent) {
  const node=document.createElement(tag);
  if (text != null) node.textContent=text;
  parent?.append(node);
  return node;
}
export function field(parent,label,value='',type='text',options) {
  const wrapper=element('label',label,parent);
  const input=element(options?'select':type==='textarea'?'textarea':'input',null,wrapper);
  if(options) for(const [key,name] of Object.entries(options)) {
    const option=element('option',name,input);
    option.value=key;
  }
  else if(type!=='textarea') input.type=type;
  if(type==='checkbox') { input.checked=Boolean(value); wrapper.prepend(input); }
  else input.value=value ?? '';
  return input;
}
export function skeleton(parent) {
  const block=element('div',null,parent);block.className='loading-block';
  block.setAttribute('role','status');block.setAttribute('aria-label','A carregar');
  for(let i=0;i<3;i++) element('span',null,block).setAttribute('aria-hidden','true');
  return block;
}
