// Selecting a shortcut changes the existing form only. Personal details remain
// in that form and are never copied to Marta's separate conversation.
for (const link of document.querySelectorAll('[data-support-type]')) {
 link.addEventListener('click',()=>{
  const field=document.getElementById('form-type');
  if(!field)return;
  field.value=link.dataset.supportType;
  field.dispatchEvent(new Event('change',{bubbles:true}));
 });
}

document.querySelector('[data-calculator-chat]')?.addEventListener('click',()=>document.querySelector('[data-chat-open]')?.click());
