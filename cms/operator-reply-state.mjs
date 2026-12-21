export const expiredReplyMessage='A janela de 24 horas desde a última mensagem do cliente terminou. Para retomar, use um template aprovado pela Meta ou aguarde uma nova mensagem do cliente. O rascunho foi mantido.';
export const unclaimedReplyMessage='A conversa deixou de estar assumida. Clique em «Assumir conversa» antes de responder. O rascunho foi mantido.';
export function operatorReplyState(conversation,now=Date.now()) {
  const ends=Date.parse(conversation.replyWindowEndsAt);
  return {paused:Boolean(conversation.paused),windowOpen:conversation.replyWindowOpen===false || (Number.isFinite(ends) && ends<=now)?false:conversation.replyWindowOpen===true?true:null,
    windowEndsAt:Number.isFinite(ends)?new Date(ends).toISOString():null};
}
export function operatorReplyNotice(state) {
  return !state.paused?unclaimedReplyMessage:state.windowOpen===false?expiredReplyMessage:'';
}
export function operatorPhone(phone) {
  let digits=String(phone||'').replace(/\D/g,'').replace(/^00/,'');
  return /^9\d{8}$/.test(digits)?'351'+digits:digits;
}
