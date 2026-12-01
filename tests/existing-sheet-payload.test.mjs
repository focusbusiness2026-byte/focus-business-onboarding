import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {existingSheetPayload} from '../lib/existing-sheet-payload.mjs';

test('new answers remain readable by the unchanged production Apps Script without changing its headers',()=>{
 const context=vm.createContext({});
 // Published v62 contract, deliberately independent of pending Apps Script edits.
 vm.runInContext(execFileSync('git',['show','f05c8366083606fd0c8b55e4e17c006d91dac4f0:google-apps-script/Code.gs'],{encoding:'utf8'}),context);
 const original={companyName:'Kuro test',exceptions:'No contactar competidores',adPlatforms:['Meta Ads'],adCampaignHistory:'Sí, anteriormente en Meta Ads',leadQuestionBrief:'Quiero conocer el servicio y el presupuesto',leadQuestionPreset:'brief',leadQuestionLanguage:'Español',setupAppointmentStart:'2099-01-01T10:00:00Z',setupAppointmentId:'TECHNICAL_BOOKING_123',leadQuestionConfig:JSON.stringify([{question:'¿Qué servicio necesitas?',type:'Selección única',options:['Vídeo','Otro'],required:true}]),servicePrices:JSON.stringify([{service:'Vídeo',amount:'1500',currency:'EUR',basis:'Por proyecto'}])};
 const before=JSON.stringify(original),sent=existingSheetPayload(original);
 const notes=context.valueFor('Excepciones',sent);
 for(const field of ['exceptions','adCampaignHistory','leadQuestionBrief','leadQuestionPreset','leadQuestionLanguage','setupAppointmentStart','setupAppointmentId'])assert.ok(notes.includes(original[field]),field);
 assert.equal(context.valueFor('Empresa',sent),original.companyName);
 assert.equal(context.valueFor('Plataformas anuncios',sent),'Meta Ads');
 assert.match(context.valueFor('Preguntas adicionales',sent),/Qué servicio necesitas/);
 assert.match(context.valueFor('Servicios',sent),/1500 EUR/);
 assert.equal(vm.runInContext('ONBOARDING_HEADERS.length',context),143);
 assert.equal(JSON.stringify(original),before);
 assert.deepEqual(existingSheetPayload(original),sent);
});
