export const receiptKey=hostname=>`focus-productora-receipt:${hostname}`;
export function readReceipt(raw){
  try{const value=JSON.parse(raw);return value?.version===1&&typeof value.email==='string'&&typeof value.company==='string'&&typeof value.id==='string'&&Number.isFinite(Date.parse(value.savedAt))&&typeof value.linkSent==='boolean'&&typeof value.accessReady==='boolean'?value:null;}catch{return null;}
}
export function submissionReceipt(result,payload){
  if(result?.ok!==true||result.saved?.confirmed===false)throw Error('No pudimos confirmar el guardado. Tu borrador sigue disponible.');
  return {version:1,id:String(result.saved?.id||''),company:String(payload.companyName||''),email:String(result.account?.email||payload.contactEmail||payload.businessEmail||''),savedAt:result.saved?.submittedAt||payload.submittedAt,bookingStart:String(Object.hasOwn(result,'booking')?result.booking?.startTime||'':payload.setupAppointmentStart||''),linkSent:result.account?.accessLinkSent===true,accessReady:result.account?.accessReady!==false};
}
