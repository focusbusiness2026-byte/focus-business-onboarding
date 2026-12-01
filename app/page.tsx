"use client";

import { createContext, FormEvent, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import OnboardingAssistant from "./components/OnboardingAssistant";
import ConnectionChoices from "./components/ConnectionChoices";
import SetupMeetingInfo from "./components/SetupMeetingInfo";
import EmailSendingInfo from "./components/EmailSendingInfo";
import SetupBooking from "./components/SetupBooking";
import SubmissionReceipt, {type Receipt} from "./components/SubmissionReceipt";
import {receiptKey,readReceipt,submissionReceipt} from "../lib/submission-receipt.mjs";

import {customerConnections} from "../lib/onboarding-customer.mjs";
import ConfigurationReview from "./components/ConfigurationReview";
import {type SuggestedField} from "./components/StepSuggestions";
import {inlineSuggestionContext,approvedInlineGroups,inlineApprovalValue,hasAdditionalEmail,updateInlineField} from "../lib/inline-onboarding.mjs";
import CustomerQuestionsReview from "./components/CustomerQuestionsReview";
import {leadFormSubmissionIssues} from '../lib/lead-form-options.mjs';
import {onboardingDraftKey} from "../lib/customer-journey.mjs";
import { activityOptions, languageOptions, normalizeReviewValues, normalizeFontName, jsonList, serializeSocialProfiles, type ReviewGroup, type SocialProfile } from "../lib/assistant-config";

type FormState = Record<string, string | string[] | boolean>;
type FormErrors = Record<string, string>;

const steps = [
  ["Empresa", "Identidad y datos básicos"],
  ["Oferta", "Servicios y público ideal"],
  ["Captación", "Preguntas para tus contactos"],
  ["Equipo", "Calendarios y comunicación"],
  ["Conexiones", "Reuniones y publicidad"],
  ["Revisión", "Lanzamiento y autorización"],
];

const helpByStep = [
  {
    title: "Ayuda sobre empresa e identidad",
    items: [
      ["Datos útiles para preparar la subcuenta", "Nombre comercial, contacto principal, email, teléfono, web, ubicación, zona horaria e idiomas ayudan a preparar la configuración. Puedes completar los datos pendientes después."],
      ["Recomendado para personalizarla", "Logo, recursos de marca, colores, tipografías, redes y dominio o subdominio deseado ayudan a personalizarla; no son credenciales."],
      ["Seguridad", "No escribas contraseñas, claves API, códigos de acceso ni datos bancarios. Este formulario no crea ni conecta la subcuenta."],
      ["Actividad y ubicación", "Elige la actividad que mejor describa la empresa. Si ninguna encaja, selecciona Otro y escríbela."],
      ["Descripción", "Resume qué hace la empresa, qué la diferencia y qué proyectos quiere conseguir."],
      ["Carpeta de recursos", "Comparte una carpeta de Google Drive con logos, fotografías, vídeos, documentos y referencias visuales."],
      ["Colores y tipografías", "Puedes elegir hasta tres colores. En tipografías verás una muestra, podrás indicar que no sabes cuál elegir o escribir otra fuente de tu manual de marca."],
    ],
  },
  {
    title: "Ayuda sobre oferta y cliente ideal",
    items: [
      ["Servicios prioritarios, precio y forma de cobro", "Selecciona uno o varios servicios prioritarios para esta prospección, indica el importe medio de una venta y cómo sueles presupuestar o cobrar."],
      ["Servicios adicionales", "Puedes añadir otros servicios que también quieras impulsar. Si eliges Otro, escribe cuál es."],
      ["Por qué te lo pedimos", "Estos datos configuran la prueba y las búsquedas del dashboard. Una definición precisa mejora la relevancia, pero no garantiza resultados."],
      ["Público, sectores y tipo de cliente", "Define con detalle qué empresas quieres captar. Ejemplo: empresas privadas B2B de salud y tecnología con equipo de marketing."],
      ["Zonas, países y regiones", "Selecciona los mercados, países y regiones concretas donde quieres captar. Las regiones ayudan a preparar la segmentación geográfica posterior en Meta."],
      ["Cliente ideal", "Explica tamaño, decisor, presupuesto mínimo, señales deseables y exclusiones. Ejemplo: 11–50 empleados, dirección de marketing, proyectos desde 3.000 €; excluir clientes actuales."],
      ["Capacidad y experiencia", "Indica cuántos proyectos nuevos puedes asumir y comparte casos, portafolio o empresas de referencia cuando existan. Esto ayuda a evitar oportunidades que no encajen con tu capacidad real."],
    ],
  },
  {
    title: "Ayuda para preparar tus preguntas",
    items: [
      ["Qué quieres saber", "Escribe con tus palabras qué necesitas conocer de los contactos que quieres captar. Usaremos también tu empresa, la información de su web y tus respuestas anteriores."],
      ["Revisar las preguntas", "Puedes cambiar cada pregunta y sus respuestas, añadir o quitar preguntas y pedir una variante explicando qué quieres modificar."],
      ["Datos que siempre pediremos", "Nombre, teléfono y correo son fijos. Todas las preguntas adicionales también serán obligatorias."],
      ["Elegir cuántas preguntas", "Más preguntas pueden ayudar a filtrar mejor, pero también hacer que menos personas completen el formulario. Podemos ajustarlo juntos en la llamada."],
    ],
  },
  {
    title: "Ayuda sobre equipo y reuniones",
    items: [
      ["Persona responsable", "Es la persona que recibirá avisos y coordinará la configuración."],
      ["Datos de contacto", "Añade su cargo, correo y teléfono o WhatsApp de trabajo."],
      ["Reuniones con tus clientes", "Puedes revisar sus preferencias dentro de Ver y editar. Son distintas de la llamada de configuración de 15 minutos con Moisses."],
      ["Correo de envío", "Prepararemos una dirección de Focus Business con el nombre de tu empresa. Si prefieres usar tu propio dominio, lo revisamos contigo en la llamada."],
    ],
  },
  {
    title: "Ayuda sobre conexiones",
    items: [
      ["Herramientas", "Marca Google Meet, WhatsApp, Meta Ads o Google Ads. Puedes elegir varias y cambiarlo después."],
      ["WhatsApp", "La tarifa configurada de Focus Business es 29,99 USD al mes más consumo. Si hace falta un número nuevo, un número local US tiene un coste base de 1,15 USD al mes. Confirmaremos el precio final antes de activarlo."],
      ["Campañas anteriores", "Indica si ya has hecho publicidad en Meta Ads, Google Ads, ambas o ninguna."],
      ["La llamada", "En 15 minutos con Moisses revisaremos las conexiones. Ten Instagram vinculado a Facebook y los accesos de administrador disponibles, además de Google y DNS si corresponde."],
      ["Guías", "Son instrucciones de consulta. También podemos revisar esos pasos juntos en la llamada."],
      ["Otros detalles", "Cuéntanos cualquier situación que debamos conocer antes de la llamada."],
    ],
  },
  {
    title: "Ayuda sobre revisión y lanzamiento",
    items: [
      ["Resumen", "Comprueba que la empresa, la oferta, el público, los canales y las conexiones seleccionadas son correctos."],
      ["Fecha objetivo", "Indica cuándo te gustaría tener la configuración preparada para empezar."],
      ["Responsable de aprobación", "Es la persona que revisará y dará el visto bueno final."],
      ["Llamada", "Reserva primero tu llamada con Moisses usando el mismo correo de contacto. La llamada dura15minutos y se ofrece de 10:00 a 14:00 en hora de Madrid."],
      ["Confirmaciones", "Después de verificar la reserva, confirma los datos y autoriza su uso para preparar la cuenta."],
    ],
  },
] as const;

const initial: FormState = { audience: ["B2B"], mainService: [], services: [], sectors: [], geographies: ["España"], targetCountries: ["España"], targetClientTypes: [], channels: [], leadFields: ["Nombre", "Teléfono", "Email"], integrations: [], objectives: [], automations: [], terms: false, accuracy: false, ghlPreparationAuthorization: false };

const options = {
  audience: ["B2B", "B2C", "B2B + B2C"],
  services: ["Vídeo corporativo", "Publicidad / spots", "Contenido para redes", "Fotografía", "Streaming / eventos", "Motion graphics", "Podcast", "Otro"],
  sectors: ["Tecnología", "Salud", "Industria", "Inmobiliario", "Retail / e-commerce", "Hostelería", "Educación", "Servicios profesionales", "Moda", "Otro"],
  geographies: ["España", "Portugal", "Europa", "Latinoamérica", "Global", "Otro"],
  countries: ["España", "Portugal", "Francia", "Italia", "Alemania", "Reino Unido", "México", "Colombia", "Chile", "Argentina", "Estados Unidos", "Otro"],
  clientTypes: ["Empresa privada B2B", "Empresa B2C", "Agencia", "Marca con equipo de marketing", "Institución pública", "Startup", "Pyme", "Gran empresa", "Otro"],
  channels: ["Web", "Landing pages", "Instagram", "LinkedIn", "WhatsApp", "Llamadas", "Referidos", "Meta Ads", "Google Ads", "Email outbound"],
  leadFields: ["Nombre", "Empresa", "Email", "Teléfono", "Servicio de interés", "Presupuesto", "Fecha prevista", "Descripción del proyecto", "Otro"],
  objectives: ["Centralizar contactos", "Aumentar reuniones", "Captar clientes B2B", "Captar clientes B2C", "Automatizar seguimiento", "Recuperar contactos", "Medir ventas"],
  automations: ["Confirmación de lead", "Aviso interno", "Asignación automática", "Seguimiento sin respuesta", "Confirmación de cita", "Seguimiento de propuesta", "Solicitud de reseña", "Reactivación"],
  integrations: ["Google Calendar", "Gmail / Google Workspace", "WhatsApp", "Meta Ads", "Stripe", "Zoom", "Slack", "WordPress", "Shopify", "Notion", "Google Sheets"],
};

function normalizeDraft(saved: FormState): FormState {
  const next:FormState = customerConnections({ ...initial, ...saved },{submission:false});
  for(const key of ["headingFont","bodyFont"])if(typeof next[key]==="string")next[key]=normalizeFontName(next[key] as string);
  if (typeof next.mainService === "string" && next.mainService.trim()) {
    const previousService = next.mainService.trim();
    const listed = options.services.includes(previousService);
    next.mainService = [listed ? previousService : "Otro"];
    if (!listed && !String(next.mainServiceOther ?? "").trim()) next.mainServiceOther = previousService;
  }
  return next;
}
const bodyFontOptions = [
  "Inter", "Roboto", "Open Sans", "Lato", "Montserrat", "Poppins", "Raleway", "Nunito", "Nunito Sans", "Source Sans 3", "Work Sans", "DM Sans", "Manrope", "Figtree", "Archivo", "Rubik", "Ubuntu", "Mulish", "Karla", "Cabin", "Assistant", "Hind", "Heebo", "Noto Sans", "Noto Sans Display", "Noto Serif", "Merriweather Sans", "Quicksand", "Josefin Sans", "Varela Round", "M PLUS Rounded 1c", "Exo 2", "Titillium Web", "Barlow", "Barlow Condensed", "Barlow Semi Condensed", "IBM Plex Sans", "IBM Plex Serif", "IBM Plex Mono", "Public Sans", "Lexend", "Outfit", "Urbanist", "Plus Jakarta Sans", "Space Grotesk", "Sora", "Onest", "Albert Sans", "Be Vietnam Pro", "Red Hat Display", "Red Hat Text", "Oxygen", "PT Sans", "PT Serif", "Fira Sans", "Fira Sans Condensed", "Fira Sans Extra Condensed", "Source Serif 4", "Source Code Pro", "Inconsolata", "Roboto Slab", "Roboto Serif", "Roboto Mono", "Bitter", "Arvo", "Zilla Slab", "Bree Serif", "Lora", "Merriweather", "Playfair Display", "Libre Baskerville", "Cormorant Garamond", "EB Garamond", "Crimson Text", "Crimson Pro", "Spectral", "Alegreya", "Alegreya Sans", "Cardo", "Domine", "Vollkorn", "Old Standard TT", "Newsreader", "Fraunces", "Bodoni Moda", "DM Serif Display", "DM Serif Text", "Libre Caslon Text", "Libre Caslon Display", "Prata", "Marcellus", "Cinzel", "Cinzel Decorative", "Gilda Display", "Yeseva One", "Abril Fatface", "Alfa Slab One", "Bevan", "Patua One", "Rokkitt", "Slabo 27px", "Sanchez", "MuseoModerno", "Unbounded", "Syne", "Chakra Petch", "Rajdhani", "Orbitron", "Audiowide", "Michroma", "Russo One", "Teko", "Oswald", "Bebas Neue", "Anton", "Archivo Black", "Black Han Sans", "League Spartan", "Fjalla One", "Yanone Kaffeesatz", "Pathway Gothic One", "Roboto Condensed", "Open Sans Condensed", "Noto Sans Condensed", "Jost", "Prompt", "Kanit", "Bai Jamjuree", "Chivo", "Chivo Mono", "Asap", "Asap Condensed", "Catamaran", "Maven Pro", "Dosis", "Comfortaa", "Baloo 2", "Fredoka", "Viga", "Signika", "Signika Negative", "Questrial", "Sen", "Epilogue", "Commissioner", "Encode Sans", "Encode Sans Condensed", "Expletus Sans", "Overpass", "Overpass Mono",
] as const;
const headingFontOptions = bodyFontOptions.slice(0, 100);

const regionsByCountry: Record<string, string[]> = {
  "España": ["Andalucía", "Aragón", "Asturias", "Islas Baleares", "Canarias", "Cantabria", "Castilla-La Mancha", "Castilla y León", "Cataluña", "Comunidad Valenciana", "Extremadura", "Galicia", "Comunidad de Madrid", "Región de Murcia", "Navarra", "País Vasco", "La Rioja", "Ceuta", "Melilla"],
  "Portugal": ["Norte", "Centro", "Área Metropolitana de Lisboa", "Alentejo", "Algarve", "Azores", "Madeira"],
  "Francia": ["Auvernia-Ródano-Alpes", "Borgoña-Franco Condado", "Bretaña", "Centro-Valle del Loira", "Córcega", "Gran Este", "Alta Francia", "Isla de Francia", "Normandía", "Nueva Aquitania", "Occitania", "Países del Loira", "Provenza-Alpes-Costa Azul"],
  "Italia": ["Abruzos", "Apulia", "Basilicata", "Calabria", "Campania", "Emilia-Romaña", "Friuli-Venecia Julia", "Lacio", "Liguria", "Lombardía", "Marcas", "Piamonte", "Cerdeña", "Sicilia", "Toscana", "Trentino-Alto Adigio", "Umbría", "Valle de Aosta", "Véneto"],
  "Alemania": ["Baden-Wurtemberg", "Baviera", "Berlín", "Brandeburgo", "Bremen", "Hamburgo", "Hesse", "Baja Sajonia", "Mecklemburgo-Pomerania Occidental", "Renania del Norte-Westfalia", "Renania-Palatinado", "Sarre", "Sajonia", "Sajonia-Anhalt", "Schleswig-Holstein", "Turingia"],
  "Reino Unido": ["Inglaterra", "Escocia", "Gales", "Irlanda del Norte", "Londres", "Noroeste de Inglaterra", "Sudeste de Inglaterra", "Sudoeste de Inglaterra", "Midlands Occidentales", "Midlands Orientales"],
  "México": ["Aguascalientes", "Baja California", "Baja California Sur", "Campeche", "Chiapas", "Chihuahua", "Ciudad de México", "Coahuila", "Colima", "Durango", "Estado de México", "Guanajuato", "Guerrero", "Hidalgo", "Jalisco", "Michoacán", "Morelos", "Nayarit", "Nuevo León", "Oaxaca", "Puebla", "Querétaro", "Quintana Roo", "San Luis Potosí", "Sinaloa", "Sonora", "Tabasco", "Tamaulipas", "Tlaxcala", "Veracruz", "Yucatán", "Zacatecas"],
  "Colombia": ["Amazonas", "Antioquia", "Arauca", "Atlántico", "Bogotá D.C.", "Bolívar", "Boyacá", "Caldas", "Caquetá", "Casanare", "Cauca", "Cesar", "Chocó", "Córdoba", "Cundinamarca", "Huila", "La Guajira", "Magdalena", "Meta", "Nariño", "Norte de Santander", "Quindío", "Risaralda", "Santander", "Sucre", "Tolima", "Valle del Cauca"],
  "Chile": ["Arica y Parinacota", "Tarapacá", "Antofagasta", "Atacama", "Coquimbo", "Valparaíso", "Metropolitana de Santiago", "O'Higgins", "Maule", "Ñuble", "Biobío", "La Araucanía", "Los Ríos", "Los Lagos", "Aysén", "Magallanes"],
  "Argentina": ["Buenos Aires", "Ciudad Autónoma de Buenos Aires", "Catamarca", "Chaco", "Chubut", "Córdoba", "Corrientes", "Entre Ríos", "Formosa", "Jujuy", "La Pampa", "La Rioja", "Mendoza", "Misiones", "Neuquén", "Río Negro", "Salta", "San Juan", "San Luis", "Santa Cruz", "Santa Fe", "Santiago del Estero", "Tierra del Fuego", "Tucumán"],
  "Estados Unidos": ["Alabama", "Alaska", "Arizona", "Arkansas", "California", "Carolina del Norte", "Carolina del Sur", "Colorado", "Connecticut", "Dakota del Norte", "Dakota del Sur", "Delaware", "Distrito de Columbia", "Florida", "Georgia", "Hawái", "Idaho", "Illinois", "Indiana", "Iowa", "Kansas", "Kentucky", "Luisiana", "Maine", "Maryland", "Massachusetts", "Míchigan", "Minnesota", "Misisipi", "Misuri", "Montana", "Nebraska", "Nevada", "Nueva Hampshire", "Nueva Jersey", "Nueva York", "Nuevo México", "Ohio", "Oklahoma", "Oregón", "Pensilvania", "Rhode Island", "Tennessee", "Texas", "Utah", "Vermont", "Virginia", "Virginia Occidental", "Washington", "Wisconsin", "Wyoming"],
};
const requiredByStep = [
  ["companyName"],
  [],
  [],
  [],
  [],
  ["accuracy","terms","ghlPreparationAuthorization"],
];
const labels: Record<string,string> = {
  companyName:"Nombre comercial", legalName:"Razón social", ownerName:"Propietario o representante", businessEmail:"Email corporativo", website:"Página web", activity:"Actividad principal", location:"Ciudad / país principal", legalAddress:"Dirección comercial/legal", legalCity:"Ciudad legal", legalCountry:"País legal", timezone:"Zona horaria", primaryLanguage:"Idioma principal", teamSize:"Tamaño del equipo", description:"Descripción breve", billingLegalName:"Nombre de facturación", billingTaxId:"NIF/CIF fiscal", billingAddress:"Dirección de facturación", billingEmail:"Email de facturación",
  driveAssetsUrl:"Carpeta de recursos en Google Drive", brandPrimaryColor:"Color corporativo primario", brandSecondaryColor:"Color corporativo secundario", brandAccentColor:"Tercer color corporativo", headingFont:"Tipografía de títulos", bodyFont:"Tipografía de textos",
  mainService:"Servicios prioritarios", mainServiceOther:"Otro servicio prioritario", ticket:"Ticket medio", priceModel:"Modelo de precio", monthlyCapacity:"Capacidad mensual", portfolioHighlights:"Casos de éxito o portafolio", referenceCompanies:"Empresas de referencia", services:"Servicios adicionales", audience:"Público", sectors:"Sectores prioritarios", geographies:"Mercados prioritarios", targetCity:"Ciudad objetivo", targetRegion:"Región objetivo", targetRegions:"Países y regiones objetivo", targetCountries:"Países objetivo", targetClientTypes:"Tipos de cliente objetivo", idealCompanySize:"Tamaño ideal (B2B)", idealProfileDetail:"Perfil ideal detallado", decisionMaker:"Persona que suele decidir la compra", minimumBudget:"Presupuesto mínimo deseado", prospectExclusions:"Exclusiones de prospección", prospectPreferences:"Preferencias y criterios de búsqueda", servicesOther:"Otro servicio", sectorsOther:"Otro sector", targetCountriesOther:"Otro país", targetRegionsOther:"Otra región", targetClientTypesOther:"Otro tipo de cliente",
  objectives:"Objetivos prioritarios", campaignObjective:"Objetivo principal de la campaña", campaignConversion:"Conversión principal", campaignAudience:"Público de la campaña", campaignDestination:"Destino del tráfico", channels:"Canales de entrada", leadFields:"Datos que quieres pedir", additionalLeadQuestions:"Preguntas para tus leads o prospectos", landingGoal:"Objetivo de la landing", landingSections:"Contenido deseado en la landing", landingCopyOwner:"Responsable del copy de landings", landingCopyBrief:"Copy, referencias y CTA de landings", landingVslChoice:"Uso de VSL en la landing", landingVslUrl:"Enlace del VSL", landingVslNotes:"Indicaciones del VSL", responseTime:"Tiempo máximo de respuesta", assignment:"Persona que recibe cada contacto", salesCycle:"Tiempo habitual para decidir", qualification:"Condiciones de un buen contacto",
  contactName:"Persona responsable", contactRole:"Cargo", contactEmail:"Correo electrónico", contactPhone:"Teléfono / WhatsApp", initialTeamRoles:"Equipo y roles iniciales", companySocialLinks:"Redes sociales de la empresa", desiredDomain:"Dominio o subdominio deseado", bookingName:"Nombre de la reunión", meetingDuration:"Duración", availability:"Días disponibles", schedule:"Horario de atención", pronoun:"Tratamiento",
  toolsInUse:"Herramientas que usan actualmente", toolsToConnect:"Herramientas que quieren conectar", workflowAutomations:"Automatizaciones del flujo de trabajo", whatsappAutomations:"Automatizaciones de WhatsApp", emailAutomations:"Automatizaciones de correo", adPlatforms:"Gestión de anuncios", adAccess:"Acceso a las cuentas publicitarias", adMeeting:"Reunión para verificar los anuncios", exceptions:"Excepciones o integraciones adicionales",
  whatsappSetup:"Incorporación de WhatsApp Business", whatsappBusinessAccount:"Estado de la cuenta Meta Business", whatsappNumberChoice:"Número para WhatsApp Business", whatsappUsNumberArea:"Estado o prefijo deseado en Estados Unidos", whatsappDisplayNumber:"Número que se mostrará en WhatsApp", whatsappCostAcceptance:"Confirmación de costes de WhatsApp",
  callingSetup:"Llamadas desde GoHighLevel", callingNumberChoice:"Número para llamadas", callingDisplayNumber:"Número que verá la persona llamada", callRecording:"Grabación de llamadas", callRecordingNotice:"Confirmación sobre grabación y normativa",
  subdomainSetup:"Configuración del subdominio", subdomainPurpose:"Uso del subdominio", subdomainPreferred:"Subdominio preferido", subdomainAlternative:"Alternativa de subdominio", subdomainOwnership:"Propiedad del dominio", subdomainDnsStatus:"Acceso para configurar DNS", subdomainVerification:"Estado de verificación",
  launchDate:"Fecha objetivo de lanzamiento", approvalOwner:"Responsable de aprobación", accuracy:"Confirmación de datos", terms:"Autorización", ghlPreparationAuthorization:"Autorización para preparar la subcuenta",
};

function asArray(value: FormState[string]) { return Array.isArray(value) ? value : []; }

const FieldContext = createContext<{ data: FormState; errors: FormErrors; setValue: (key: string, value: string | string[] | boolean) => void; toggle: (key: string, item: string) => void } | null>(null);

function ErrorMessage({ field }: { field: string }) {
  const context = useContext(FieldContext);
  const error = context?.errors[field];
  return error ? <small id={`error-${field}`} className="field-error-message" role="alert">{error}</small> : null;
}

function FieldSuggestions({field}:{field:string}){
  const context=useContext(FieldContext);if(!context||["ownerName","contactName","contactEmail"].includes(field)||Array.isArray(context.data[field])||context.data.assistantPendingOptionsContext!==JSON.stringify(inlineSuggestionContext(context.data)))return null;
  const pending=jsonList<SuggestedField>(context.data.assistantPendingOptions).find(item=>item.field===field),choices=Array.isArray(pending?.options)?pending.options.filter(item=>item&&typeof item.label==="string"&&typeof item.value==="string"):[];
  if(!choices.length)return null;
  return <label className="field-suggestions"><span>Opciones para completar este dato</span><select value="" onChange={event=>{const choice=choices[Number(event.target.value)];if(!choice)return;if(choice.mode==="value")context.setValue(field,choice.value);else if(choice.mode==="later")context.setValue(field,"");else document.getElementById(`field-${field}`)?.querySelector<HTMLElement>("input,textarea")?.focus();}}><option value="">Elegir una opción</option>{choices.map((choice,index)=><option key={index} value={index}>{choice.label}</option>)}</select></label>;
}
function InlineExtras({groups}:{groups:ReviewGroup[]}){
  const context=useContext(FieldContext);if(!context)return null;const approved=approvedInlineGroups(context.data);
  const values=normalizeReviewValues(Object.fromEntries(Object.entries(context.data).filter(([,value])=>typeof value==="string")) as Record<string,string>);
  return <ConfigurationReview hidePalette groups={groups} values={values} onChange={(key,value)=>{context.setValue(key,value);if(key==="socialProfiles")context.setValue("companySocialLinks",serializeSocialProfiles(jsonList<SocialProfile>(value)));}} approved={approved} onApprove={(group,yes)=>context.setValue("assistantApprovals",inlineApprovalValue(context.data,group,yes))} services={asArray(context.data.services)}/>;
}

function Text({ field, label, placeholder }: { field: string; label: string; placeholder?: string; required?: boolean }) {
  const context = useContext(FieldContext);
  if (!context) return null;
  const error = context.errors[field];
  const type = ["contactEmail", "businessEmail", "billingEmail"].includes(field) ? "email" : ["website", "driveAssetsUrl", "landingVslUrl"].includes(field) ? "url" : /Phone|Number$/.test(field) ? "tel" : "text";
  const autofill: Record<string, string> = { companyName:"organization", legalName:"organization", ownerName:"name", contactName:"name", contactRole:"organization-title", businessEmail:"section-company email", contactEmail:"section-contact email", billingEmail:"section-billing email", contactPhone:"tel", website:"url", legalAddress:"street-address", legalCity:"address-level2", legalCountry:"country-name", billingAddress:"billing street-address", billingLegalName:"billing organization" };
  return <div className="field-with-suggestions"><label id={`field-${field}`} className={`input${error ? " field-error" : ""}`}><span>{label}</span><input id={`input-${field}`} name={field} type={type} autoComplete={autofill[field] || "on"} value={String(context.data[field] ?? "")} onChange={(e) => context.setValue(field, e.target.value)} placeholder={placeholder} aria-invalid={Boolean(error)} aria-describedby={error ? `error-${field}` : undefined} /><ErrorMessage field={field} /></label><FieldSuggestions field={field}/></div>;
}

function ColorField({ field, label, fallback }: { field: string; label: string; fallback: string }) {
  const context = useContext(FieldContext);
  if (!context) return null;
  const rawValue = String(context.data[field] ?? "");
  const colorValue = /^#[0-9a-fA-F]{6}$/.test(rawValue) ? rawValue : fallback;
  const error = context.errors[field];
  return <div id={`field-${field}`} className={`color-field${error ? " field-error" : ""}`}><span>{label}</span><div className="color-controls"><label className="color-picker" aria-label={`Elegir ${label.toLowerCase()}`}><input type="color" value={colorValue} onChange={(e) => context.setValue(field, e.target.value.toUpperCase())} /><i style={{ backgroundColor: colorValue }} /></label><label className="input color-code"><span>Código hexadecimal</span><input value={rawValue} onChange={(e) => context.setValue(field, e.target.value.toUpperCase())} placeholder={fallback} pattern="#[0-9A-Fa-f]{6}" aria-invalid={Boolean(error)} aria-describedby={error ? `error-${field}` : undefined} /></label></div><ErrorMessage field={field} /></div>;
}

function TextArea({ field, label, placeholder }: { field: string; label: string; placeholder?: string; required?: boolean }) {
  const context = useContext(FieldContext);
  if (!context) return null;
  const error = context.errors[field];
  return <div className="field-with-suggestions"><label id={`field-${field}`} className={`input full${error ? " field-error" : ""}`}><span>{label}</span><textarea value={String(context.data[field] ?? "")} onChange={(event) => context.setValue(field, event.target.value)} onInput={(event) => { const area = event.currentTarget; area.style.height = "auto"; area.style.height = `${area.scrollHeight}px`; }} placeholder={placeholder} aria-invalid={Boolean(error)} aria-describedby={error ? `error-${field}` : undefined} /><ErrorMessage field={field} /></label><FieldSuggestions field={field}/></div>;
}

function OptionalEmail({field}:{field:string}){
  const context=useContext(FieldContext);if(!context)return null;
  return <section className="optional-email"><label className="check"><input type="checkbox" checked={hasAdditionalEmail(context.data)} onChange={event=>context.setValue("additionalEmailEnabled",event.target.checked)}/>Añadir otro correo de contacto (opcional)</label>{hasAdditionalEmail(context.data)&&<><Text field={field} label="Correo adicional (opcional)" placeholder="otro@empresa.com"/><p className="config-hint">Usaremos este correo como contacto y para enviarte tu enlace de acceso.</p></>}</section>;
}

function EditableSelect({field,label,items,kind}:{field:string;label:string;items:string[];kind:"language"|"timezone"}){
  const context=useContext(FieldContext),[adding,setAdding]=useState(false),[draft,setDraft]=useState(""),[error,setError]=useState("");if(!context)return null;
  const optionsKey=kind==="language"?"languageCustomOptions":"timezoneCustomOptions",value=String(context.data[field]||"");
  const choices=[...new Set([...items.filter(item=>!/^Otr[oa]$/.test(item)),...jsonList<string>(context.data[optionsKey]),...(value&&!/^Otr[oa]$/.test(value)?[value]:[])])];
  function add(){const next=draft.trim();if(!next)return;if(kind==="timezone"){try{new Intl.DateTimeFormat("es",{timeZone:next});}catch{setError("Escribe una zona válida, por ejemplo Europe/Paris o America/Lima.");return;}}context?.setValue(optionsKey,JSON.stringify([...new Set([...jsonList<string>(context.data[optionsKey]),next])]));context?.setValue(field,next);setAdding(false);setDraft("");setError("");}
  return <div className="editable-select"><label id={`field-${field}`} className="input"><span>{label}</span><select name={field} value={adding?"__add":value} onChange={event=>{if(event.target.value==="__add"){setAdding(true);return;}setAdding(false);context.setValue(field,event.target.value);}}><option value="">Selecciona una opción</option>{choices.map(item=><option key={item}>{item}</option>)}<option value="__add">{kind==="language"?"Añadir otro idioma…":"Añadir otra zona horaria…"}</option></select><ErrorMessage field={field}/></label>{adding&&<div className="inline-add"><label className="input"><span>{kind==="language"?"Nuevo idioma":"Nueva zona horaria"}</span><input value={draft} onChange={event=>setDraft(event.target.value)} placeholder={kind==="language"?"Ej. Euskera o neerlandés":"Ej. America/Lima"}/></label><button className="secondary" type="button" onClick={add}>Añadir</button><button className="assistant-link" type="button" onClick={()=>setAdding(false)}>Cancelar</button>{error&&<p role="alert">{error}</p>}</div>}</div>;
}

function AdditionalLanguages(){
  const context=useContext(FieldContext),[adding,setAdding]=useState(false),[draft,setDraft]=useState("");if(!context)return null;
  const selected=asArray(context.data.additionalLanguages),choices=[...new Set([...languageOptions.filter(language=>language!=="Otro"),...jsonList<string>(context.data.languageCustomOptions),...selected])].filter(language=>language!==context.data.primaryLanguage);
  return <section className="additional-languages"><Multi field="additionalLanguages" title="Idiomas adicionales" items={choices}/>{selected.length>0&&<p className="config-hint">Seleccionados: {selected.join(", ")}</p>}<button className="assistant-link" type="button" onClick={()=>setAdding(value=>!value)}>Añadir otro idioma</button>{adding&&<div className="inline-add"><label className="input"><span>Idioma que quieres añadir</span><input value={draft} onChange={event=>setDraft(event.target.value)} placeholder="Ej. Euskera"/></label><button className="secondary" type="button" onClick={()=>{const language=draft.trim();if(!language||language===context.data.primaryLanguage)return;context.setValue("languageCustomOptions",JSON.stringify([...new Set([...jsonList<string>(context.data.languageCustomOptions),language])]));if(!selected.includes(language))context.toggle("additionalLanguages",language);setDraft("");setAdding(false);}}>Añadir idioma</button></div>}</section>;
}

function normalizeSearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function FontField({ field, label, items }: { field: string; label: string; items: readonly string[] }) {
  const context = useContext(FieldContext);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const error = context?.errors[field];
  const rawValue = String(context?.data[field] ?? "");
  const listed = items.includes(rawValue);
  const custom = Boolean(rawValue) && !listed && rawValue !== "No sé cuál elegir";
  const customMode = rawValue === "__custom" || custom;
  const normalizedQuery = normalizeSearch(query);
  const filtered = items.filter((font) => normalizeSearch(font).includes(normalizedQuery));
  useEffect(() => {
    if (!listed || !rawValue) return;
    const id = `font-preview-${rawValue.replace(/[^a-z0-9]/gi, "-").toLowerCase()}`;
    if (document.getElementById(id)) return;
    const link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(rawValue).replaceAll("%20", "+")}:wght@400;700&display=swap`;
    document.head.appendChild(link);
  }, [listed, rawValue]);
  if (!context) return null;
  function choose(value: string) {
    context?.setValue(field, value);
    setQuery("");
    setOpen(false);
  }
  return <div id={`field-${field}`} className={`input font-choice${error ? " field-error" : ""}`}><span>{label}</span><div className={`font-picker${open ? " open" : ""}`}><button type="button" className="font-picker-toggle" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((current) => !current)}><span style={{ fontFamily: listed ? rawValue : "inherit" }}>{rawValue && rawValue !== "__custom" ? rawValue : "Selecciona una tipografía"}</span><small>{items.length} fuentes · buscar ▾</small></button>{open && <div className="font-picker-panel"><label className="font-search"><span>Buscar tipografía</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Escribe una parte del nombre…" /></label><div className="font-picker-results" role="listbox" aria-label={`${label}: ${items.length} tipografías`}><button type="button" role="option" aria-selected={rawValue === "No sé cuál elegir"} onClick={() => choose("No sé cuál elegir")}>No sé cuál elegir</button>{filtered.map((font) => <button type="button" role="option" aria-selected={rawValue === font} key={font} style={{ fontFamily: font }} onClick={() => choose(font)}>{font}</button>)}<button type="button" role="option" aria-selected={customMode} onClick={() => choose("__custom")}>Otra tipografía…</button>{filtered.length === 0 && <p>No encontramos coincidencias. Puedes escribir otra tipografía.</p>}</div></div>}</div>{customMode && <label className="input font-custom"><span>Escribe la tipografía que quieres utilizar</span><input value={rawValue === "__custom" ? "" : rawValue} onChange={(event) => context.setValue(field, event.target.value)} placeholder="Ej. Avenir, Gotham o la fuente de tu manual de marca" /></label>}<div className="font-preview" style={{ fontFamily: listed ? rawValue : "inherit" }}>Focus Business · Productora audiovisual</div><ErrorMessage field={field} /></div>;
}

function Select({ field, label, items }: { field: string; label: string; items: string[] }) {
  const context = useContext(FieldContext);
  if (!context) return null;
  if (["communicationTone", "existingGhl", "sheets"].includes(field)) return null;
  const error = context.errors[field];
  const value = String(context.data[field] ?? "");
  const hasOther = items.some((item) => /^Otr[oa]\b/i.test(item));
  const showOther = hasOther && /^Otr[oa]\b/i.test(value);
  const otherField = `${field}Other`;
  const visibleItems = field === "ticket" && value && !items.includes(value) ? [value, ...items] : items;
  return <label id={`field-${field}`} className={`input${error ? " field-error" : ""}`}><span>{label}</span><select value={value} onChange={(e) => { context.setValue(field, e.target.value); if (!/^Otr[oa]\b/i.test(e.target.value)) context.setValue(otherField, ""); }} aria-label={label} aria-invalid={Boolean(error)} aria-describedby={`hint-select-${field}${error?` error-${field}`:""}`}><option value="">Selecciona una opción</option>{visibleItems.map((item) => <option key={item}>{item}</option>)}</select><small id={`hint-select-${field}`} className="select-edit-hint">Pulsa la lista para elegir o cambiar tu respuesta.</small>{showOther && <span className="select-other"><span>Especifica la otra opción</span><input value={String(context.data[otherField] ?? "")} onChange={(event) => context.setValue(otherField, event.target.value)} placeholder="Escribe aquí…" /></span>}<ErrorMessage field={field} /></label>;
}

function Multi({ field, title, items, otherField, otherLabel, maxSelections }: { field: string; title: string; items: string[]; otherField?: string; otherLabel?: string; maxSelections?: number }) {
  const context = useContext(FieldContext);
  const [adding,setAdding]=useState(false),[custom,setCustom]=useState("");
  if (!context || ["automations", "integrations"].includes(field)) return null;
  const values = asArray(context.data[field]);
  const effectiveMax = field === "sectors" ? 3 : maxSelections;
  const error = context.errors[field];
  const otherError = otherField ? context.errors[otherField] : undefined;
  const visibleTitle = field === "sectors" ? "Sectores prioritarios (selecciona hasta 3 o escribe otro)" : title;
  const visibleOtherLabel = field === "sectors" ? "Otro sector prioritario (por ejemplo: moda, deporte o turismo)" : otherLabel;
  const optionText=(value:string)=>field==="audience"?({B2B:"Empresas (B2B)",B2C:"Personas particulares (B2C)","B2B + B2C":"Empresas y particulares"} as Record<string,string>)[value]||value:value;
  const customKey=`${field}CustomOptions`;
  const choices=[...new Set([...items,...jsonList<string>(context.data[customKey]),...values])];
  function add(){const value=custom.trim();if(!value)return;if(effectiveMax&&values.length>=effectiveMax&&!values.includes(value))return;context?.setValue(customKey,JSON.stringify([...new Set([...jsonList<string>(context?.data[customKey]),value])]));if(!values.includes(value))context?.toggle(field,value);setCustom("");setAdding(false);}
  return <details id={`field-${field}`} className={`choice-disclosure${error ? " field-error" : ""}`}><summary><span className="choice-summary-title">{visibleTitle}<small>{values.length?values.map(value=>value==="Otro"&&otherField&&context.data[otherField]?String(context.data[otherField]):optionText(value)).join(" · "):"Todavía no has elegido"}</small></span><span className="choice-edit-action">Ver y editar opciones <b aria-hidden="true">▾</b></span></summary><div className="choice-panel"><p id={`hint-${field}`} className="selection-help">Puedes marcar varias opciones. Para quitar una, vuelve a pulsarla.</p>{effectiveMax && <p className="selection-limit">Selecciona hasta {effectiveMax}. Has elegido {values.length}.</p>}<div className="chips" aria-invalid={Boolean(error)} aria-describedby={`hint-${field}${error?` error-${field}`:""}`}>{choices.map(item=><label className={values.includes(item)?"choice-check active":"choice-check"} key={item}><input type="checkbox" checked={values.includes(item)} onChange={()=>context.toggle(field,item)}/><span>{optionText(item)}</span></label>)}</div><ErrorMessage field={field}/>{otherField&&values.includes("Otro")&&<label id={`field-${otherField}`} className={`input other-detail${otherError?" field-error":""}`}><span>{visibleOtherLabel||"Especifica otra opción"}</span><input value={String(context.data[otherField]??"")} onChange={event=>context.setValue(otherField,event.target.value)} placeholder="Escribe aquí…"/><ErrorMessage field={otherField}/></label>}{!otherField&&<><button type="button" className="assistant-link" onClick={()=>setAdding(value=>!value)}>+ Añadir otra opción</button>{adding&&<div className="custom-choice-entry"><label className="input"><span>Escribe tu opción</span><input value={custom} onChange={event=>setCustom(event.target.value)} onKeyDown={event=>{if(event.key==="Enter"){event.preventDefault();add();}}}/></label><button type="button" className="secondary" disabled={!custom.trim()||Boolean(effectiveMax&&values.length>=effectiveMax&&!values.includes(custom.trim()))} onClick={add}>Añadir y seleccionar</button></div>}</>}</div></details>;
}

export default function Home() {
  const [step, setStep] = useState(0);
  const [manual,setManual]=useState(false);
  const [reviewVisible,setReviewVisible]=useState(false);
  const [setupBooking,setSetupBooking]=useState<{appointmentId:string;startTime:string}|null>(null);
  const receiveBooking=useCallback((booking:{appointmentId:string;startTime:string}|null)=>setSetupBooking(booking),[]);
  const [preparing,setPreparing]=useState(false);
  const [data, setData] = useState<FormState>(initial);
  const [status, setStatus] = useState<"idle" | "saving" | "sent" | "sent-without-link" | "error">("idle");
  const [draftReady, setDraftReady] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FormErrors>({});
  const [helpOpen, setHelpOpen] = useState(false);
  const [submissionError, setSubmissionError] = useState("");
  const [receipt,setReceipt]=useState<Receipt|null>(null);
  const submissionPending = useRef(false);
  const submissionComplete=Boolean(receipt)||status==="sent"||status==="sent-without-link";

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const savedReceipt=readReceipt(localStorage.getItem(receiptKey(window.location.hostname)));
      if(savedReceipt){setReceipt(savedReceipt);setStatus(savedReceipt.linkSent?'sent':'sent-without-link');setDraftReady(true);return;}
      const requestedStep = Number(new URLSearchParams(window.location.search).get("step"));
      if (new URLSearchParams(window.location.search).has("step") && Number.isInteger(requestedStep) && requestedStep >= 0 && requestedStep < steps.length) {setStep(requestedStep);setManual(true);setReviewVisible(true);}
      const draft = localStorage.getItem(onboardingDraftKey(window.location.hostname));
      if (draft) {
        try { setData(normalizeDraft(JSON.parse(draft) as FormState)); } catch { localStorage.removeItem(onboardingDraftKey(window.location.hostname)); }
      }
      setDraftReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => { if (draftReady&&!submissionComplete) localStorage.setItem(onboardingDraftKey(window.location.hostname), JSON.stringify(data)); }, [data, draftReady,submissionComplete]);

  const availableRegions = useMemo(() => {
    const countries = asArray(data.targetCountries);
    const regions = countries.flatMap((country) => regionsByCountry[country] || []);
    return [...new Set([...regions, ...(countries.includes("Otro") ? ["Otra región, provincia, estado o zona"] : []), "Otro"])];
  }, [data.targetCountries]);
  const goToStep = useCallback((next: number) => {
    setStep(next);
    setHelpOpen(false);
    setFieldErrors({});
    window.requestAnimationFrame(()=>document.getElementById(`onboarding-step-${next}`)?.scrollIntoView({behavior:"smooth",block:"start"}));
  }, []);
  const clearFieldError = useCallback((key: string) => setFieldErrors((previous) => {
    if (!previous[key]) return previous;
    const next = { ...previous };
    delete next[key];
    return next;
  }), []);
  const setValue = useCallback((key: string, value: string | string[] | boolean) => {
    setData((prev) => updateInlineField(prev,key,value));
    clearFieldError(key);
  }, [clearFieldError]);
  const saveBookingReference=useCallback((id:string)=>setValue("setupAppointmentId",id),[setValue]);
  const toggle = useCallback((key: string, item: string) => {
    setData((prev) => {
      const values = asArray(prev[key]);
      if (key === "sectors" && !values.includes(item) && values.length >= 3) {
        setFieldErrors((current) => ({ ...current, sectors: "Puedes seleccionar un máximo de 3 sectores prioritarios." }));
        return prev;
      }
      const next = values.includes(item) ? values.filter((v) => v !== item) : [...values, item];
      const validRegions = key === "targetCountries"
        ? asArray(prev.targetRegions).filter((region) => region === "Otro" || next.some((country) => (regionsByCountry[country] || []).includes(region)))
        : asArray(prev.targetRegions);
      const otherField = key === "mainService" ? "mainServiceOther" : key === "services" ? "servicesOther" : key === "sectors" ? "sectorsOther" : key === "geographies" ? "geographiesOther" : key === "targetCountries" ? "targetCountriesOther" : key === "targetRegions" ? "targetRegionsOther" : key === "targetClientTypes" ? "targetClientTypesOther" : "";
      setFieldErrors((current) => {
        if (!current[key]) return current;
        const nextErrors = { ...current };
        delete nextErrors[key];
        return nextErrors;
      });
      return {
        ...prev,
        [key]: next,
        ...(key === "targetCountries" ? {
          targetRegions: validRegions,
          ...(!validRegions.includes("Otro") ? { targetRegionsOther: "" } : {}),
        } : {}),
        ...(item === "Otro" && !next.includes("Otro") && otherField ? { [otherField]: "" } : {}),
      };
    });
  }, []);
  const focusField = useCallback((field: string) => {
    window.requestAnimationFrame(() => {
      const wrapper = document.getElementById(`field-${field}`)||document.getElementById(field==="setupBooking"?"setup-booking":field==="leadQuestionConfig"?"lead-form-options":field);
      wrapper?.scrollIntoView({ behavior: "smooth", block: "center" });
      window.setTimeout(() => wrapper?.querySelector<HTMLElement>("input, select, textarea, button")?.focus({ preventScroll: true }), 350);
    });
  }, []);
  const validate = (index: number) => {
    const errors: FormErrors = {};
    for (const key of requiredByStep[index]) {
      const value = data[key];
      const empty = Array.isArray(value) ? value.length === 0 : typeof value === "string" ? value.trim() === "" : !value;
      if (!empty) continue;
      if (key === "accuracy") errors[key] = "Debes confirmar que los datos son correctos.";
      else if (key === "terms") errors[key] = "Debes autorizar el uso de los datos para continuar.";
      else if (key === "ghlPreparationAuthorization") errors[key] = "Debes autorizar la preparación y validación de los datos de la futura subcuenta.";
      else errors[key] = `Falta completar “${labels[key] || key}”.`;
    }
    if (index === 1 && asArray(data.sectors).length > 3) errors.sectors = "Puedes seleccionar un máximo de 3 sectores prioritarios.";

    const validUrl = (value: string) => {
      try { return ["http:", "https:"].includes(new URL(value).protocol); } catch { return false; }
    };
    const website = String(data.website || "").trim();
    const driveUrl = String(data.driveAssetsUrl || "").trim();
    const email = String(data.contactEmail || "").trim();
    const businessEmail = String(data.businessEmail || "").trim();
    const billingEmail = String(data.billingEmail || "").trim();
    const phone = String(data.contactPhone || "").trim();
    if (index === 0 && website && !validUrl(website)) errors.website = "Escribe una dirección web completa, por ejemplo https://tudominio.com.";
    if (index === 0 && driveUrl && !validUrl(driveUrl)) errors.driveAssetsUrl = "Escribe un enlace válido que comience por https://.";
    if (index === 0 && businessEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(businessEmail)) errors.businessEmail = "Escribe un email corporativo válido, por ejemplo hola@empresa.com.";
    if (index === 0 && billingEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(billingEmail)) errors.billingEmail = "Escribe un email de facturación válido.";
    for (const colorField of ["brandPrimaryColor", "brandSecondaryColor", "brandAccentColor"]) {
      const color = String(data[colorField] || "").trim();
      if (index === 0 && color && !/^#[0-9A-Fa-f]{6}$/.test(color)) errors[colorField] = "Usa un color hexadecimal de 6 caracteres, por ejemplo #D4AF37.";
    }
    if (index === 0 && email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.contactEmail = "Escribe un correo válido, por ejemplo nombre@empresa.com.";
    if (index === 3 && phone && phone.replace(/\D/g, "").length < 7) errors.contactPhone = "Escribe un teléfono válido con al menos 7 números.";
    if(index===2){const issues=leadFormSubmissionIssues(data);if(issues.length)errors.leadQuestionConfig=issues[0];}
    if (index === 5) {
      const accessEmail = String(data.contactEmail || data.businessEmail || "").trim();
      if (!accessEmail) errors.contactEmail = "Añade un correo de contacto para coordinar la llamada.";
      if(!setupBooking)errors.setupBooking="Reserva tu llamada antes de enviar el formulario.";
    }
    setFieldErrors(errors);
    const firstError = Object.keys(errors)[0];
    if (firstError) focusField(firstError);
    return !firstError;
  };
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submissionPending.current||submissionComplete) return;
    for (let index = 0; index < requiredByStep.length; index += 1) {
      if (!validate(index)) {
        if (index !== step) {
          setStep(index);
          window.setTimeout(() => {
            document.querySelector<HTMLElement>(".validation-summary button")?.click();
          }, 80);
        }
        return;
      }
    }
    submissionPending.current = true;
    setStatus("saving");
    setSubmissionError("");
    const payload = { ...customerConnections(data), setupAppointmentStart:setupBooking?.startTime||String(data.setupAppointmentStart||''), submittedAt: new Date().toISOString(), source: "focus-productora-onboarding" };
    localStorage.setItem("focus-productora-last-submission", JSON.stringify(payload));
    try {
      const response = await fetch("/api/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ onboarding: payload }),
      });
      const result = await response.json() as {ok?:boolean;error?:string;saved?:{confirmed?:boolean;id?:string;submittedAt?:string};account?:{email?:string;accessReady?:boolean;accessLinkSent?:boolean}};
      if (!response.ok || !result.ok) throw new Error(result.error || "No se pudo guardar la configuración");
      const confirmedReceipt=submissionReceipt(result,payload) as Receipt;
      setReceipt(confirmedReceipt);
      try{localStorage.setItem(receiptKey(window.location.hostname),JSON.stringify(confirmedReceipt));localStorage.removeItem(onboardingDraftKey(window.location.hostname));}catch{/* A saved submission must remain successful if browser storage is unavailable. */}
      setStatus(result.account?.accessLinkSent === true ? "sent" : "sent-without-link");
      window.requestAnimationFrame(()=>document.getElementById('receipt-title')?.scrollIntoView({block:'start'}));
    } catch (submitError) {
      setSubmissionError(submitError instanceof SyntaxError || submitError instanceof TypeError
        ? "No pudimos confirmar si se guardó la configuración. Puedes reintentar el envío sin crear otra ficha."
        : submitError instanceof Error ? submitError.message : "No pudimos confirmar el guardado. Puedes reintentar el envío.");
      setStatus("error");
    } finally {
      submissionPending.current = false;
    }
  }

  const renderStep=(step:number)=><>
        {step === 4 && <><ConnectionChoices values={data} onChange={setValue} errors={fieldErrors}/><TextArea field="exceptions" label="¿Hay algo más que debamos saber?" placeholder="Cuéntanos cualquier detalle que quieras revisar en la llamada."/></>}
        {step === 0 && <><p className="intro">Configura la identidad comercial y los datos de contacto. Puedes empezar por la web y revisar la configuración propuesta.</p><div className="grid two"><Text field="companyName" label="Nombre comercial" placeholder="Ej. Productora Norte"/><Text field="ownerName" label="Persona de contacto" placeholder="Nombre de quien coordinará con Focus Business"/></div><div className="grid two"><Text field="businessEmail" label="Email corporativo" placeholder="hola@empresa.com"/><Text field="contactPhone" label="Teléfono corporativo" placeholder="+34 ..."/></div><OptionalEmail field="contactEmail"/><p className="config-hint">Indica la persona con quien coordinaremos las llamadas y la configuración de tu empresa.</p><Text field="website" label="Página web" placeholder="https://tuempresa.com"/><div className="grid two"><Select field="activity" label="Actividad principal" items={activityOptions}/><Text field="location" label="Ciudad o ciudades y país de operación" placeholder="Ej. Madrid y Barcelona, España"/></div><TextArea field="description" label="Descripción breve"/><div className="grid two"><EditableSelect field="primaryLanguage" label="Idioma principal" items={languageOptions} kind="language"/><EditableSelect field="timezone" label="Zona horaria" kind="timezone" items={["Europe/Madrid","Europe/Lisbon","Europe/Paris","Europe/London","Atlantic/Canary","America/Mexico_City","America/Bogota","America/Lima","America/Santiago","America/Argentina/Buenos_Aires","America/New_York"]}/></div><AdditionalLanguages/><section className="brand-color"><span className="color-label">Recursos e identidad visual</span><p>Comparte una carpeta de Google Drive con tu logo, imágenes, vídeos, trabajos y otros contenidos de marca que podamos utilizar en tus páginas de aterrizaje y emails de marketing. Si todavía no la tienes preparada, puedes añadirla después.</p><Text field="driveAssetsUrl" label="Enlace a tu carpeta de recursos (opcional)" placeholder="https://drive.google.com/drive/folders/..."/><div className="grid three"><ColorField field="brandPrimaryColor" label="Color corporativo primario" fallback="#D4AF37"/><ColorField field="brandSecondaryColor" label="Color corporativo secundario" fallback="#101D2D"/><ColorField field="brandAccentColor" label="Tercer color corporativo" fallback="#FFFFFF"/></div><div className="grid two"><FontField field="headingFont" label="Tipografía de títulos" items={headingFontOptions}/><FontField field="bodyFont" label="Tipografía de textos" items={bodyFontOptions}/></div></section></>}
        {step === 1 && <><p className="intro">Define con precisión qué vendes y qué empresas deben buscarse. Estos datos configuran automáticamente la prueba y el dashboard.</p><Multi field="mainService" title="Servicios prioritarios para esta prospección (selecciona uno o varios)" items={options.services} otherField="mainServiceOther" otherLabel="¿Qué otro servicio prioritario quieres incluir?" /><div className="grid two"><Select field="ticket" label="Valor habitual del servicio" items={["< 1.000 €", "1.000–3.000 €", "3.000–8.000 €", "8.000–20.000 €", "+20.000 €"]} /><Select field="priceModel" label="Modelo de precio" items={["Presupuesto personalizado", "Precio cerrado", "Retainer mensual", "Suscripción", "Comisión"]} /></div><div className="grid three"><Select field="monthlyCapacity" label="Capacidad mensual para nuevos proyectos" items={["1 proyecto", "2–3 proyectos", "4–6 proyectos", "7–10 proyectos", "Más de 10", "Depende del alcance"]} /><TextArea field="portfolioHighlights" label="Casos de éxito o portafolio (si corresponde)" placeholder="Ej. URL del portafolio y 2–3 proyectos relevantes, sector, resultado y tipo de pieza." /><TextArea field="referenceCompanies" label="Empresas de referencia que te gustaría captar" placeholder="Ej. marcas similares a clientes rentables actuales. Una empresa por línea; no incluyas datos privados." /></div><Multi field="services" title="Otros servicios que también quieres impulsar (opcional)" items={options.services} otherField="servicesOther" otherLabel="¿Qué otro servicio quieres impulsar? Ej. vídeo de casos de éxito" /><Multi field="audience" title="¿A qué público vendes?" items={options.audience} /><div className="grid two"><Multi field="sectors" title="Sectores prioritarios (elige solo los que realmente encajan)" items={options.sectors} otherField="sectorsOther" otherLabel="¿Qué otro sector es prioritario?" /><Multi field="targetClientTypes" title="Tipos de cliente objetivo" items={options.clientTypes} otherField="targetClientTypesOther" otherLabel="Describe el otro tipo de cliente" /></div><div className="grid two"><Multi field="geographies" title="Mercados generales" items={options.geographies} otherField="geographiesOther" otherLabel="Escribe el otro mercado o zona" /><Multi field="targetCountries" title="Países concretos donde quieres captar" items={options.countries} otherField="targetCountriesOther" otherLabel="Escribe el otro país" /><Multi field="targetRegions" title="Regiones específicas para la segmentación" items={availableRegions} otherField="targetRegionsOther" otherLabel="Escribe la otra región, provincia, estado o zona" /></div><div className="grid two"><Text field="targetCity" label="Ciudad objetivo principal" placeholder="Ej. Madrid; escribe 'Sin preferencia' si aplica" /><Text field="targetRegion" label="Región o zona objetivo" placeholder="Ej. Comunidad de Madrid, radio de 100 km" /></div><div className="grid three"><Select field="idealCompanySize" label="Tamaño ideal de empresa" items={["Autónomos", "1–10 empleados", "11–50 empleados", "51–200 empleados", "201–1.000 empleados", "+1.000 empleados"]} /><Text field="decisionMaker" label="Cargo que suele decidir la compra" placeholder="Ej. Dirección de marketing o CEO" /><Text field="minimumBudget" label="Valor o presupuesto mínimo aceptable" placeholder="Ej. proyectos desde 3.000 €" /></div><TextArea field="idealProfileDetail" label="Perfil ideal detallado" placeholder="Ej. empresa privada B2B, 11–50 empleados, equipo de marketing activo, publica contenido y contrata proveedores externos." /><TextArea field="prospectPreferences" label="Preferencias y señales que mejoran el encaje" placeholder="Ej. está contratando marketing, lanza productos, abre sedes o anuncia campañas." /><TextArea field="prospectExclusions" label="Exclusiones de prospección" placeholder="Ej. clientes actuales, competidores directos, administración pública, empresas sin web o fuera de España." /></>}
        {step === 2 && <CustomerQuestionsReview values={data} onChange={setValue}/> }
        {step === 3 && <><p className="intro">Identificamos a las personas y roles que se prepararán en la futura subcuenta. No solicites contraseñas ni accesos.</p><div className="grid three"><Text field="contactName" label="Persona de contacto" placeholder="Persona con quien coordinaremos la configuración" /><Text field="contactRole" label="Cargo" placeholder="Ej. Dirección comercial" /><p className="config-hint">Correo de contacto: {String(data.contactEmail||data.businessEmail||"Pendiente")} <button type="button" className="assistant-link" onClick={()=>goToStep(0)}>Editar correos en el paso 1</button></p></div><div className="grid two"><Text field="contactPhone" label="Teléfono / WhatsApp de trabajo" placeholder="+34 ..." /><TextArea field="initialTeamRoles" label="Equipo y roles iniciales" placeholder="Una persona por línea. Ej.: Ana Pérez — Administradora; Luis Gómez — Comercial; Marta Ruiz — Solo lectura." /></div><p className="config-hint">Las redes sociales se revisan en el paso 1.</p><details className="setup-disclosure client-meetings"><summary>Reuniones con tus clientes · Ver y editar</summary><p>Estas son tus preferencias para reunirte con tus futuros clientes. La llamada de configuración con Moisses dura 15 minutos.</p><div className="grid three"><Text field="bookingName" label="Nombre de la reunión" placeholder="Ej. Reunión de diagnóstico" /><Select field="meetingDuration" label="Duración" items={["15 minutos", "30 minutos", "45 minutos", "60 minutos"]} /><Select field="availability" label="Días disponibles" items={["Lunes–viernes", "Lunes–jueves", "Todos los días", "Variable"]} /></div><div className="grid two"><Text field="schedule" label="Horario de atención" placeholder="09:00–18:00" /></div><Select field="communicationTone" label="Tono de comunicación" items={["Cercano", "Profesional", "Directo", "Premium"]} /></details></>}

        {step === 5 && <><p className="intro">Comprueba tu ficha y confirma los datos para que podamos preparar tu configuración. Los detalles adicionales los coordinaremos contigo.</p><div className="summary"><p><b>Empresa</b>{String(data.companyName || "Pendiente")}</p><p><b>Ofertas prioritarias</b>{asArray(data.mainService).map((item) => item === "Otro" && data.mainServiceOther ? String(data.mainServiceOther) : item).join(", ") || String(data.mainService || "Pendiente")}</p><p><b>Cliente objetivo</b>{asArray(data.targetClientTypes).join(", ") || "Pendiente"}</p><p><b>Países</b>{asArray(data.targetCountries).join(", ") || "Pendiente"}</p><p><b>Próximo paso</b>Validar contigo la puesta en marcha</p></div><details className="assistant-details"><summary>Añadir fecha y persona de aprobación (opcional)</summary><div className="grid two"><Text field="launchDate" label="Fecha objetivo de lanzamiento" placeholder="Ej. 15/09/2026" /><Text field="approvalOwner" label="Responsable de aprobación" placeholder="Nombre y cargo" /></div></details><section className="portal-account"><div><span className="color-label">Contacto para la llamada</span><p>Usaremos este correo para coordinar tu llamada.</p></div><p className="portal-account-email"><b>Correo de contacto</b>{String(data.contactEmail || data.businessEmail || "Añade un correo de contacto")}</p></section><SetupBooking key={String(data.contactEmail||data.businessEmail||"")} email={String(data.contactEmail||data.businessEmail||"")} appointmentId={String(data.setupAppointmentId||"")} onReference={saveBookingReference} onVerified={receiveBooking}/><div id="field-accuracy" className={`check-field${fieldErrors.accuracy ? " field-error" : ""}`}><label className="check"><input type="checkbox" checked={Boolean(data.accuracy)} onChange={(e) => setValue("accuracy", e.target.checked)} aria-invalid={Boolean(fieldErrors.accuracy)} aria-describedby={fieldErrors.accuracy ? "error-accuracy" : undefined} /> Confirmo que los datos facilitados son correctos.</label><ErrorMessage field="accuracy" /></div><div id="field-terms" className={`check-field${fieldErrors.terms ? " field-error" : ""}`}><label className="check"><input type="checkbox" checked={Boolean(data.terms)} onChange={(e) => setValue("terms", e.target.checked)} aria-invalid={Boolean(fieldErrors.terms)} aria-describedby={fieldErrors.terms ? "error-terms" : undefined} /> Autorizo el uso de estos datos exclusivamente para configurar la captación y preparar la futura subcuenta.</label><ErrorMessage field="terms" /></div><div id="field-ghlPreparationAuthorization" className={`check-field${fieldErrors.ghlPreparationAuthorization ? " field-error" : ""}`}><label className="check"><input type="checkbox" checked={Boolean(data.ghlPreparationAuthorization)} onChange={(e) => setValue("ghlPreparationAuthorization", e.target.checked)} aria-invalid={Boolean(fieldErrors.ghlPreparationAuthorization)} aria-describedby={fieldErrors.ghlPreparationAuthorization ? "error-ghlPreparationAuthorization" : undefined} /> Autorizo a Focus Business a preparar y validar estos datos para una creación posterior aprobada de la subcuenta. Entiendo que este envío no la crea ni conecta.</label><ErrorMessage field="ghlPreparationAuthorization" /></div>{status === "error" && <div className="notice error">{submissionError || "No se pudo enviar la configuración. Inténtalo de nuevo; el borrador permanece guardado en este dispositivo."}</div>}</>}
        {step===3&&<><EmailSendingInfo/><SetupMeetingInfo/></>}



    {step===0&&<InlineExtras groups={["social","brand"]}/>}
    {step===1&&<><Select field="radarGoal" label="¿Qué quieres conseguir con Radar?" items={["Inspiración para contenido","Mejorar el posicionamiento de marca","Promocionar un servicio","Captar consultas comerciales","Definir una estrategia de contenidos","Otro"]}/><InlineExtras groups={["prices"]}/></>}
  </>;
  const ready=manual||Boolean(data.companyName);
  function applyDraftPatch(patch:FormState){
    setData(previous=>{
      if(patch.assistantPendingOptionsContext&&patch.assistantPendingOptionsContext!==JSON.stringify(inlineSuggestionContext(previous)))return previous;
      if(patch.assistantPendingOptions){
        const old=previous.assistantPendingOptionsContext===patch.assistantPendingOptionsContext?jsonList<SuggestedField>(previous.assistantPendingOptions):[];
        const next=jsonList<SuggestedField>(patch.assistantPendingOptions);
        patch={...patch,assistantPendingOptions:JSON.stringify([...old.filter(item=>!next.some(option=>option.field===item.field)),...next])};
      }
      return normalizeDraft({...previous,...patch});
    });
  }
  if(receipt)return <main className="single-onboarding"><SubmissionReceipt/></main>;
  return <FieldContext.Provider value={{data,errors:fieldErrors,setValue,toggle}}><main className="single-onboarding">
    <OnboardingAssistant reviewing={reviewVisible} onReview={()=>{setReviewVisible(true);goToStep(0);}} manual={manual} onWeb={()=>{setManual(false);setReviewVisible(false);}} onBusy={setPreparing} currentData={data} onHelpPatch={applyDraftPatch} onManual={()=>{setManual(true);setReviewVisible(true);goToStep(0);}} onApply={patch=>{
      setStatus("idle");setSubmissionError("");
      setData(previous=>{const oldWeb=String(previous.assistantWebsite||previous.website||"").replace(/\/$/,""),newWeb=String(patch.assistantWebsite||"").replace(/\/$/,"");return normalizeDraft({...((oldWeb&&oldWeb!==newWeb)?initial:previous),...patch,accuracy:false,terms:false,ghlPreparationAuthorization:false});});setStep(0);setReviewVisible(true);
    }}/>
    {reviewVisible&&!preparing&&<><header className="onboarding-heading"><h1>{manual?"Datos de tu empresa":"Revisa tus datos"}</h1><p>Puedes cambiar cualquier respuesta. Pulsa Continuar cuando acabes este paso.</p><button type="button" className="assistant-link" onClick={()=>{setManual(false);setReviewVisible(false);}}>Volver al inicio</button></header><form className="onboarding-form" onSubmit={submit} autoComplete="on" noValidate>
      {Object.keys(fieldErrors).length>0&&<div className="validation-summary" role="alert"><strong>Revisa los campos marcados.</strong><ul>{Object.entries(fieldErrors).map(([field,message])=><li key={field}><button type="button" onClick={()=>focusField(field)}>{message}</button></li>)}</ul></div>}
      <ol className="onboarding-checklist" aria-label="Paso actual">{steps.map(([name,detail],index)=>index===step&&<li id={`onboarding-step-${index}`} key={name}>
        <section className="onboarding-step card">
          <header className="current-step-heading"><span className="step-number">Paso {index+1} de 6</span><h2>{name}</h2><p>{detail}</p></header>
          <div className="onboarding-step-body">{step===index&&(ready?<>
            <button type="button" className="assistant-link" onClick={()=>setHelpOpen(value=>!value)}>Para qué sirve este paso</button>
            {helpOpen&&step===index&&<aside className="step-help"><h2>{helpByStep[index].title}</h2><dl>{helpByStep[index].items.map(([term,explanation])=><div key={term}><dt>{term}</dt><dd>{explanation}</dd></div>)}</dl></aside>}
            <fieldset disabled={preparing||submissionComplete}>{renderStep(index)}</fieldset>
            <footer>{index>0&&<button type="button" className="secondary" onClick={()=>goToStep(index-1)}>← Anterior</button>}{index<5?<button type="button" className="primary" onClick={()=>{if(validate(index))goToStep(index+1);}}>Continuar →</button>:<button className="primary" type="submit" disabled={status==="saving"||submissionComplete||!setupBooking}>{status==="saving"?"Enviando…":submissionComplete?"Configuración guardada":"Enviar configuración →"}</button>}</footer>

          </>:<p>Vuelve al inicio para completar los datos automáticamente o de forma manual.</p>)}</div>
        </section>
      </li>)}</ol>
    </form></>}
  </main></FieldContext.Provider>;
}
