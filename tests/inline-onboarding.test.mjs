import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareInlineConfiguration,inlineSuggestionContext} from '../lib/inline-onboarding.mjs';
import {normalizeStepPlans} from '../lib/onboarding-plan.mjs';
import {reviewFixture} from './fixtures/assistant-review.mjs';
import {publicAssistantPreview} from '../scripts/public-assistant-preview.mjs';
const analysis={...reviewFixture,fields:[...reviewFixture.fields,{key:'businessEmail',value:'hello@example.com'},{key:'contactPhone',value:'+34 911222333'},{key:'primaryLanguage',value:'Inglés'},{key:'location',value:'Madrid y Barcelona, España'}],stepPlans:normalizeStepPlans([{section:1,decisions:[{field:'mainService',values:['Vídeo corporativo'],status:'suggested'}]}])};
test('inline preparation maps the full six-step plan, public contact and language into the canonical form',()=>{
 const patch=prepareInlineConfiguration(analysis);
 assert.equal(JSON.parse(patch.assistantStepPlans).flatMap(p=>p.decisions).length,89);
 assert.equal(patch.contactEmail,'hello@example.com');assert.equal(patch.contactPhone,'+34 911222333');
 assert.equal(patch.primaryLanguage,'Inglés');assert.ok(patch.additionalLanguages.includes('Español'));
 assert.deepEqual(patch.mainService,['Vídeo corporativo']);
 for(const field of ['ticket','monthlyCapacity','ownerName','contactName','approvalOwner'])assert.ok(!patch[field]);
 for(const field of ['accuracy','terms','ghlPreparationAuthorization'])assert.equal(patch[field],false);
});
test('reconfiguring the same company preserves manual answers; a different website never carries them',()=>{
 const current={website:analysis.website,contactName:'Persona elegida',bookingName:'Reunión editada',logoUrl:'https://example.com/chosen.png',servicePrices:'[{"service":"Podcast","amount":"3200","currency":"EUR","basis":"Por proyecto"}]',mainService:['Podcast'],leadQuestionConfig:'[{"question":"Mi pregunta"}]',leadQuestionLanguage:'Inglés',terms:true};
 const same=prepareInlineConfiguration(analysis,current);assert.equal(same.contactName,current.contactName);assert.equal(same.bookingName,current.bookingName);assert.equal(same.logoUrl,current.logoUrl);assert.equal(same.servicePrices,current.servicePrices);assert.deepEqual(same.mainService,['Podcast']);assert.equal(same.leadQuestionConfig,current.leadQuestionConfig);assert.equal(same.leadQuestionLanguage,'Inglés');assert.equal(same.terms,false);
 const other=prepareInlineConfiguration({...analysis,website:'https://other.example/'},current);assert.ok(!other.contactName);assert.ok(!other.bookingName);assert.notEqual(other.logoUrl,current.logoUrl);assert.notEqual(other.servicePrices,current.servicePrices);assert.notEqual(other.leadQuestionConfig,current.leadQuestionConfig);
});
test('contextual options use current commercial choices without sharing private answers',()=>{
 const context=inlineSuggestionContext({companyName:'Estudio',description:'Descripción pública',mainService:['Podcast'],targetCountries:['España'],ownerName:'Persona privada',ticket:'9800',approvalOwner:'Responsable privado',terms:true});
 assert.match(context.description,/Podcast/);assert.match(context.description,/no son hechos publicados/);
 const text=JSON.stringify(context);for(const secret of ['Persona privada','9800','Responsable privado'])assert.ok(!text.includes(secret));
});
test('local public relay rejects writes, cross-site requests, extra paths and oversized bodies',async()=>{
 const call=()=>{throw Error('must not connect');};
 for(const request of [new Request('http://localhost:8130/api/onboarding',{method:'POST'}),new Request('http://localhost:8130/api/onboarding/assistant',{method:'POST',headers:{origin:'https://other.example'}}),new Request('http://localhost:8130/api/onboarding/assistant',{method:'DELETE'})])assert.ok((await publicAssistantPreview(request,{call})).status>=400);
 assert.equal((await publicAssistantPreview(new Request('http://localhost:8130/api/onboarding/assistant',{method:'POST',body:'a'.repeat(60001)}),{call})).status,413);
});
test('local relay connects only to the existing public assistant without browser credentials or redirects',async()=>{
 let sent;
 const response=await publicAssistantPreview(new Request('http://localhost:8130/api/onboarding/assistant',{method:'POST',headers:{authorization:'not-forwarded',cookie:'not-forwarded'},body:'{"website":"https://example.com"}'}),{call:async(url,options)=>{sent={url,options};return Response.json({ok:true});}});
 assert.equal(response.status,200);assert.equal(sent.url,'https://onboarding.focusbusinesslab.es/api/onboarding/assistant');assert.equal(sent.options.redirect,'manual');assert.ok(!sent.options.headers.authorization);assert.ok(!sent.options.headers.cookie);
});

test('every retained customer question remains editable, including Radar and custom domains',async()=>{
 const {auditOnboardingFields}=await import('../scripts/audit-onboarding-fields.mjs');
 const {customerQuestionnaire}=await import('../lib/onboarding-customer.mjs');
 const fields=new Set((await auditOnboardingFields()).map(c=>c.field));
 // These controls are rendered by the extracted domain, connections and question components.
 const {readFile}=await import('node:fs/promises');
 const questionsUi=await readFile(new URL('../app/components/CustomerQuestionsReview.tsx',import.meta.url),'utf8');
 assert.match(questionsUi,/onChange\('additionalLeadQuestions',e.target.value\)/);
 fields.add('additionalLeadQuestions');
 for(const field of ['domainOption1','toolsToConnect','leadFields'])fields.add(field);
 assert.deepEqual(customerQuestionnaire().filter(q=>!fields.has(q.field)).map(q=>q.field),[]);
});
import {approvedInlineGroups,inlineApprovalValue} from '../lib/inline-onboarding.mjs';
test('section approval persists in the draft and becomes pending when its own data changes',()=>{
 const data={logoUrl:'https://example.com/logo.png',brandPrimaryColor:'#AABBCC',socialProfiles:'[]'};
 data.assistantApprovals=inlineApprovalValue(data,'brand',true);
 assert.deepEqual(approvedInlineGroups(JSON.parse(JSON.stringify(data))),['brand']);
 assert.deepEqual(approvedInlineGroups({...data,contactRole:'Nuevo cargo'}),['brand']);
 assert.deepEqual(approvedInlineGroups({...data,brandPrimaryColor:'#000000'}),[]);
 assert.deepEqual(approvedInlineGroups({...data,assistantApprovals:inlineApprovalValue(data,'brand',false)}),[]);
});

import {hasAdditionalEmail,updateInlineField,automaticStepPatch} from '../lib/inline-onboarding.mjs';
test('optional second email uses the existing contact field and restores the primary when switched off',()=>{
 let data={businessEmail:'main@example.test',contactEmail:'main@example.test'};
 assert.equal(hasAdditionalEmail(data),false);
 data=updateInlineField(data,'businessEmail','updated@example.test');assert.equal(data.contactEmail,'updated@example.test');
 data=updateInlineField(data,'additionalEmailEnabled',true);assert.equal(hasAdditionalEmail(data),true);assert.equal(data.contactEmail,'');
 data=updateInlineField(data,'contactEmail','other@example.test');data=updateInlineField(data,'businessEmail','primary@example.test');assert.equal(data.contactEmail,'other@example.test');
 data=updateInlineField(data,'additionalEmailEnabled',false);assert.equal(data.contactEmail,'primary@example.test');assert.equal(hasAdditionalEmail(data),false);
});

test('changing the booking contact clears the old reference without affecting unrelated edits',()=>{
 const data={businessEmail:'one@example.test',contactEmail:'one@example.test',setupAppointmentId:'APPOINTMENT_TEST_123456',setupAppointmentStart:'2099-01-01T10:00:00Z'};
 assert.equal(updateInlineField(data,'description','Edited').setupAppointmentId,data.setupAppointmentId);
 assert.equal(updateInlineField(data,'businessEmail',' ONE@example.test ').setupAppointmentId,data.setupAppointmentId);
 assert.equal(updateInlineField(data,'businessEmail','two@example.test').setupAppointmentId,'');
 assert.equal(updateInlineField({...data,additionalEmailEnabled:true},'contactEmail','other@example.test').setupAppointmentStart,'');
});
test('the optional contact name stays in sync without replacing an explicitly different contact',()=>{
 let data=updateInlineField({},'ownerName','Nombre elegido');assert.equal(data.contactName,'Nombre elegido');
 data=updateInlineField(data,'contactName','Nuevo nombre');assert.equal(data.ownerName,'Nuevo nombre');
 data=updateInlineField({...data,contactName:'Otra persona'},'ownerName','Nombre revisado');assert.equal(data.contactName,'Otra persona');
});
test('automatic answers ignore retired campaign preferences and preserve private data and existing answers',()=>{
 const data={website:'https://example.com',responseTime:'En 24 horas',landingVslChoice:'Pendiente de decidir'};
 const options=[{field:'responseTime',options:[{mode:'value',value:'En 1 hora'}]},{field:'assignment',options:[{mode:'value',value:'Según el servicio solicitado'}]},{field:'salesCycle',options:[{mode:'value',value:'1–2 semanas'}]},{field:'contactName',options:[{mode:'value',value:'Nombre inventado'}]},{field:'terms',options:[{mode:'value',value:'true'}]},{field:'landingVslChoice',options:[{mode:'value',value:'No'}]}];
 assert.deepEqual(automaticStepPatch(2,data,options),{});
 assert.deepEqual(automaticStepPatch(3,data,options),{});
});
test('custom language and timezone choices survive reanalysis of the same company',()=>{
 const current={website:analysis.website,primaryLanguage:'Euskera',additionalLanguages:['Neerlandés'],timezone:'America/Lima',languageCustomOptions:'["Euskera","Neerlandés"]',timezoneCustomOptions:'["America/Lima"]'};
 const patch=prepareInlineConfiguration(analysis,current);assert.equal(patch.primaryLanguage,'Euskera');assert.deepEqual(patch.additionalLanguages,['Neerlandés']);assert.equal(patch.timezone,'America/Lima');assert.equal(patch.languageCustomOptions,current.languageCustomOptions);
});
import {normalizeFontName} from '../lib/assistant-config.ts';
test('font suggestions store only the usable family name',()=>{
 assert.equal(normalizeFontName('No publicada (sugerida: Montserrat)'),'Montserrat');assert.equal(normalizeFontName('Avenir Next'),'Avenir Next');
 const patch=prepareInlineConfiguration({...analysis,fields:[...analysis.fields,{key:'headingFont',value:'No publicada (sugerida: Montserrat)'}]});assert.equal(patch.headingFont,'Montserrat');
});
test('automatic replies cannot claim an existing account or video that was never confirmed',()=>{
 assert.deepEqual(automaticStepPatch(2,{},[{field:'landingVslChoice',options:[{mode:'value',value:'Sí, ya tenemos el vídeo'},{mode:'value',value:'No'}]}]),{});
});
test('an explicitly empty optional email stays empty during reanalysis and never transfers to another company',()=>{
 const current={website:analysis.website,additionalEmailEnabled:true,contactEmail:''};const patch=prepareInlineConfiguration(analysis,current);assert.equal(patch.contactEmail,'');assert.equal(patch.additionalEmailEnabled,true);
 assert.equal(prepareInlineConfiguration({...analysis,website:'https://other.example/'},current).additionalEmailEnabled,false);
});
