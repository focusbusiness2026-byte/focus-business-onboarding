import {bookingVerificationResponse} from "../../../../lib/booking-verification-api.mjs";
export async function POST(request:Request){return bookingVerificationResponse(request);}
