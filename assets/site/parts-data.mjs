const normal=value=>String(value||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
export function partCompatibility(part){
 const text=normal(part.name+' '+part.category);
 const specific=/jantes? e pneus|\brodas?\b|\bpneus?\b|\bjantes?\b|guiador|guidao|direcao|volante|quatro rodas|4 rodas/.test(text);
 return {models:specific?['sq4']:['sq3','sq4'],note:specific?'SQ4 · confirmar versão para SQ3':'SQ3 e SQ4'};
}
