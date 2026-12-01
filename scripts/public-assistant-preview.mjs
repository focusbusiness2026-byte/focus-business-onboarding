// Loopback-only preview of the existing public assistant. No cookies, secrets,
// onboarding writes or arbitrary destinations are forwarded.
import {analyzeSourceLinks} from "../lib/onboarding-sources.mjs";
import {progressResponse,readAssistantResponse} from '../lib/assistant-progress.mjs';
import {generateLeadQuestions} from './context-help.mjs';
export async function publicAssistantPreview(request,{call=fetch}={}){
  const input=new URL(request.url),origin=request.headers.get("origin");
  const deny=status=>Response.json({ok:false,error:"La revisión local no admite esta solicitud."},{status});
  if(!["localhost","127.0.0.1"].includes(input.hostname)||input.protocol!=="http:"||(origin&&origin!==input.origin)||request.headers.get("sec-fetch-site")==="cross-site")return deny(403);
  if(!/^\/api\/onboarding\/(?:assistant(?:\/logo)?|assets\/[a-f0-9]{24}\.(?:png|jpg|webp|gif|svg))$/.test(input.pathname))return deny(403);
  if(!["GET","POST"].includes(request.method)||request.method==="POST"&&input.pathname!=="/api/onboarding/assistant")return deny(405);
  const body=request.method==="POST"?await request.text():undefined;
  if(body&&new TextEncoder().encode(body).length>60000)return deny(413);
  const target=new URL(input.pathname+input.search,"https://onboarding.focusbusinesslab.es");
  if(request.method==="POST"){
    let payload;try{payload=JSON.parse(body);}catch{return deny(400);}
    if(payload.action==='lead_questions'&&(typeof payload.brief!=='string'||!payload.brief.trim()))return Response.json({ok:false,error:'Primero escribe qué quieres saber de tus contactos.'},{status:400});
    if(payload.action==='lead_questions'&&payload.contract==='lead-form-v2'){
      // Reuse the existing assistant's editable-question capability during local review.
      // The new contract is validated locally; no credentials or deployment are needed.
      try{return Response.json(await generateLeadQuestions(payload,{complete:async(_prompt,input,schema)=>{
        const maximum=schema.properties.questions.maxItems,minimum=schema.properties.questions.minItems;
        const message=`Actualiza leadQuestionConfig con ${minimum===maximum?'exactamente '+minimum:'entre '+minimum+' y '+maximum} preguntas en ${String(payload.language||'Español').slice(0,50)} para captar clientes. ${payload.translate?'Traduce exactamente las preguntas actuales, cada opción y su orden sin añadir ni quitar.':input.revision?'Aplica los cambios de changes a currentQuestions, conservando lo demás.':'Genera las preguntas a partir de goal, writtenQuestions y la empresa.'} Devuelve la propuesta en updates, campo leadQuestionConfig, con value JSON de [{question,type,options,required}]. Usa Selección única para listas de opciones (2-8 respuestas breves, Otro traducido siempre al final); Respuesta corta con options [] cuando no se pueda elegir de una lista. Todas required:true. No incluyas nombre, teléfono, email ni otros campos que Meta ya ofrece como información prerrellenada. No solicites salud, ingresos o deudas personales, datos bancarios, identidad, religión, política, etnia, orientación sexual, antecedentes, seguros ni claves. Preguntas de hasta200 caracteres y opciones hasta120. No publiques ni guardes el formulario.`;
        const remote=await call(target.href,{method:'POST',headers:{'Content-Type':'application/json',Origin:target.origin},body:JSON.stringify({action:'help',scope:'onboarding',message,context:{values:{...input.context,leadQuestionBrief:input.brief},goal:input.brief,changes:input.revision,writtenQuestions:input.sourceText,currentQuestions:input.questions.map(q=>JSON.stringify(q))}}),redirect:'manual',signal:AbortSignal.timeout(115000)});
        if(!remote.ok)throw Error('unavailable');
        const result=await remote.json(),update=result.updates?.find(item=>item.field==='leadQuestionConfig');
        if(!result.ok||!update)throw Error('incomplete');
        return {questions:JSON.parse(update.value)};
      }}),{headers:{'Cache-Control':'no-store'}});}catch{return Response.json({ok:false,error:'No pudimos preparar tus preguntas. Conservamos las anteriores; puedes intentarlo de nuevo.'},{status:503});}
    }
    if(!payload.action&&Array.isArray(payload.links)&&payload.stream===true){
      return progressResponse(emit=>analyzeSourceLinks(payload.links,{onEvent:emit,analyze:async(website,{primary})=>{
        const response=await call(target.href,{method:'POST',headers:{'Content-Type':'application/json',Origin:target.origin},body:JSON.stringify({website,stream:true}),redirect:'manual',signal:AbortSignal.timeout(300000)});
        if(!response.ok)throw Error('unavailable');return readAssistantResponse(response,primary?emit:()=>{});
      }}));
    }
    if(!payload.action&&Array.isArray(payload.links)){
      try{return Response.json(await analyzeSourceLinks(payload.links,{analyze:async website=>{
        const response=await call(target.href,{method:"POST",headers:{"Content-Type":"application/json",Origin:target.origin},body:JSON.stringify({website}),redirect:"manual",signal:AbortSignal.timeout(300000)});
        if(!response.ok)throw Error("unavailable");return response.json();
      }}),{headers:{"Cache-Control":"no-store"}});}catch(error){return Response.json({ok:false,error:error.message},{status:422});}
    }
  }
  const response=await call(target.href,{method:request.method,headers:{"Content-Type":"application/json",Origin:target.origin},body,redirect:"manual",signal:AbortSignal.timeout(300000)});
  if(!response.ok)return Response.json({ok:false,error:"No hemos podido preparar esta solicitud. Tu borrador sigue guardado."},{status:response.status>=400&&response.status<500?response.status:503});
  return new Response(response.body,{status:response.status,headers:{"Content-Type":response.headers.get("content-type")||"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
}
