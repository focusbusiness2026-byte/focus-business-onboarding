import test from 'node:test';
import assert from 'node:assert/strict';
import {customerConnections,customerQuestionnaire,connectionTools,retiredCustomerFields,technicalCaptureFields} from '../lib/onboarding-customer.mjs';
import {whatsappCostAcknowledgement} from '../lib/onboarding-pricing.mjs';
import {configureOnboarding} from '../lib/configure-onboarding.mjs';
import {normalizeStepPlans} from '../lib/onboarding-plan.mjs';
import {reviewFixture} from './fixtures/assistant-review.mjs';
test('the customer journey offers only the four requested connections and never sends retired hidden draft answers',()=>{
 assert.deepEqual(connectionTools,['Google Meet','WhatsApp','Meta Ads','Google Ads']);
 const next=customerConnections({toolsToConnect:['Gmail / Google Workspace','Google Calendar','Telegram','CRM actual','Google Meet','Google Ads'],toolsInUse:['Old CRM'],workflowAutomations:['Old workflow'],metaAdsAccess:'Acceso enviado',callingDisplayNumber:'+123456789',adCampaignHistory:'Todavía no',customDomainEnabled:false,domainOption1:'old.example',existingDomainName:'old.example'});
 assert.deepEqual(next.toolsToConnect,['Google Meet','Google Ads']);for(const field of ['toolsInUse','workflowAutomations','metaAdsAccess','callingDisplayNumber','domainOption1','existingDomainName'])assert.ok(!Object.hasOwn(next,field));assert.equal(next.adCampaignHistory,'Todavía no');assert.ok(!Object.hasOwn(next,'subdomainSetup'));
 assert.ok(customerQuestionnaire().every(q=>!retiredCustomerFields.includes(q.field)));assert.deepEqual(customerQuestionnaire().find(q=>q.field==='toolsToConnect').options,connectionTools);
});
test('WhatsApp price is informational and old acknowledgements never imply acceptance',()=>{
 const current={toolsToConnect:['WhatsApp'],whatsappCostAcceptance:whatsappCostAcknowledgement,whatsappAutomations:['Preparar automatizaciones en la llamada']};
 assert.equal(customerConnections(current).whatsappCostAcceptance,'');assert.deepEqual(customerConnections(current).whatsappAutomations,current.whatsappAutomations);
 const off=customerConnections({...current,toolsToConnect:[]});assert.equal(off.whatsappCostAcceptance,'');assert.deepEqual(off.whatsappAutomations,[]);assert.equal(off.whatsappSetup,'No');
 assert.equal(customerConnections({...current,whatsappCostAcceptance:'I accept an old price'}).whatsappCostAcceptance,'');
});

test('capture asks only for lead questions; technical campaign and landing answers cannot return from older drafts',()=>{
 const draft=Object.fromEntries(technicalCaptureFields.map(field=>[field,'Previous automatic suggestion']));
 const next=customerConnections({...draft,companyName:'Kuro',leadQuestionBrief:'Quiero conocer el tipo de vídeo y la fecha de entrega',leadQuestionPreset:'brief',leadQuestionConfig:'[]'},{submission:false});
 for(const field of technicalCaptureFields)assert.equal(Object.hasOwn(next,field),false,field);
 assert.equal(next.companyName,'Kuro');assert.match(next.leadQuestionBrief,/tipo de vídeo/);
 assert.deepEqual(customerQuestionnaire().filter(q=>q.section===2).map(q=>q.field),['leadFields','additionalLeadQuestions']);
});

test('domains and treatment are absent even when an older draft selected custom settings',()=>{
 const next=customerConnections({companyName:'Kuro',customDomainEnabled:true,subdomainSetup:'Dominio existente',existingDomainName:'example.test',domainOption1:'example.test',domainOption1Status:'Disponible',pronoun:'Tú'},{submission:false});
 for(const field of ['customDomainEnabled','subdomainSetup','existingDomainName','domainOption1','domainOption1Status','pronoun'])assert.ok(!Object.hasOwn(next,field));
 assert.ok(customerQuestionnaire().every(q=>!['subdomainSetup','existingDomainName','domainOption1','pronoun'].includes(q.field)));assert.equal(next.companyName,'Kuro');
});
test('automatic configuration asks only retained questions and cannot accept WhatsApp charges or report campaign history',async()=>{
 const requested=[];const patch=await configureOnboarding(['https://example.com/'],{}, {request:async input=>{if(!input.action)return {...reviewFixture,stepPlans:normalizeStepPlans()};if(input.action==='lead_questions')return {ok:false};requested.push(...input.fields);return {ok:true,options:[]};}});
 assert.ok(requested.every(field=>!retiredCustomerFields.includes(field)));assert.ok(!requested.includes('whatsappCostAcceptance'));assert.ok(!patch.whatsappCostAcceptance);assert.ok(!patch.adCampaignHistory);for(const field of ['accuracy','terms','ghlPreparationAuthorization'])assert.equal(patch[field],false);
});
