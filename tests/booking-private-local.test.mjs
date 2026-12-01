import test from 'node:test';
import assert from 'node:assert/strict';
import {setupCalendar} from '../lib/setup-booking.mjs';
import {bookingVerificationResponse} from '../lib/booking-verification-api.mjs';
import {mockBookingResponse,testAppointmentId} from './fixtures/setup-booking.mjs';
test('private setup is limited to the loopback machine, a short explicit opt-in and the same origin',async()=>{
 const {localSetupAllowed,privateBookingSetupResponse}=await import('../scripts/booking-private-local.mjs?gate');
 const request=new Request('http://localhost:8130/__local/booking-connection');
 assert.equal(localSetupAllowed(request,'::1',true),true);
 for(const [req,address,enabled] of [[request,'203.0.113.1',true],[request,'::1',false],[new Request(request,{headers:{'sec-fetch-site':'cross-site'}}),'::1',true],[new Request(request,{headers:{origin:'https://other.example'}}),'::1',true],[new Request('https://example.com/__local/booking-connection'),'::1',true]])assert.equal(localSetupAllowed(req,address,enabled),false);
 const response=await privateBookingSetupResponse(request,'203.0.113.1');assert.equal(response.status,403);assert.match(response.headers.get('content-security-policy'),/frame-ancestors 'none'/);assert.equal(response.headers.get('cache-control'),'no-store');
});
test('private connection probes only this calendar and the owner email using GET, and never returns the credential',async()=>{
 const {configureLocalBooking}=await import('../scripts/booking-private-local.mjs?probe');
 const key='pit-'+ 'a'.repeat(48),calls=[];
 const result=await configureLocalBooking(key,{persist:false,call:async(url,options)=>{calls.push({url,options});return Response.json({events:[]});}});
 assert.equal(calls.length,2);assert.match(calls[0].url,new RegExp(`calendarId=${setupCalendar.id}`));assert.match(calls[1].url,/contacts\/search\/duplicate/);assert.equal(result.calendarRead,true);assert.equal(result.contactsRead,true);assert.ok(!JSON.stringify(result).includes(key));for(const c of calls){assert.equal(c.options.method,undefined);assert.equal(c.options.redirect,'error');}
});
test('a failed permission probe cannot become a configured connection',async()=>{
 const {configureLocalBooking,localBookingEnvironment}=await import('../scripts/booking-private-local.mjs?failed');
 await assert.rejects(configureLocalBooking('pit-'+'b'.repeat(48),{persist:false,call:async()=>new Response('private provider detail',{status:403})}),error=>!error.message.includes('private provider detail'));
 // No real private storage is accessed by the probe itself; success remains false.
 assert.equal(typeof localBookingEnvironment,'function');
});
test('the local and hosted verification route share server checks, rejecting a browser-only approval flag',async()=>{
 const input={appointmentId:testAppointmentId,email:'owner@example.test'};
 const request=body=>new Request('http://localhost:8130/api/onboarding/booking',{method:'POST',headers:{'content-type':'application/json',origin:'http://localhost:8130','cf-connecting-ip':'192.0.2.55'},body:JSON.stringify(body)});
 const response=await bookingVerificationResponse(request(input),{env:{FOCUS_GHL_BOOKING_TOKEN:'test-only-value'},call:async url=>mockBookingResponse(url,input.email)});
 assert.equal(response.status,200);assert.equal((await response.json()).booking.appointmentId,testAppointmentId);
 const forged=await bookingVerificationResponse(request({verified:true,email:input.email}),{env:{},call:()=>{throw Error('must not call');}});assert.equal(forged.status,409);
 const foreign=new Request(request(input),{headers:{origin:'https://untrusted.example'}});assert.equal((await bookingVerificationResponse(foreign)).status,403);
});
