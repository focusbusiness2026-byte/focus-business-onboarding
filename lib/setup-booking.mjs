export const setupCalendar={id:'jkH91zr10TgJLOL2uJ4H',locationId:'cAldjkhyNYVXrQz5Y6WZ',userId:'DL5PCCoNq7OYxyl5XdCz',url:'https://links.albertohidalgo.es/widget/booking/jkH91zr10TgJLOL2uJ4H',origin:'https://links.albertohidalgo.es',timeZone:'Europe/Madrid'};
export class SetupBookingError extends Error{constructor(message,status=409){super(message);this.status=status;}}
const idPattern=/^[a-zA-Z0-9_-]{10,100}$/;
// Read only provider messages from this exact iframe. They trigger a server check, never approve a booking.
export function widgetBookingReference(event,frameWindow){
  if(!frameWindow||event.source!==frameWindow||event.origin!==setupCalendar.origin||!Array.isArray(event.data))return null;
  const [kind,key,raw,locationId]=event.data;
  if(kind!=='set-sticky-contacts'||locationId!==setupCalendar.locationId||typeof key!=='string'||typeof raw!=='string'||raw.length>20000)return null;
  try{const item=JSON.parse(raw).appointment;const id=item?.id||item?._id||item?.appointmentId||item?.eventId;return typeof id==='string'&&idPattern.test(id)?id:null;}catch{return null;}
}
export async function verifySetupBooking({appointmentId,email},{env=process.env,call=fetch.bind(globalThis),now=Date.now()}={}){
  if(!idPattern.test(String(appointmentId||''))||!/^\S+@\S+\.\S+$/.test(String(email||''))||String(email).length>254)throw new SetupBookingError('Reserva la llamada con el mismo correo de contacto del formulario.');
  if(!env.FOCUS_GHL_BOOKING_TOKEN)throw new SetupBookingError('No podemos comprobar la reserva en este momento. Tu avance se conserva. Inténtalo de nuevo más tarde.',503);
  // Workers requires a bound fetch and supports manual/follow redirects only.
  // Reject every non-success response without forwarding the private token.
  const get=async path=>{const response=await call(`https://services.leadconnectorhq.com${path}`,{headers:{Authorization:`Bearer ${env.FOCUS_GHL_BOOKING_TOKEN}`,Version:env.FOCUS_GHL_API_VERSION||'v3',Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(12000)});if(!response.ok)throw new SetupBookingError('No podemos comprobar la reserva en este momento. Tu avance se conserva.',503);return response.json();};
  const result=await get(`/calendars/events/appointments/${encodeURIComponent(appointmentId)}`);
  // The live v3 service uses appointment; older responses/documentation use event.
  // Never mix fields between envelopes when validating an appointment.
  const event=result.appointment||result.event;
  const start=typeof event?.startTime==='string'&&/T.*(?:Z|[+-]\d\d:\d\d)$/.test(event.startTime)?Date.parse(event.startTime):NaN;
  const end=typeof event?.endTime==='string'?Date.parse(event.endTime):NaN;
  if(!event||event.id!==appointmentId||event.calendarId!==setupCalendar.id||event.locationId!==setupCalendar.locationId||event.assignedUserId!==setupCalendar.userId||event.deleted||!['new','confirmed','booked'].includes(event.appointmentStatus)||!Number.isFinite(start)||!Number.isFinite(end)||start<=now||end-start!==15*60*1000||!idPattern.test(String(event.contactId||'')))throw new SetupBookingError('No encontramos una llamada futura válida con Moisses. Revisa tu reserva.');
  const {contact}=await get(`/contacts/${encodeURIComponent(event.contactId)}`);
  if(contact?.locationId!==setupCalendar.locationId||String(contact?.email||'').trim().toLowerCase()!==String(email).trim().toLowerCase())throw new SetupBookingError('La reserva debe usar el mismo correo de contacto del formulario.');
  let meetingUrl;
  try{const url=new URL(event.address);if(url.protocol==='https:'&&url.hostname==='meet.google.com'&&/^\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(url.pathname))meetingUrl=`${url.origin}${url.pathname}`;}catch{/* The booking stays valid if the provider has not attached a Meet link yet. */}
  return {appointmentId:event.id,startTime:new Date(start).toISOString(),endTime:new Date(end).toISOString(),timeZone:setupCalendar.timeZone,...(meetingUrl?{meetingUrl}:{})};
}
