import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createAssistantService} from '../scripts/assistant-service.mjs';
import {generateLeadQuestions} from '../scripts/context-help.mjs';
import {publicAssistantPreview} from '../scripts/public-assistant-preview.mjs';
import {checkedLeadQuestions,leadQuestionIssues,requiredLeadFields} from '../lib/lead-question-rules.mjs';
import {activeLeadFormPayload,leadFormSubmissionIssues,editLeadForm,generatedLeadForms,chooseLeadForm,leadFormVariants,leadFormContext} from '../lib/lead-form-options.mjs';
import {customerConnections} from '../lib/onboarding-customer.mjs';
import {hasLeadBrief,leadFormPrepared} from '../lib/lead-form-options.mjs';
const service={question:'¿Qué servicio necesitas?',type:'Selección única',options:['Vídeo','Animación','Otro'],required:false};
const explanation={question:'Describe brevemente el proyecto que quieres realizar',type:'Respuesta corta',options:[],required:false};

test('the hosted assistant rejects an empty brief before generation or consuming its request allowance',async t=>{
 let calls=0;
 const token='test-only-'.repeat(5),server=createAssistantService({env:{ASSISTANT_SERVICE_TOKEN:token},questions:async()=>{calls++;return {ok:true,questions:[service]};}});
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.closeAllConnections();server.close();});
 const url=`http://127.0.0.1:${server.address().port}/api/onboarding/assistant`;
 for(let i=0;i<32;i++){
  const response=await fetch(url,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({action:'lead_questions',brief:' \n '})});
  assert.equal(response.status,400);
 }
 assert.equal(calls,0);
 const valid=await fetch(url,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({action:'lead_questions',brief:'Quiero conocer el servicio'})});
 assert.equal(valid.status,200);assert.equal(calls,1);
});

test('no text means no provider call, including variants and translation',async()=>{
 let calls=0;
 for(const brief of [undefined,'',' \n\t '])for(const extra of [{},{translate:true},{revision:'Haz una variante'}]){
  assert.equal(hasLeadBrief({leadQuestionBrief:brief}),false);
  await assert.rejects(generateLeadQuestions({brief,count:1,questions:[service],context:{companyName:'Kuro'},...extra},{complete:async()=>{calls++;return {questions:[service]};}}),/Primero escribe/);
  const response=await publicAssistantPreview(new Request('http://localhost:8130/api/onboarding/assistant',{method:'POST',body:JSON.stringify({action:'lead_questions',contract:'lead-form-v2',brief,...extra})}),{call:async()=>{calls++;throw Error('must not connect');}});
  assert.equal(response.status,400);
 }
 assert.equal(calls,0);
});

test('legacy automatic questions stay dormant until generation from the current client text',()=>{
 const old={leadQuestionPreset:'brief',leadQuestionConfig:JSON.stringify([service]),leadQuestionVariants:JSON.stringify({brief:[service]}),additionalLeadQuestions:'Old automatic answer'};
 for(const values of [old,{...old,leadQuestionBrief:'  '},{...old,leadQuestionBrief:'Necesito conocer el servicio'}]){
  assert.equal(leadFormPrepared(values),false);assert.equal(activeLeadFormPayload(values).leadQuestionConfig,'[]');assert.equal(activeLeadFormPayload(values).additionalLeadQuestions,'');
 }
 const prepared={...old,leadQuestionBrief:'Necesito conocer el servicio',leadQuestionSourceText:'Necesito conocer el servicio'};
 assert.equal(leadFormPrepared(prepared),true);assert.equal(JSON.parse(activeLeadFormPayload(prepared).leadQuestionConfig).length,1);
 assert.equal(leadFormPrepared({...prepared,leadQuestionBrief:'Ahora necesito conocer la fecha'}),false);
});
test('a brief and revision reach the generator with public business context only; text answers are supported',async()=>{
 let received;
 const result=await generateLeadQuestions({count:4,brief:'Necesito saber qué vídeo quieren y para cuándo.',revision:'Deja dos preguntas y pide explicar el proyecto.',questions:[service],context:{companyName:'Kuro',contactEmail:'private@example.test'}},{complete:async(prompt,input,schema)=>{received={prompt,input,schema};return {questions:[service,explanation]};}});
 assert.match(received.input.brief,/qué vídeo/);assert.match(received.input.revision,/dos preguntas/);assert.equal(received.input.questions.length,1);assert.deepEqual(received.input.context,{companyName:'Kuro'});
 assert.match(received.prompt,/Meta/);assert.equal(result.questions.length,2);assert.ok(result.questions.every(q=>q.required));assert.deepEqual(result.questions[1].options,[]);
});
test('every list ends with one translated Other, including legacy optional multi-choice questions',()=>{
 const questions=checkedLeadQuestions([{...service,type:'Selección múltiple',options:['Otro','Vídeo','Other','Animación']}],'Inglés');
 assert.deepEqual(questions,[{question:service.question,type:'Selección única',options:['Vídeo','Animación','Other'],required:true}]);
 assert.equal(leadQuestionIssues([explanation]).length,0);
});
test('new forms cannot remove native contacts or keep optional flags, and none ignores stale questions',()=>{
 const values={leadQuestionBrief:'Servicio y proyecto',leadQuestionSourceText:'Servicio y proyecto',leadQuestionPreset:'custom',leadFields:[],leadQuestionConfig:JSON.stringify([service,explanation])};
 const payload=activeLeadFormPayload(values);assert.deepEqual(payload.leadFields,requiredLeadFields);assert.ok(JSON.parse(payload.leadQuestionConfig).every(q=>q.required));
 assert.deepEqual(activeLeadFormPayload({...values,leadQuestionPreset:'none'}).leadQuestionConfig,'[]');
 assert.deepEqual(leadFormSubmissionIssues({...values,leadQuestionPreset:'none',leadQuestionConfig:'broken'}),[]);
 const draft=customerConnections({...values,leadQuestionConfig:JSON.stringify([{...service,question:''}]),additionalLeadQuestions:'Texto conservado'},{submission:false});assert.equal(JSON.parse(draft.leadQuestionConfig)[0].question,'');assert.equal(draft.additionalLeadQuestions,'Texto conservado');assert.deepEqual(draft.leadFields,requiredLeadFields);
});
test('manual edits become a custom version while eight/four originals survive; empty question edits are retained',()=>{
 const original=Array.from({length:8},(_,i)=>({...service,question:`¿Qué necesitas para el proyecto ${i+1}?`}));
 const values={leadQuestionBrief:'Servicio y proyecto',...generatedLeadForms({leadQuestionBrief:'Servicio y proyecto'},original)},edited={...values,...editLeadForm(values,[explanation,{...service,question:''}])};
 assert.equal(edited.leadQuestionPreset,'custom');assert.equal(JSON.parse(edited.leadQuestionConfig).length,2);assert.match(leadFormSubmissionIssues(edited)[0],/escribe/);
 assert.equal(leadFormVariants(edited).qualified.length,8);assert.equal(JSON.parse(chooseLeadForm(edited,'brief').leadQuestionConfig).length,4);
 const brief={...edited,...chooseLeadForm(edited,'brief')};assert.equal(JSON.parse(chooseLeadForm(brief,'custom').leadQuestionConfig).length,2);
});
test('duplicate contact questions, sensitive data and oversized forms cannot be approved or submitted',()=>{
 for(const question of ['¿Cuál es tu correo electrónico?','¿Cuál es tu teléfono?','¿Cuál es tu DNI?','¿Cuáles son tus ingresos personales?'])assert.throws(()=>checkedLeadQuestions([{...service,question}]),/datos|contacto/);
 assert.throws(()=>checkedLeadQuestions(Array(13).fill(service)),/hasta 12/);
 assert.throws(()=>checkedLeadQuestions([{...service,question:''}]),/escribe/);
 assert.deepEqual(leadFormSubmissionIssues({leadQuestionBrief:'Servicio',leadQuestionSourceText:'Servicio',leadQuestionConfig:'[{"options":[]}]'}),['Revisa las preguntas de Captación antes de continuar.']);
 assert.doesNotThrow(()=>checkedLeadQuestions([{...service,question:'¿Se usará el vídeo en campañas de email marketing?'}]));
});
test('the local v2 contract uses the existing assistant without secrets and validates its editable proposal',async()=>{
 let forwarded;
 const request=()=>new Request('http://localhost:8130/api/onboarding/assistant',{method:'POST',body:JSON.stringify({action:'lead_questions',contract:'lead-form-v2',count:2,brief:'Quiero conocer el servicio y el proyecto',questions:[],context:{companyName:'Kuro',contactPhone:'private'}})});
 const response=await publicAssistantPreview(request(),{call:async(url,init)=>{forwarded={url,init,body:JSON.parse(init.body)};return Response.json({ok:true,updates:[{field:'leadQuestionConfig',value:JSON.stringify([service,explanation])}]});}});
 const result=await response.json();assert.equal(response.status,200);assert.equal(result.questions.length,2);assert.ok(result.questions.every(q=>q.required));
 assert.equal(forwarded.body.action,'help');assert.match(forwarded.body.message,/exactamente 2/);assert.match(forwarded.body.context.goal,/conocer/);assert.deepEqual(forwarded.body.context.values,{companyName:'Kuro',leadQuestionBrief:'Quiero conocer el servicio y el proyecto'});assert.equal(forwarded.init.redirect,'manual');assert.ok(!forwarded.init.headers.authorization);
 const failed=await publicAssistantPreview(request(),{call:async()=>Response.json({ok:true,updates:[]})});assert.equal(failed.status,503);assert.equal((await failed.json()).ok,false);
});

test('question generation combines the website analysis with earlier offer and audience answers, excluding technical settings',async()=>{
 const values={companyName:'Kuro',website:'https://kurodigitalstudio.com/',description:'Producción audiovisual y dirección creativa',mainService:['Motion graphics'],sectors:['Moda'],targetCity:'Barcelona',targetCountries:['España'],idealProfileDetail:'Marcas con equipo de marketing',decisionMaker:'Dirección de marketing',minimumBudget:'3000 EUR por proyecto',portfolioHighlights:'Piezas de producto',campaignObjective:'Obsolete objective',landingVslNotes:'Technical notes',businessEmail:'private@example.test',contactPhone:'private'};
 const context=leadFormContext(values);assert.deepEqual(context.sectors,['Moda']);assert.deepEqual(context.mainService,['Motion graphics']);assert.equal(context.targetCity,'Barcelona');assert.match(context.idealProfileDetail,/Marcas/);assert.match(context.minimumBudget,/3000/);
 for(const key of ['campaignObjective','landingVslNotes','businessEmail','contactPhone'])assert.ok(!Object.hasOwn(context,key));
 let received;
 await generateLeadQuestions({count:1,brief:'Quiero saber en qué fecha necesitan la animación',context},{complete:async(_prompt,input)=>{received=input;return {questions:[{...service,question:'¿Cuándo necesitas recibir la animación?'}]};}});
 assert.match(received.brief,/fecha/);assert.deepEqual(received.context,context);
});
