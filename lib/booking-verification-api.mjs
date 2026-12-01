import {verifySetupBooking,SetupBookingError} from './setup-booking.mjs';
const attempts=new Map();
export async function bookingVerificationResponse(request,dependencies={}){
  const headers={'Cache-Control':'no-store'};
  if(request.method!=='POST')return Response.json({ok:false},{status:405,headers});
  if(request.headers.get('sec-fetch-site')==='cross-site'||request.headers.get('origin')&&request.headers.get('origin')!==new URL(request.url).origin)return Response.json({ok:false},{status:403,headers});
  try{
    const text=await request.text();if(text.length>1000)return Response.json({ok:false},{status:413,headers});
    const input=JSON.parse(text);
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(request.headers.get('cf-connecting-ip')||'local')))).map(x=>x.toString(16).padStart(2,'0')).join('');
    const now=Date.now(),recent=(attempts.get(digest)||[]).filter(t=>now-t<60000);if(recent.length>=6)return Response.json({ok:false,error:'Espera un minuto antes de volver a comprobar.'},{status:429,headers});
    if(attempts.size>=1000)attempts.clear();attempts.set(digest,[...recent,now]);
    const booking=await verifySetupBooking({appointmentId:String(input.appointmentId||''),email:String(input.email||'')},dependencies);
    return Response.json({ok:true,booking},{headers});
  }catch(error){return Response.json({ok:false,error:error instanceof SetupBookingError?error.message:'No pudimos comprobar la reserva. Tu avance se conserva.'},{status:error instanceof SetupBookingError?error.status:503,headers});}
}
