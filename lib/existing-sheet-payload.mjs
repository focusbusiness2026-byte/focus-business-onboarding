// Preserve the deployed Apps Script contract and its existing columns.
// New onboarding details travel in Excepciones; no sheet migration is needed.
export function existingSheetPayload(payload){
 const text=value=>String(value??'').trim();
 const details=[
  ['Campañas anteriores',payload.adCampaignHistory],
  ['Qué quieres saber de tus contactos',payload.leadQuestionBrief],
  ['Formato del formulario',payload.leadQuestionPreset],
  ['Idioma del formulario',payload.leadQuestionLanguage],
  ['Llamada de configuración',payload.setupAppointmentStart],
  ['Referencia de la reserva',payload.setupAppointmentId],
 ].filter(([,value])=>text(value)).map(([label,value])=>`${label}: ${text(value)}`);
 return {...payload,exceptions:[text(payload.exceptions),details.length?`Configuración del formulario:\n${details.join('\n')}`:''].filter(Boolean).join('\n\n')};
}
