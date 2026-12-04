import assert from "node:assert/strict";
import test from "node:test";
import {testAppointmentId,mockBookingResponse} from "./fixtures/setup-booking.mjs";
test.before(()=>{process.env.FOCUS_GHL_BOOKING_TOKEN="test-only-value";});
test.after(()=>{delete process.env.FOCUS_GHL_BOOKING_TOKEN;});

const payload = {
  companyName: "Productora de prueba",
  setupAppointmentId:testAppointmentId,
  contactEmail: "contacto@productora.example.test",
  accuracy: true,
  terms: true,
  ghlPreparationAuthorization: true,
};

async function requestApp(onboarding = payload) {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}-${Math.random()}`);
  const { default: worker } = await import(workerUrl.href);
  return worker.fetch(
    new Request("http://localhost/api/onboarding", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ onboarding }),
    }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test('a partial company can be saved without a booking or completed business details',async t=>{
 process.env.GOOGLE_SHEETS_WEBHOOK_URL='https://script.google.com/macros/s/test/exec';process.env.FOCUS_PORTAL_TOKEN='test-token';
 const draft={companyName:'Ficha pendiente',contactEmail:'pending@example.test',accuracy:true,terms:true,ghlPreparationAuthorization:true};
 let saved;
 t.mock.method(globalThis,'fetch',async(input,init)=>{assert.equal(String(input),process.env.GOOGLE_SHEETS_WEBHOOK_URL);saved=JSON.parse(init.body);return Response.json({ok:true,saved:true,id:'ONB-PARTIAL',accessReady:false});});
 const response=await requestApp(draft),result=await response.json();
 assert.equal(response.status,200);assert.equal(result.saved.confirmed,true);assert.equal(result.booking,null);
 assert.equal(saved.companyName,draft.companyName);assert.equal(saved.contactEmail,draft.contactEmail);
 for(const field of ['website','sectors','minimumBudget','setupAppointmentId','setupAppointmentStart'])assert.ok(!saved[field],field);
 assert.deepEqual(draft,{companyName:'Ficha pendiente',contactEmail:'pending@example.test',accuracy:true,terms:true,ghlPreparationAuthorization:true});
});

test('a stale or unavailable optional reservation cannot block saving or be claimed as confirmed',async t=>{
 process.env.GOOGLE_SHEETS_WEBHOOK_URL='https://script.google.com/macros/s/test/exec';process.env.FOCUS_PORTAL_TOKEN='test-token';
 let mode='cancelled',saved,providerReads=0;
 t.mock.method(globalThis,'fetch',async(input,init)=>{
  if(String(input).startsWith('https://services.leadconnectorhq.com/')){providerReads++;if(mode==='unavailable')throw new TypeError('private connection error');const response=await mockBookingResponse(input,payload.contactEmail);const value=await response.json();value.event.appointmentStatus='cancelled';return Response.json(value);}
  assert.equal(String(input),process.env.GOOGLE_SHEETS_WEBHOOK_URL);saved=JSON.parse(init.body);return Response.json({ok:true,saved:true,id:'ONB-PARTIAL',accessReady:false});
 });
 for(mode of ['cancelled','unavailable']){
  const response=await requestApp({...payload,setupAppointmentStart:'2099-01-01T10:00:00Z'}),result=await response.json();
  assert.equal(response.status,200);assert.equal(result.booking,null);assert.ok(!saved.setupAppointmentId);assert.ok(!saved.setupAppointmentStart);assert.ok(!JSON.stringify(result).includes('private connection error'));
 }
 assert.equal(providerReads,2);
});

test("an ambiguous Apps Script reply does not claim a save, while a confirmed retry reports saved without an access link", async (t) => {
  process.env.GOOGLE_SHEETS_WEBHOOK_URL = "https://script.google.com/macros/s/test/exec";
  process.env.FOCUS_PORTAL_TOKEN = "test-token";
  let mode = "ambiguous";
  const outbound = [];
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const booking=mockBookingResponse(input,payload.contactEmail);if(booking)return booking;
    assert.equal(String(input), process.env.GOOGLE_SHEETS_WEBHOOK_URL);
    assert.equal(init.method, "POST");
    const body = JSON.parse(init.body);
    assert.equal(body.companyName, payload.companyName);
    assert.equal(body._focusToken, "test-token");
    outbound.push(body);
    if (mode === "ambiguous") {
      return new Response("Internal Server Error", { status: 500, headers: { "content-type": "text/plain" } });
    }
    if (mode === "review") {
      return Response.json({ ok: false, code: "identity_review", error: "internal details" });
    }
    return Response.json({ ok: true, saved: true, id: "ONB-12345678", row: 2, deduplicated: true, accessReady: false });
  });

  const ambiguous = await requestApp();
  assert.equal(ambiguous.status, 502);
  const ambiguousBody = await ambiguous.json();
  assert.equal(ambiguousBody.ok, false);
  assert.equal(ambiguousBody.saved.confirmed, false);
  assert.match(ambiguousBody.error, /No pudimos confirmar/);

  mode = "confirmed";
  const confirmed = await requestApp();
  assert.equal(confirmed.status, 200);
  const confirmedBody = await confirmed.json();
  assert.equal(confirmedBody.ok, true);
  assert.equal(confirmedBody.saved.confirmed, true);
  assert.equal(confirmedBody.saved.id, "ONB-12345678");
  assert.equal(confirmedBody.saved.deduplicated, true);
  assert.equal(confirmedBody.account.accessReady, false);
  assert.equal(confirmedBody.account.accessLinkSent, false);
  mode = "review";
  const review = await requestApp();
  assert.equal(review.status, 409);
  const reviewBody = await review.json();
  assert.equal(reviewBody.saved.confirmed, false);
  assert.match(reviewBody.error, /contacta con soporte/);
  assert.doesNotMatch(reviewBody.error, /internal details/);
  assert.equal(outbound.length, 3);
});

test("the existing downstream profile preserves generated lead questions and their options", async (t) => {
  process.env.GOOGLE_SHEETS_WEBHOOK_URL = "https://script.google.com/macros/s/test/exec";
  process.env.FOCUS_PORTAL_TOKEN = "test-token";
  process.env.VIRAL_RADAR_SYNC_URL = "https://radar.example.test/sync";
  process.env.VIRAL_RADAR_SYNC_TOKEN = "test-sync";
  payload.leadQuestionBrief="Servicio y proyecto";payload.leadQuestionSourceText="Servicio y proyecto";
  payload.leadQuestionConfig = JSON.stringify([{ id:"1", question:"¿Qué servicio necesitas?", type:"Selección única", options:["Vídeo","Otro"],required:false }]);
  payload.servicePrices=JSON.stringify([{service:"Vídeo",amount:"1500",currency:"EUR",basis:"Por proyecto"}]);
  payload.additionalLanguages=["Inglés"];
  payload.exceptions="Excluir competidores";payload.adCampaignHistory="Anteriormente Meta Ads";
  t.after(() => { delete process.env.VIRAL_RADAR_SYNC_URL; delete process.env.VIRAL_RADAR_SYNC_TOKEN; delete payload.leadQuestionConfig; delete payload.leadQuestionBrief;delete payload.leadQuestionSourceText; delete payload.servicePrices; delete payload.additionalLanguages; delete payload.exceptions; delete payload.adCampaignHistory; });
  let received,verifiedStart;
  t.mock.method(globalThis,"fetch",async(input,init) => {
    const booking=mockBookingResponse(input,payload.contactEmail);if(booking){const result=await booking.clone().json();if(result.event)verifiedStart=result.event.startTime;return booking;}
    if(String(input)===process.env.GOOGLE_SHEETS_WEBHOOK_URL){
      const sheetPayload=JSON.parse(init.body);
      for(const value of [payload.exceptions,payload.adCampaignHistory,payload.leadQuestionBrief,testAppointmentId])assert.ok(sheetPayload.exceptions.includes(value));
      assert.equal(sheetPayload.setupAppointmentStart,verifiedStart);
      assert.ok(sheetPayload.exceptions.includes(verifiedStart));
      return Response.json({ok:true,saved:true,id:"ONB-12345678",row:2,accessReady:false});
    }
    assert.equal(String(input),process.env.VIRAL_RADAR_SYNC_URL);
    received=JSON.parse(init.body);
    return Response.json({ok:true});
  });
  const response=await requestApp(); assert.equal(response.status,200);
  assert.match(received.campaign.lead_questions,/¿Qué servicio necesitas\?/);
  assert.match(received.campaign.lead_questions,/Vídeo \| Otro/);
  assert.match(received.campaign.lead_questions,/obligatoria/);
  assert.doesNotMatch(received.campaign.lead_questions,/opcional/);
  assert.deepEqual(received.campaign.lead_fields,['Nombre','Teléfono','Email']);
  assert.match(received.service_prices,/1500/);
  assert.deepEqual(received.brand.additional_languages,["Inglés"]);
});

test('invalid or restricted lead questions cannot reach booking or Sheets',async t=>{
 payload.leadQuestionBrief="Servicio y proyecto";payload.leadQuestionSourceText="Servicio y proyecto";
 const original=payload.leadQuestionConfig;t.after(()=>{delete payload.leadQuestionBrief;delete payload.leadQuestionSourceText;if(original===undefined)delete payload.leadQuestionConfig;else payload.leadQuestionConfig=original;});
 let requested=0;t.mock.method(globalThis,'fetch',async()=>{requested++;throw Error('must not request an external service');});
 for(const config of ['[{"options":[]}]',JSON.stringify([{question:'¿Cuál es tu DNI?',type:'Respuesta corta',options:[],required:true}]),JSON.stringify([{question:'',type:'Respuesta corta',options:[],required:true}])]){
  payload.leadQuestionConfig=config;const response=await requestApp();assert.equal(response.status,400);
 }
 assert.equal(requested,0);
});

test('WhatsApp selection needs no price acknowledgement and a contact-only form cannot submit stale questions',async t=>{
 process.env.GOOGLE_SHEETS_WEBHOOK_URL='https://script.google.com/macros/s/test/exec';process.env.FOCUS_PORTAL_TOKEN='test-token';
 Object.assign(payload,{toolsToConnect:['WhatsApp'],leadQuestionPreset:'none',leadQuestionConfig:'[{"question":"Old question","type":"Selección única","options":["One","Two"]}]',additionalLeadQuestions:'Old custom text'});
 t.after(()=>{for(const key of ['toolsToConnect','leadQuestionPreset','leadQuestionConfig','additionalLeadQuestions'])delete payload[key];});let received;
 t.mock.method(globalThis,'fetch',async(input,init)=>{const booking=mockBookingResponse(input,payload.contactEmail);if(booking)return booking;assert.equal(String(input),process.env.GOOGLE_SHEETS_WEBHOOK_URL);received=JSON.parse(init.body);return Response.json({ok:true,saved:true,id:'ONB-TEST',accessReady:false});});
 const response=await requestApp();assert.equal(response.status,200);assert.deepEqual(received.toolsToConnect,['WhatsApp']);assert.equal(received.whatsappCostAcceptance,'');assert.equal(received.leadQuestionConfig,'[]');assert.equal(received.additionalLeadQuestions,'');
});
