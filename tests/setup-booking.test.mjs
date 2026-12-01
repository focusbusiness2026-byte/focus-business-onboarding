import test from 'node:test';
import assert from 'node:assert/strict';
import {verifySetupBooking,widgetBookingReference,setupCalendar} from '../lib/setup-booking.mjs';
import {bookingEvent,testAppointmentId} from './fixtures/setup-booking.mjs';
const email='client@example.test',env={FOCUS_GHL_BOOKING_TOKEN:'test-only-value'};
const callFor=(event,contact={locationId:setupCalendar.locationId,email})=>async url=>Response.json(String(url).includes('/calendars/')?{event}:{contact});
test('a setup booking must be a future 15-minute appointment for this host, calendar, location and email',async()=>{
 const event=bookingEvent(),calls=[];
 const result=await verifySetupBooking({appointmentId:testAppointmentId,email},{env,call:async(url,options)=>{calls.push({url,options});return callFor(event)(url);}});
 assert.equal(result.appointmentId,testAppointmentId);assert.equal(result.startTime,event.startTime);assert.equal(calls.length,2);for(const {url,options} of calls){assert.match(url,/^https:\/\/services\.leadconnectorhq\.com\//);assert.equal(options.headers.Version,'v3');assert.equal(options.redirect,'manual');assert.equal(options.method,undefined);}assert.ok(!JSON.stringify(result).includes(email));assert.ok(!JSON.stringify(result).includes('test-only-value'));
});

test('hosted booking uses the Workers fetch context and never follows provider redirects',async t=>{
 let calls=0;
 t.mock.method(globalThis,'fetch',async function(url,options){
  assert.equal(this,globalThis);assert.equal(options.redirect,'manual');calls++;
  return callFor(bookingEvent())(url);
 });
 assert.equal((await verifySetupBooking({appointmentId:testAppointmentId,email},{env})).appointmentId,testAppointmentId);
 assert.equal(calls,2);
 for(const status of [301,302,307,308]){
  let redirectCalls=0;
  await assert.rejects(verifySetupBooking({appointmentId:testAppointmentId,email},{env,call:async()=>{redirectCalls++;return new Response(null,{status,headers:{Location:'https://untrusted.example'}});}}),error=>error.status===503);
  assert.equal(redirectCalls,1);
 }
});
test('cancelled, stale, deleted, other-host, other-company and wrong-duration bookings cannot unlock submission',async()=>{
 for(const extra of [{appointmentStatus:'cancelled'},{appointmentStatus:'invalid'},{deleted:true},{calendarId:'OTHER_CALENDAR'},{locationId:'OTHER_LOCATION'},{assignedUserId:'OTHER_HOST'},{startTime:'2020-01-01T10:00:00Z',endTime:'2020-01-01T10:15:00Z'},{endTime:'2099-01-01T10:00:00Z'},{startTime:'2027-01-01 10:00:00'}])await assert.rejects(verifySetupBooking({appointmentId:testAppointmentId,email},{env,call:callFor(bookingEvent(extra))}));
 for(const contact of [{locationId:'OTHER_LOCATION',email},{locationId:setupCalendar.locationId,email:'another@example.test'}])await assert.rejects(verifySetupBooking({appointmentId:testAppointmentId,email},{env,call:callFor(bookingEvent(),contact)}));
});
test('missing API permission, malformed IDs and provider failures never approve a booking',async()=>{
 let calls=0;const call=async()=>{calls++;throw Error('unreachable');};
 await assert.rejects(verifySetupBooking({appointmentId:testAppointmentId,email},{env:{},call}),error=>error.status===503);assert.equal(calls,0);
 await assert.rejects(verifySetupBooking({appointmentId:'../other',email},{env,call}));assert.equal(calls,0);
 await assert.rejects(verifySetupBooking({appointmentId:testAppointmentId,email},{env,call:async()=>new Response('private error',{status:403})}),error=>error.status===503&&!error.message.includes('private error'));
});

test('the live appointment envelope receives the same host, email and status checks',async()=>{
 const call=extra=>async url=>Response.json(String(url).includes('/calendars/')?{appointment:bookingEvent(extra)}:{contact:{locationId:setupCalendar.locationId,email}});
 assert.equal((await verifySetupBooking({appointmentId:testAppointmentId,email},{env,call:call({})})).appointmentId,testAppointmentId);
 for(const extra of [{assignedUserId:'OTHER_HOST'},{appointmentStatus:'cancelled'},{calendarId:'OTHER_CALENDAR'}])await assert.rejects(verifySetupBooking({appointmentId:testAppointmentId,email},{env,call:call(extra)}));
 await assert.rejects(verifySetupBooking({appointmentId:testAppointmentId,email:'other@example.test'},{env,call:call({})}));
});
test('calendar visits, height messages, a foreign frame or origin cannot confirm a booking',()=>{
 const frame={};const event={source:frame,origin:setupCalendar.origin,data:['set-sticky-contacts','cookie',JSON.stringify({appointment:{id:testAppointmentId}}),setupCalendar.locationId]};
 assert.equal(widgetBookingReference(event,frame),testAppointmentId);
 for(const extra of [{origin:'https://untrusted.example'},{source:{}},{data:['msgsndr-booking-complete',{calendarId:setupCalendar.id}]},{data:['highlevel.setHeight',{height:800}]},{data:['set-sticky-contacts','cookie','{}',setupCalendar.locationId]},{data:['set-sticky-contacts','cookie',JSON.stringify({appointment:{id:testAppointmentId}}),'OTHER_LOCATION']}])assert.equal(widgetBookingReference({...event,...extra},frame),null);
});

test('only the verified provider Google Meet address can be offered as the call link',async()=>{
 for(const [address,expected] of [['https://meet.google.com/abc-defg-hij?x=1','https://meet.google.com/abc-defg-hij'],['https://meet.google.com.evil.example/abc-defg-hij',undefined],['javascript:alert(1)',undefined]]){
  const result=await verifySetupBooking({appointmentId:testAppointmentId,email},{env,call:callFor(bookingEvent({address}))});assert.equal(result.meetingUrl,expected);
 }
});
