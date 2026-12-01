import test from 'node:test';
import assert from 'node:assert/strict';
import {leadFormMode,leadFormVariants,chooseLeadForm,generatedLeadForms,hasLeadFormVariants,leadFormContext} from '../lib/lead-form-options.mjs';
import {customerConnections} from '../lib/onboarding-customer.mjs';
import {allLeadQuestions} from '../lib/onboarding.ts';
import {configureOnboarding} from '../lib/configure-onboarding.mjs';
import {prepareInlineConfiguration} from '../lib/inline-onboarding.mjs';
import {normalizeStepPlans} from '../lib/onboarding-plan.mjs';
import {reviewFixture} from './fixtures/assistant-review.mjs';
const questions=Array.from({length:8},(_,i)=>({question:`Pregunta de prueba ${i+1}`,type:'Selección única',options:['Una opción','Otra opción'],required:i<3}));
test('generated forms offer eight, four or no extra questions without losing the other versions',()=>{
 let values={...generatedLeadForms({},questions)};assert.equal(leadFormMode(values),'brief');assert.equal(JSON.parse(values.leadQuestionConfig).length,4);assert.equal(hasLeadFormVariants(values),true);
 values={...values,...chooseLeadForm(values,'qualified')};assert.equal(JSON.parse(values.leadQuestionConfig).length,8);
 values={...values,...chooseLeadForm(values,'none')};assert.deepEqual(JSON.parse(values.leadQuestionConfig),[]);assert.equal(leadFormVariants(values).qualified.length,8);
 values={...values,...chooseLeadForm(values,'brief')};assert.equal(JSON.parse(values.leadQuestionConfig).length,4);
});
test('free text and options are retained in the draft but only the chosen form is sent',()=>{
 let values={leadQuestionBrief:"Servicio y fecha",...generatedLeadForms({leadQuestionBrief:"Servicio y fecha"},questions),additionalLeadQuestions:'¿Tu fecha?\nRespuestas: Este mes | Más adelante'};
 const own=values.additionalLeadQuestions;values={...values,...chooseLeadForm(values,'custom')};assert.equal(customerConnections(values).additionalLeadQuestions,own);
 for(const preset of ['none','brief','qualified']){values={...values,...chooseLeadForm(values,preset)};assert.equal(values.additionalLeadQuestions,own);assert.equal(customerConnections(values).additionalLeadQuestions,'');if(preset==='none')assert.equal(allLeadQuestions(customerConnections({...values,leadQuestionConfig:JSON.stringify(questions)})),'');}
 values={...values,...chooseLeadForm(values,'custom')};assert.equal(values.additionalLeadQuestions,own);
 assert.equal(customerConnections({...values,leadQuestionPreset:'brief'},{submission:false}).additionalLeadQuestions,own);
});
test('legacy questions survive a new generation, while invalid results cannot replace them',()=>{
 const values={leadQuestionConfig:JSON.stringify(questions.slice(0,3))};const next=generatedLeadForms(values,questions);assert.equal(next.leadQuestionPreset,'custom');assert.equal(JSON.parse(next.leadQuestionConfig).length,3);
 const custom=chooseLeadForm({...values,...chooseLeadForm(values,'none')},'custom');assert.equal(JSON.parse(custom.leadQuestionConfig).length,3);assert.equal(custom.additionalLeadQuestions,'');
 assert.throws(()=>generatedLeadForms(values,questions.slice(0,4)));assert.equal(leadFormVariants({leadQuestionVariants:'{}',leadQuestionConfig:'{}'}).brief.length,0);
});
test('website preparation never generates lead questions or carries a bank into another company',async()=>{
 const analysis={...reviewFixture,website:'https://example.com/',stepPlans:normalizeStepPlans()};let generated=0;
 const request=async input=>{if(!input.action)return analysis;if(input.action==='lead_questions'){generated++;assert.equal(input.count,8);return {ok:true,questions};}return {ok:true,options:[]};};
 const first=await configureOnboarding([analysis.website],{}, {request});assert.equal(generated,0);assert.deepEqual(JSON.parse(first.leadQuestionConfig),[]);assert.equal(first.additionalLeadQuestions,'');
 const chosen={...first,...chooseLeadForm(first,'none')};const again=await configureOnboarding([analysis.website],chosen,{request});assert.equal(generated,0);assert.equal(again.leadQuestionPreset,'none');assert.deepEqual(JSON.parse(again.leadQuestionConfig),[]);
 const other=prepareInlineConfiguration({...analysis,website:'https://different.example/'},chosen);assert.ok(!other.leadQuestionVariants);assert.equal(other.leadQuestionPreset,'brief');
 assert.deepEqual(leadFormContext({companyName:'Example',businessEmail:'private@example.test',contactPhone:'private',ownerName:'Private name'}),{companyName:'Example'});
});
