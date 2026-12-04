import test from 'node:test';
import assert from 'node:assert/strict';
import {readReceipt,submissionReceipt} from '../lib/submission-receipt.mjs';
test('a confirmed save remains received when delivery or access provisioning is pending',()=>{
 const payload={companyName:'Empresa de prueba',businessEmail:'qa@example.test',submittedAt:new Date().toISOString()};
 for(const accessReady of [true,false]){const receipt=submissionReceipt({ok:true,saved:{confirmed:true,id:'ONB-TEST'},account:{accessReady,accessLinkSent:false}},payload);assert.equal(receipt.id,'ONB-TEST');assert.equal(receipt.linkSent,false);assert.equal(receipt.accessReady,accessReady);assert.deepEqual(readReceipt(JSON.stringify(receipt)),receipt);}
 for(const result of [{ok:false},{ok:true,saved:{confirmed:false}}])assert.throws(()=>submissionReceipt(result,payload));
 assert.equal(readReceipt('{invalid'),null);assert.equal(readReceipt('{}'),null);
});

test('the receipt shows the appointment time verified by the server instead of an old browser value',()=>{
 const receipt=submissionReceipt({ok:true,saved:{confirmed:true},booking:{startTime:'2026-12-01T09:00:00Z'}},{companyName:'Prueba',submittedAt:new Date().toISOString(),setupAppointmentStart:'2026-12-02T09:00:00Z'});
 assert.equal(receipt.bookingStart,'2026-12-01T09:00:00Z');assert.equal(readReceipt(JSON.stringify(receipt)).bookingStart,receipt.bookingStart);
});

test('an optional unconfirmed booking never revives a stale appointment in the receipt',()=>{
 const receipt=submissionReceipt({ok:true,saved:{confirmed:true},booking:null},{companyName:'Pendiente',submittedAt:new Date().toISOString(),setupAppointmentStart:'2099-01-01T10:00:00Z'});
 assert.equal(receipt.bookingStart,'');
});
