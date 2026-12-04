import { NextResponse } from "next/server";
import { buildDownstreamProfile } from "@/lib/downstream-profile";
import { fetchAppsScriptJson } from "@/lib/apps-script-fetch";
import {verifySetupBooking,SetupBookingError} from "@/lib/setup-booking.mjs";
import {initialAccessDelivery,MagicLinkDeliveryUnconfirmedError} from "@/lib/initial-access-delivery.mjs";
import {activeLeadFormPayload,leadFormSubmissionIssues} from '@/lib/lead-form-options.mjs';
import {existingSheetPayload} from '@/lib/existing-sheet-payload.mjs';

type SheetsWriteResponse = {
  ok?: boolean;
  saved?: boolean;
  code?: string;
  id?: string;
  row?: number;
  deduplicated?: boolean;
  accessReady?: boolean;
  error?: string;
};

class SubmissionValidationError extends Error {}
class SaveNotConfirmedError extends Error {}
class SubmissionNeedsReviewError extends Error {}

function nonEmptyText(value: unknown) {
  return typeof value === "string" && value.trim().length > 0;
}

function containsSecretLikeValue(value: unknown): boolean {
  if (typeof value === "string") {
    return /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/i.test(value)
      || /\b(?:sk|rk|pk)-[A-Za-z0-9_-]{16,}\b/.test(value)
      || /\b(?:password|contrase(?:ñ|n)a|api[_ -]?key|token)\s*[:=]\s*\S{8,}/i.test(value);
  }
  if (Array.isArray(value)) return value.some(containsSecretLikeValue);
  if (value && typeof value === "object") return Object.values(value).some(containsSecretLikeValue);
  return false;
}

function validateSubmission(payload: Record<string, unknown>) {
  if (!nonEmptyText(payload.companyName)) {
    throw new SubmissionValidationError("Indica el nombre comercial de la empresa.");
  }
  if (Array.isArray(payload.sectors) && payload.sectors.length > 3) {
    throw new SubmissionValidationError("Puedes seleccionar un máximo de 3 sectores prioritarios.");
  }
  if (nonEmptyText(payload.landingCopyOwner)
    && !["Cliente", "Focus Business", "En conjunto"].includes(String(payload.landingCopyOwner))) {
      throw new SubmissionValidationError("El responsable del copy de las landings no es válido.");
  }
  for (const field of ["businessEmail", "billingEmail", "contactEmail"] as const) {
    if (nonEmptyText(payload[field]) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(payload[field]))) {
      throw new SubmissionValidationError(`El campo ${field} no contiene un correo válido.`);
    }
  }
  if (nonEmptyText(payload.website)) {
    try {
      const website = new URL(String(payload.website));
      if (!["http:", "https:"].includes(website.protocol)) throw new Error("invalid");
    } catch {
      throw new SubmissionValidationError("La web pública debe ser una URL HTTP(S) válida.");
    }
  }
  if (payload.accuracy !== true || payload.terms !== true || payload.ghlPreparationAuthorization !== true) {
    throw new SubmissionValidationError("Faltan las confirmaciones y autorizaciones obligatorias.");
  }
  if (containsSecretLikeValue(payload)) {
    throw new SubmissionValidationError("El formulario no admite contraseñas, tokens, claves API ni claves privadas.");
  }
}

async function saveToGoogleSheets(payload: Record<string, unknown>) {
  const url = process.env.GOOGLE_SHEETS_WEBHOOK_URL;
  const token = process.env.FOCUS_PORTAL_TOKEN;
  if (!url || !token) {
    throw new Error("Google Sheets no está configurado. Faltan GOOGLE_SHEETS_WEBHOOK_URL o FOCUS_PORTAL_TOKEN.");
  }

  try {
    const { response, payload: result } = await fetchAppsScriptJson<SheetsWriteResponse>(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...existingSheetPayload(payload), _focusToken: token }),
    });
    if (result.code === "identity_review") {
      throw new SubmissionNeedsReviewError("Esta empresa ya tiene una ficha. Para corregir datos o cambiar el correo de acceso, contacta con soporte; no se ha modificado la ficha anterior.");
    }
    if (!response.ok || result.ok !== true || result.saved === false || !result.id) {
      throw new SaveNotConfirmedError("No pudimos confirmar si la configuración quedó guardada. Puedes reintentar el envío sin crear otra ficha.");
    }
    return result;
  } catch (error) {
    if (error instanceof SubmissionNeedsReviewError) throw error;
    throw new SaveNotConfirmedError("No pudimos confirmar si la configuración quedó guardada. Puedes reintentar el envío sin crear otra ficha.");
  }
}

async function sendMagicLink(email: string, magicToken: string) {
  const url = process.env.GOOGLE_SHEETS_WEBHOOK_URL;
  const token = process.env.FOCUS_PORTAL_TOKEN;
  const publicOrigin = process.env.PUBLIC_ONBOARDING_ORIGIN || "https://onboarding.focusbusinesslab.es";
  if (!url || !token) throw new Error("El envío del enlace de acceso no está configurado.");
  const magicUrl = new URL("/magic-login", publicOrigin);
  magicUrl.searchParams.set("token", magicToken);
  let delivery;
  try { delivery = await fetchAppsScriptJson<{ ok?: boolean; error?: string }>(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "sendMagicLogin",
      email,
      magicUrl: magicUrl.toString(),
      _focusToken: token,
    }),
    signal: AbortSignal.timeout(25_000),
  }); } catch { throw new MagicLinkDeliveryUnconfirmedError(); }
  const {response,payload:result}=delivery;
  if (!response.ok || result.ok !== true) throw new Error(result.error || "No se pudo enviar el enlace de acceso.");
}

async function notifyProspection(onboardingId: string) {
  const url = process.env.PROSPECTION_TRIGGER_URL;
  const token = process.env.PROSPECTION_TRIGGER_TOKEN;
  if (!url || !token || !onboardingId) return { configured: false, notified: false };
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ onboarding_id: onboardingId, prepare_only: true }),
      signal: AbortSignal.timeout(8000),
    });
    return { configured: true, notified: response.ok };
  } catch {
    return { configured: true, notified: false };
  }
}

async function notifyViralRadar(profile: ReturnType<typeof buildDownstreamProfile>) {
  const url = process.env.VIRAL_RADAR_SYNC_URL;
  const token = process.env.VIRAL_RADAR_SYNC_TOKEN;
  if (!url || !token || !profile.onboarding_id) return { configured: false, notified: false };
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(profile),
      signal: AbortSignal.timeout(8000),
    });
    return { configured: true, notified: response.ok };
  } catch {
    return { configured: true, notified: false };
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json() as Record<string, unknown>;
    const payload = (body.onboarding && typeof body.onboarding === "object" && !Array.isArray(body.onboarding)
      ? body.onboarding
      : body) as Record<string, unknown>;
    validateSubmission(payload);
    const questionIssues=leadFormSubmissionIssues(payload);if(questionIssues.length)throw new SubmissionValidationError(questionIssues[0]);
    Object.assign(payload,activeLeadFormPayload(payload),{whatsappCostAcceptance:''});
    const accountEmail = String(payload.contactEmail || payload.businessEmail || "").trim().toLowerCase();
    if (!accountEmail) throw new SubmissionValidationError("Añade un correo de contacto para recibir el enlace de acceso.");
    // Booking is optional. Only retain appointment details confirmed by the
    // provider; an old reference or an unavailable calendar cannot block saving.
    let booking=null;
    if(payload.setupAppointmentId){
      try{booking=await verifySetupBooking({appointmentId:String(payload.setupAppointmentId),email:accountEmail});}
      catch{console.warn('onboarding-booking: optional reservation not confirmed');}
    }
    delete payload.setupAppointmentId;delete payload.setupAppointmentStart;
    if(booking){payload.setupAppointmentId=booking.appointmentId;payload.setupAppointmentStart=booking.startTime;}
    const sheets = await saveToGoogleSheets(payload);
    const onboardingId = String(sheets.id || "");
    let accessLinkSent = false;
    if (sheets.accessReady !== false) {
      const {createMagicLogin,invalidateMagicLogin}=await import("@/lib/portal-auth");
      accessLinkSent=await initialAccessDelivery({create:()=>createMagicLogin({email:accountEmail,onboardingId,role:'Cliente'}),send:sendMagicLink,revoke:invalidateMagicLogin});
    }
    const downstreamProfile = buildDownstreamProfile(payload, onboardingId);
    const [prospection, viralRadar] = await Promise.all([
      notifyProspection(onboardingId),
      notifyViralRadar(downstreamProfile),
    ]);
    return NextResponse.json({
      ok: true,
      saved: { confirmed: true, id: sheets.id, row: sheets.row, deduplicated: sheets.deduplicated === true, submittedAt: payload.submittedAt },
      booking,
      sheets: { configured: true },
      prospection,
      viralRadar,
      account: { email: accountEmail, accessReady: sheets.accessReady !== false, accessLinkSent, passwordCollected: false, passwordStoredInSheets: false },
      downstream: { schemaVersion: downstreamProfile.schema_version, externalSearchStarted: false },
    });
  } catch (error) {
    if(error instanceof SetupBookingError)return NextResponse.json({ok:false,saved:{confirmed:false},error:error.message},{status:error.status});
    const validationError = error instanceof SubmissionValidationError;
    const saveNotConfirmed = error instanceof SaveNotConfirmedError;
    const needsReview = error instanceof SubmissionNeedsReviewError;
    return NextResponse.json(
      {
        ok: false,
        saved: { confirmed: false },
        error: saveNotConfirmed || needsReview ? error.message : validationError && error instanceof Error
          ? error.message : "No se pudo completar el envío. Contacta con soporte si el problema continúa.",
      },
      { status: validationError ? 400 : needsReview ? 409 : 502 },
    );
  }
}
