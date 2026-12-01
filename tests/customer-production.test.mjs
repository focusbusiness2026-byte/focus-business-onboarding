import assert from "node:assert/strict";
import test from "node:test";
import {answerContextHelp} from "../scripts/context-help.mjs";
import {once} from "node:events";
import {readFile} from "node:fs/promises";
import {customerPatch,customerError,onboardingDraftKey,customerQuestionLanguage} from "../lib/customer-journey.mjs";
import {proxyAssistant} from "../lib/assistant-proxy.mjs";
import {createAssistantService} from "../scripts/assistant-service.mjs";
import {readAssistantResponse} from '../lib/assistant-progress.mjs';

test("a single contact is reused without overwriting another assigned person or approving consent",()=>{
  const input={contactName:"Cliente",businessEmail:"contacto@example.com",accuracy:false,terms:false,ghlPreparationAuthorization:false};
  assert.deepEqual(customerPatch(input),{...input,leadQuestionLanguage:"Español",contactEmail:input.businessEmail,ownerName:"Cliente"});
  assert.equal(customerPatch({...input,ownerName:"Otra persona"}).ownerName,"Otra persona");
});

test("an English website cannot label initial Spanish lead questions as translated",()=>{
  assert.equal(customerQuestionLanguage({primaryLanguage:"Inglés"}),"Español");
  assert.equal(customerQuestionLanguage({primaryLanguage:"Inglés",leadQuestionLanguage:"Francés"}),"Francés");
  assert.equal(customerPatch({primaryLanguage:"Inglés"}).leadQuestionLanguage,"Español");
});

test("production preserves its existing draft key and isolates the technical local review",()=>{
  assert.equal(onboardingDraftKey("onboarding.focusbusinesslab.es"),"focus-productora-draft");
  assert.equal(onboardingDraftKey("localhost"),"focus-productora-review-draft");
});

test("customer screens omit technical provider labels and retain explicit manual editing",async()=>{
  for(const file of ["OnboardingAssistant","FullQuestionnaire","SixStepPlan","ContextHelp","FullConfigurationSummary"]){
    const source=await readFile(new URL(`../app/components/${file}.tsx`,import.meta.url),"utf8");
    assert.doesNotMatch(source,/ChatGPT|OpenAI|\bGPT\b|analizando datos|tokens en este/i,file);
    assert.doesNotMatch(source,/Ã|Â·|â€¦/,file);
    if(file==="FullConfigurationSummary")assert.doesNotMatch(source,/con respuesta|section\.answered|section\.pending/);
  }
  assert.doesNotMatch(customerError(),/API|GPT|servidor local/i);
});

test("production proxy fails closed, blocks foreign origins, caps requests and hides private upstream errors",async()=>{
  const env={ASSISTANT_SERVICE_URL:"https://private.example",ASSISTANT_SERVICE_TOKEN:"private-value"};
  const request=(body="{}",origin="https://onboarding.example")=>new Request("https://onboarding.example/api/onboarding/assistant",{method:"POST",headers:{"Content-Type":"application/json",origin},body});
  assert.equal((await proxyAssistant(request(),{env:{}})).status,503);
  assert.equal((await proxyAssistant(request("{}","https://foreign.example"),{env})).status,403);
  assert.equal((await proxyAssistant(request("x".repeat(60001)),{env})).status,413);
  const response=await proxyAssistant(request(),{env,call:async()=>new Response("private-value exception",{status:500})});
  assert.equal(response.status,503);assert.doesNotMatch(await response.text(),/private-value|exception/);
  await proxyAssistant(request(),{env,call:async(url,options)=>{assert.equal(typeof url,"string");assert.equal(url,"https://private.example/api/onboarding/assistant");assert.equal(options.redirect,"manual");assert.equal(options.headers.Authorization,"Bearer private-value");return Response.json({ok:true});}});
  const redirected=await proxyAssistant(request(),{env,call:async()=>new Response(null,{status:302,headers:{Location:"https://another.example"}})});
  assert.equal(redirected.status,503);assert.equal(redirected.headers.get("Location"),null);
});

test("production service requires authentication, limits consumption, routes actions and never writes onboarding records",async(t)=>{
  const token="a".repeat(40);let calls=0;
  const service=createAssistantService({env:{ASSISTANT_SERVICE_TOKEN:token},analyze:async website=>{calls++;return{ok:true,website};},pending:async()=>({ok:true,options:[]})});
  service.listen(0,"127.0.0.1");await once(service,"listening");t.after(()=>{service.closeAllConnections();service.close();});
  const base=`http://127.0.0.1:${service.address().port}`;
  const health=await fetch(base+"/health");assert.equal(health.status,200);assert.deepEqual(await health.json(),{ok:true});
  const send=(path,auth=token,body={website:"https://example.com"})=>fetch(base+path,{method:"POST",headers:{Authorization:`Bearer ${auth}`,"Content-Type":"application/json","X-Assistant-Client":"test"},body:JSON.stringify(body)});
  assert.equal((await send("/api/onboarding/assistant","wrong")).status,401);
  assert.equal((await send("/api/onboarding")).status,404);
  assert.equal((await send("/api/onboarding/assistant",token,{action:"pending_options",fields:["ticket"]})).status,200);
  for(let i=0;i<9;i++)assert.equal((await send("/api/onboarding/assistant")).status,200);
  assert.equal((await send("/api/onboarding/assistant")).status,429);
  assert.equal(calls,9);
});


test("help answers informational questions without proposing unsolicited edits and removes unchanged updates",async()=>{
  const dependencies={env:{OPENAI_API_KEY:"test"},call:async()=>Response.json({output:[{content:[{type:"output_text",text:JSON.stringify({answer:"Los accesos se coordinan después.",updates:[{field:"timezone",label:"Zona horaria",value:"Europe/Madrid"}]})}]}]})};
  const context={values:{timezone:"Europe/Madrid"}};
  const faq=await answerContextHelp({message:"¿Tengo que completar los accesos y la telefonía para terminar?",context},dependencies);
  assert.deepEqual(faq.updates,[]);
  const unchanged=await answerContextHelp({message:"Cambia la zona horaria a Europe/Madrid",context},dependencies);
  assert.deepEqual(unchanged.updates,[]);
  const changed=await answerContextHelp({message:"Cambia la zona horaria a Europe/Madrid",context:{values:{timezone:"America/Lima"}}},dependencies);
  assert.equal(changed.updates[0].field,"timezone");
});

test('authenticated service and production proxy deliver real progress before the analysis finishes',async(t)=>{
  const token='s'.repeat(40);let release;const gate=new Promise(resolve=>{release=resolve;});
  const service=createAssistantService({env:{ASSISTANT_SERVICE_TOKEN:token},analyze:async(website,{onEvent})=>{onEvent({type:'source',message:'Web consultada'});await gate;return{ok:true,website};}});
  service.listen(0,'127.0.0.1');await once(service,'listening');t.after(()=>{release();service.closeAllConnections();service.close();});
  const response=await proxyAssistant(new Request('https://onboarding.example/api/onboarding/assistant',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({website:'https://example.com',stream:true})}),{env:{ASSISTANT_SERVICE_URL:`http://127.0.0.1:${service.address().port}`,ASSISTANT_SERVICE_TOKEN:token}});
  let saw;const seen=new Promise(resolve=>{saw=resolve;});const reading=readAssistantResponse(response,event=>{assert.equal(event.message,'Web consultada');saw();});
  await seen;release();assert.equal((await reading).ok,true);
});
