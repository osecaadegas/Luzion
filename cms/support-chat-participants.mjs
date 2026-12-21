import {recordProfile} from './marta-profile.mjs';

// Participant facts are preserved locally across bounded history windows; names
// and contact fields never become part of this qualification record.
export function rememberParticipants(contents,context) {
 const p={role:context.speakerRole,speakerAge:context.speakerAge,driverAge:context.driverAge,speakerLicence:context.speakerLicence,licence:context.driverLicence,family:['Pai','Mãe','Pai/Mãe'].includes(context.speakerRole)};
 let prior='';
 for(const turn of contents){const raw=turn.parts[0].text;if(turn.role==='model'){prior=raw;continue;}recordProfile(p,raw,prior);prior='';}
 for(const [key,value]of Object.entries({speakerRole:p.role,speakerAge:p.speakerAge,driverAge:p.driverAge,speakerLicence:p.speakerLicence,driverLicence:p.licence}))if(value!==undefined)context[key]=value;
 if(p.role&&p.role!=='Próprio'){
  if(p.licence)context.licence=({am:'Carta AM',other:'Carta B/B1',held:'Carta por confirmar',none:'Ainda sem carta AM'})[p.licence];
  else delete context.licence;
 }
 return context;
}
