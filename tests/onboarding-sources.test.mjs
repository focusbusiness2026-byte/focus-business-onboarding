import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeSourceLinks,analyzeSourceLinks} from '../lib/onboarding-sources.mjs';
import {configureOnboarding} from '../lib/configure-onboarding.mjs';
import {normalizeStepPlans} from '../lib/onboarding-plan.mjs';
import {reviewFixture} from './fixtures/assistant-review.mjs';
import {publicAssistantPreview} from '../scripts/public-assistant-preview.mjs';
import {prepareInlineConfiguration} from '../lib/inline-onboarding.mjs';
const analysis=(website='https://example.com/',name='Acme Studio',fields=[])=>({...reviewFixture,website,fields:[{key:'companyName',value:name},...fields],sources:[website],stepPlans:normalizeStepPlans(),usage:{inputTokens:10,outputTokens:20}});
test('public source links accept websites and social profiles, deduplicate and reject credentials or private URLs',()=>{
 assert.deepEqual(normalizeSourceLinks(['example.com','https://example.com/#top','https://instagram.com/acme/?utm_source=x']),['https://example.com/','https://instagram.com/acme/']);
 for(const value of ['http://localhost','http://127.0.0.1','http://[::1]','https://foo.internal','file:///a','javascript:alert(1)','https://user:pass@example.com','https://example.com:9000','https://example.com/?access_token=private'])assert.throws(()=>normalizeSourceLinks([value]));
 assert.throws(()=>normalizeSourceLinks([]));assert.throws(()=>normalizeSourceLinks(Array.from({length:6},(_,i)=>`https://example.com/${i}`)));
});
test('additional public sources enrich one company and a covered page does not cause another model call',async()=>{
 const calls=[];const result=await analyzeSourceLinks(['https://example.com/','https://example.com/contact','https://instagram.com/acme/'],{analyze:async url=>{calls.push(url);return url.includes('instagram')?analysis(url,'Acme',[{key:'contactPhone',value:'+34 911222333'}]):{...analysis(url,'Acme Studio'),sources:[url,'https://example.com/contact']};}});
 assert.equal(calls.length,2);assert.equal(result.sourceReports.find(r=>r.url.endsWith('/contact')).status,'covered');assert.equal(result.fields.find(f=>f.key==='contactPhone').value,'+34 911222333');assert.match(result.fields.find(f=>f.key==='companySocialLinks').value,/instagram/);assert.equal(result.stepPlans.flatMap(p=>p.decisions).length,89);
});
test('another company is excluded while an unreadable network is reported honestly',async()=>{
 const links=['https://example.com/','https://instagram.com/other/','https://linkedin.com/company/acme/'];
 const result=await analyzeSourceLinks(links,{analyze:async url=>{if(url.includes('linkedin'))throw Error('login');return url.includes('instagram')?analysis(url,'Unrelated Agency',[{key:'businessEmail',value:'wrong@other.example'}]):analysis(url);}});
 assert.equal(result.sourceReports[1].status,'different_company');assert.equal(result.sourceReports[2].status,'unavailable');assert.ok(!JSON.stringify(result.fields).includes('wrong@other.example'));assert.ok(!result.fields.find(f=>f.key==='companySocialLinks').value.includes('/other/'));assert.equal(result.website,links[0]);
});
test('all sources failing or returning an incomplete plan never yields a prepared company',async()=>{
 await assert.rejects(analyzeSourceLinks(['https://example.com/'],{analyze:async()=>{throw Error('blocked');}}),/No pudimos consultar/);
 await assert.rejects(analyzeSourceLinks(['https://example.com/'],{analyze:async()=>({...analysis(),stepPlans:[]})}),/No pudimos consultar/);
});
test('one automatic workflow fills preferences across steps and keeps private answers and consent human',async()=>{
 const phases=[],requests=[];
 const suggestions=[['timezone','Europe/Madrid'],['priceModel','Presupuesto personalizado'],['campaignObjective','Generar solicitudes de presupuesto'],['meetingDuration','30 minutos'],['toolsToConnect','Google Meet'],['approvalOwner','Invented person'],['ticket','3.000–8.000 €']].map(([field,value])=>({field,options:[{mode:'value',value}]}));
 const patch=await configureOnboarding(['https://example.com/'],{}, {onPhase:phase=>phases.push(phase),request:async input=>{requests.push(input);return input.action?{ok:true,options:suggestions}:analysis();}});
 assert.deepEqual(phases,['sources','steps']);assert.equal(patch.timezone,'Europe/Madrid');assert.equal(patch.priceModel,'Presupuesto personalizado');assert.ok(!Object.hasOwn(patch,'campaignObjective'));assert.equal(patch.meetingDuration,'30 minutos');assert.deepEqual(patch.toolsToConnect,['Google Meet']);assert.ok(!patch.approvalOwner);assert.ok(!patch.ticket);assert.deepEqual(JSON.parse(patch.assistantPreparedSections),[0,1,2,3,4,5]);for(const key of ['accuracy','terms','ghlPreparationAuthorization'])assert.equal(patch[key],false);assert.ok(requests.length<=7);
});
test('switching to manual while preparation is running aborts the whole workflow before any result is returned',async()=>{
 const controller=new AbortController();let requests=0;
 await assert.rejects(configureOnboarding(['https://example.com/'],{}, {signal:controller.signal,request:async()=>{requests++;controller.abort();return analysis();}}),{name:'AbortError'});assert.equal(requests,1);
});
test('a suggestions failure preserves a complete draft and makes the limitation visible',async()=>{
 const patch=await configureOnboarding(['https://example.com/'],{}, {request:async input=>{if(input.action)throw Error('temporary');return analysis();}});
 assert.equal(patch.companyName,'Acme Studio');assert.match(patch.assistantPreparationNotice,/manualmente/);assert.equal(JSON.parse(patch.assistantPreparedSections).length,6);
});
test('editing the website of an existing draft cannot transfer the old company into a new analysis',()=>{
 const patch=prepareInlineConfiguration(analysis('https://another.example/','Another Studio'),{website:'https://another.example/',assistantWebsite:'https://old.example/',companyName:'Old client',contactName:'Private person'});
 assert.equal(patch.companyName,'Another Studio');assert.ok(!patch.contactName);
});
test('the local relay handles several links using the existing public API without forwarding browser authentication',async()=>{
 const calls=[];const response=await publicAssistantPreview(new Request('http://localhost:8130/api/onboarding/assistant',{method:'POST',headers:{'content-type':'application/json',cookie:'private',authorization:'private'},body:JSON.stringify({links:['https://example.com/','https://instagram.com/acme/']})}),{call:async(url,options)=>{calls.push({url,options});return Response.json(analysis(JSON.parse(options.body).website,'Acme Studio'));}});
 assert.equal(response.status,200);assert.equal((await response.json()).sourceReports.length,2);assert.equal(calls.length,2);for(const call of calls){assert.equal(call.url,'https://onboarding.focusbusinesslab.es/api/onboarding/assistant');assert.ok(!call.options.headers.cookie);assert.ok(!call.options.headers.authorization);assert.equal(call.options.redirect,'manual');}
});
test('adding social sources enriches an existing draft without dropping its saved profiles',()=>{
 const current={website:'https://example.com/',companySocialLinks:'Instagram: https://instagram.com/acme/',socialProfiles:'[{"network":"Instagram","url":"https://instagram.com/acme/"}]'};
 const patch=prepareInlineConfiguration(analysis('https://example.com/','Acme Studio',[{key:'companySocialLinks',value:'Vimeo: https://vimeo.com/acme/'}]),current);
 assert.match(patch.companySocialLinks,/instagram/);assert.match(patch.companySocialLinks,/vimeo/);assert.equal(JSON.parse(patch.socialProfiles).length,2);
});

import {sourceEntryFeedback} from '../lib/onboarding-sources.mjs';
test('common address formatting mistakes are repaired without guessing a different domain',()=>{
 for(const entry of ['example.com','www.example.com','https//example.com','htps://example.com','http:/example.com',' https : // example.com ']){
  const [url]=normalizeSourceLinks([entry]);assert.match(url,/^https:\/\/(www\.)?example\.com\//);assert.equal(sourceEntryFeedback(entry).kind,'valid');
 }
 assert.equal(normalizeSourceLinks(['http://example.com'])[0],'http://example.com/');
 assert.equal(normalizeSourceLinks(['instagram: @acme.studio'])[0],'https://instagram.com/acme.studio');
 assert.equal(normalizeSourceLinks(['Instagram @acme.studio'])[0],'https://instagram.com/acme.studio');
 assert.equal(normalizeSourceLinks(['youtube: @acme'])[0],'https://youtube.com/@acme');
});
test('unfinished names, emails and social homepages get a plain explanation instead of being guessed',()=>{
 for(const value of ['Acme Studio','acme','hello@example.com','@acme','instagram.com','linkedin.com/login']){
  const feedback=sourceEntryFeedback(value);assert.equal(feedback.kind,'invalid',value);assert.ok(feedback.message.length>10);assert.equal(feedback.url,'');
 }
 assert.equal(sourceEntryFeedback('').kind,'empty');assert.match(sourceEntryFeedback('example.com').message,/https:\/\/example.com/);
});
test('progress only completes sections once their real preparation has returned',async()=>{
 let release;const pending=new Promise(resolve=>{release=resolve;});const progress=[],events=[];
 const task=configureOnboarding(['https://example.com/'],{}, {onEvent:event=>events.push(event),onProgress:completed=>progress.push([...completed]),request:async input=>input.action?pending:analysis()});
 await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(progress,[[]]);
 assert.equal(events.find(event=>event.type==='section'&&event.section===0).answers.find(answer=>answer.label==='Empresa').value,'Acme Studio');
 release({ok:true,options:[]});await task;assert.deepEqual(progress,[[],[0],[0,1],[0,1,2],[0,1,2,3],[0,1,2,3,4],[0,1,2,3,4,5]]);
});
