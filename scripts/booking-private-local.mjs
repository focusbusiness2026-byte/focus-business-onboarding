// Loopback-only setup. Credentials never enter logs, source files or browser responses.
// Windows DPAPI protects the local cache for the signed-in Windows user.
import {spawn} from 'node:child_process';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {setupCalendar} from '../lib/setup-booking.mjs';
const file=()=>join(process.env.LOCALAPPDATA||'', 'FocusBusiness','onboarding-booking.credential');
const validKey=key=>typeof key==='string'&&/^pit-[A-Za-z0-9._-]{20,220}$/.test(key);
let cached=null,consumed=false;
const expires=Date.now()+20*60*1000;
function dpapi(bytes,encrypt){
  if(process.platform!=='win32'||!process.env.LOCALAPPDATA)throw Error('Private storage unavailable');
  return new Promise((resolve,reject)=>{
    const script=`Add-Type -AssemblyName System.Security; $data=[Convert]::FromBase64String([Console]::In.ReadToEnd()); $result=[Security.Cryptography.ProtectedData]::${encrypt?'Protect':'Unprotect'}($data,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($result)); [Array]::Clear($data,0,$data.Length); [Array]::Clear($result,0,$result.Length)`;
    const child=spawn('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,stdio:['pipe','pipe','ignore']});
    let output='';child.stdout.on('data',chunk=>{output+=chunk;if(output.length>30000)child.kill();});
    child.once('error',()=>reject(Error('Private storage unavailable')));child.once('exit',code=>{if(code!==0)return reject(Error('Private storage unavailable'));try{resolve(Buffer.from(output.trim(),'base64'));}catch{reject(Error('Private storage unavailable'));}});
    child.stdin.end(Buffer.from(bytes).toString('base64'));
  });
}
export async function localBookingEnvironment(){
  if(cached)return cached;
  try{const protectedBytes=await readFile(file());const plain=await dpapi(protectedBytes,false);const record=JSON.parse(plain.toString('utf8'));plain.fill(0);if(validKey(record.token)&&record.locationId===setupCalendar.locationId&&['v3','2021-04-15'].includes(record.version))cached={FOCUS_GHL_BOOKING_TOKEN:record.token,FOCUS_GHL_API_VERSION:record.version};}catch{ /* An absent or unreadable private cache keeps verification closed. */ }
  return cached||{};
}
export async function configureLocalBooking(key,{call=fetch,persist=true}={}){
  if(!validKey(key))throw Error('No se reconoce la credencial de la integración.');
  const now=Date.now(),paths=[`/calendars/events?locationId=${setupCalendar.locationId}&calendarId=${setupCalendar.id}&startTime=${now}&endTime=${now+86400000}`,`/contacts/search/duplicate?locationId=${setupCalendar.locationId}&email=${encodeURIComponent('servicemanagerbossio@gmail.com')}`];
  let version='v3';
  for(const path of paths){let response=await call(`https://services.leadconnectorhq.com${path}`,{headers:{Authorization:`Bearer ${key}`,Version:version,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(15000)});if(response.status===400&&version==='v3'){version='2021-04-15';response=await call(`https://services.leadconnectorhq.com${path}`,{headers:{Authorization:`Bearer ${key}`,Version:version,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(15000)});}if(!response.ok)throw Error('No se ha podido confirmar el acceso de lectura a citas y contactos.');await response.arrayBuffer();}
  if(persist){const plain=Buffer.from(JSON.stringify({token:key,version,locationId:setupCalendar.locationId}));try{const encrypted=await dpapi(plain,true);await mkdir(join(process.env.LOCALAPPDATA,'FocusBusiness'),{recursive:true});await writeFile(file(),encrypted,{mode:0o600});}finally{plain.fill(0);}}
  cached={FOCUS_GHL_BOOKING_TOKEN:key,FOCUS_GHL_API_VERSION:version};consumed=true;
  return {configured:true,calendarRead:true,contactsRead:true,persisted:persist};
}
export function localSetupAllowed(request,remoteAddress,enabled=process.env.FOCUS_BOOKING_PRIVATE_SETUP==='1'){
  const url=new URL(request.url);
  const directNavigation=request.method==='GET'&&request.headers.get('sec-fetch-mode')==='navigate'&&request.headers.get('sec-fetch-dest')==='document';
  return enabled&&!consumed&&Date.now()<expires&&['localhost','127.0.0.1'].includes(url.hostname)&&/^::1$|^127\.0\.0\.1$|^::ffff:127\.0\.0\.1$/.test(remoteAddress||'')&&(directNavigation||request.headers.get('sec-fetch-site')!=='cross-site'&&(!request.headers.get('origin')||request.headers.get('origin')===url.origin));
}
const page=body=>`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="referrer" content="same-origin"><title>Conexión privada local</title><style>body{font:16px system-ui;background:#081322;color:#f4f4ed;max-width:620px;margin:70px auto;padding:24px}input,button{box-sizing:border-box;width:100%;padding:15px;margin:15px 0}button{background:#e1bb51;border:0;border-radius:8px;font-weight:bold}p{line-height:1.6}</style>${body}</html>`;
export async function privateBookingSetupResponse(request,remoteAddress){
  const headers={'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'"};
  if(!localSetupAllowed(request,remoteAddress))return new Response(page('<h1>Configuración privada cerrada</h1>'),{status:403,headers});
  if(request.method==='GET')return new Response(page('<h1>Conexión privada de reservas</h1><p>Solo en este equipo. La credencial se protege para tu usuario de Windows y no se incluye en el formulario de clientes.</p><form method="post"><label>Credencial de la integración de lectura<input name="credential" type="password" autocomplete="off" required></label><button type="submit">Conectar de forma privada</button></form>'),{headers});
  if(request.method!=='POST'||request.headers.get('origin')!==new URL(request.url).origin)return new Response(page('<h1>Solicitud no admitida</h1>'),{status:403,headers});
  try{const body=await request.text();if(body.length>1000)throw Error('too large');const key=new URLSearchParams(body).get('credential')||'';await configureLocalBooking(key);return new Response(page('<h1>Conexión lista</h1><p>Lectura de citas y contactos comprobada. La credencial está protegida y la configuración privada ya está cerrada.</p>'),{headers});}catch{return new Response(page('<h1>No se pudo confirmar la conexión</h1><p>Revisa la credencial y los dos permisos de lectura de la integración.</p>'),{status:503,headers});}
}
