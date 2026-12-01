import {setupCalendar} from '../../lib/setup-booking.mjs';
export const testAppointmentId='APPOINTMENT_TEST_123456';
export const bookingEvent=(extra={})=>{const start=Date.now()+86400000;return {id:testAppointmentId,calendarId:setupCalendar.id,locationId:setupCalendar.locationId,assignedUserId:setupCalendar.userId,contactId:'CONTACT_TEST_123456',appointmentStatus:'confirmed',startTime:new Date(start).toISOString(),endTime:new Date(start+900000).toISOString(),...extra};};
export function mockBookingResponse(url,email){
  if(String(url)===`https://services.leadconnectorhq.com/calendars/events/appointments/${testAppointmentId}`)return Response.json({event:bookingEvent()});
  if(String(url)==='https://services.leadconnectorhq.com/contacts/CONTACT_TEST_123456')return Response.json({contact:{id:'CONTACT_TEST_123456',locationId:setupCalendar.locationId,email}});
  return null;
}
