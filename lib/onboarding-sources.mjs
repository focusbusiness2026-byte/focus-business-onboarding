import {completeQuestionnaire,questionnaireSections} from "./onboarding-questionnaire.mjs";
import {PreparationError,preparationErrorCode} from './assistant-progress.mjs';
export const maxSourceLinks=5;
export function cleanSourceEntry(value){
  let text=String(value||"").trim().replace(/^["'“”‘’]+|["'“”‘’),;]+$/g,"").trim();
  const profile=text.match(/^(instagram|tiktok|youtube|x|twitter)\s*[: ]\s*@?([a-z\d_.-]+)$/i);
  if(profile){const network=profile[1].toLowerCase(),host={instagram:"instagram.com",tiktok:"tiktok.com",youtube:"youtube.com",x:"x.com",twitter:"x.com"}[network];return `https://${host}/${["tiktok","youtube"].includes(network)?"@":""}${profile[2]}`;}
  text=text.replace(/\s*([.:/])\s*/g,"$1");
  if(!/^https?:\/\//i.test(text)&&/^(?:https?|htps?|ttps?)(?::|\/)/i.test(text))text=text.replace(/^(?:https?|htps?|ttps?)(?::?\/{0,2}|:\/{0,2})/i,"https://");
  return text;
}
export function sourceEntryFeedback(value){
  if(!String(value||"").trim())return {kind:"empty",message:"",url:""};
  try{const url=normalizeSourceLinks([value])[0];return {kind:"valid",message:url!==String(value).trim()?`Lo entendimos como ${url}`:"Enlace listo.",url};}
  catch(error){return {kind:"invalid",message:error.message,url:""};}
}
export function normalizeSourceLinks(raw){
  if(!Array.isArray(raw))throw Error("Añade al menos un enlace público de tu empresa.");
  const entries=raw.map(cleanSourceEntry).filter(Boolean);
  if(entries.length>maxSourceLinks)throw Error(`Puedes añadir hasta ${maxSourceLinks} enlaces.`);
  const result=[];
  for(const entry of entries){
    if(entry.length>2048)throw Error("Uno de los enlaces es demasiado largo.");
    if(/^[^\s/:@]+@[^\s/@]+\.[^\s/@]+$/.test(entry))throw Error("Eso parece un correo. Escribe tu web, por ejemplo tuempresa.com.");
    if(/^@/.test(entry))throw Error("Pega el enlace del perfil, por ejemplo instagram.com/tuempresa.");
    let url;try{url=new URL(/^[a-z][\w+.-]*:/i.test(entry)?entry:`https://${entry}`);}catch{throw Error("No reconocemos ese enlace. Prueba con tuempresa.com o pega el enlace completo.");}
    const host=url.hostname.toLowerCase();
    if(!host.includes('.'))throw Error("Falta el final del enlace. Escríbelo como tuempresa.com o pega el enlace de tu red social.");
    if(!["https:","http:"].includes(url.protocol)||url.username||url.password||(url.port&&!['80','443'].includes(url.port))||/^\[|^[\d.]+$/.test(host)||/\.(?:localhost|local|internal|test|invalid)$/.test(host))throw Error("Ese enlace no se puede usar. Copia el enlace público de tu empresa.");
    if(socialNetwork(url.href)&&/^\/(?:accounts\/login|login|feed|checkpoint)?\/?$/i.test(url.pathname))throw Error("Copia el enlace de tu perfil o página de empresa, no la portada de la red social.");
    url.hash="";for(const key of [...url.searchParams.keys()])if(/^utm_|^(?:fbclid|gclid)$/i.test(key))url.searchParams.delete(key);
    if([...url.searchParams.keys()].some(key=>/^(?:access_token|token|api_key|key|password|secret|auth|authorization)$/i.test(key)))throw Error("Utiliza un enlace público sin claves ni datos de acceso.");
    const key=url.href.replace(/\/$/,"");if(!result.some(item=>item.replace(/\/$/,"")===key))result.push(url.href);
  }
  if(!result.length)throw Error("Añade al menos un enlace público de tu empresa.");return result;
}
export function socialNetwork(raw){try{const host=new URL(raw).hostname.toLowerCase().replace(/^www\./,"");return Object.entries({"instagram.com":"Instagram","linkedin.com":"LinkedIn","facebook.com":"Facebook","tiktok.com":"TikTok","youtube.com":"YouTube","youtu.be":"YouTube","vimeo.com":"Vimeo","behance.net":"Behance","x.com":"X","twitter.com":"X"}).find(([domain])=>host===domain||host.endsWith(`.${domain}`))?.[1]||"";}catch{return "";}}
export function sourceIdentity(raw){try{const url=new URL(raw);return url.origin+url.pathname.replace(/\/$/,"")+url.search;}catch{return "";}}
const companyTokens=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().split(/[^a-z0-9]+/).filter(word=>word.length>2&&!['studio','digital','estudio','creative','creativo','productora','audiovisual','agency','agencia','films','film','the','and'].includes(word));
export function sameSourceCompany(primary,other,link){
  const field=(result,key)=>result.fields?.find(item=>item.key===key)?.value||"";
  if(new URL(primary.website).origin===new URL(link).origin)return true;
  const socials=field(primary,"companySocialLinks");if(socials.includes(link.replace(/\/$/,"")))return true;
  const a=companyTokens(field(primary,"companyName")),b=companyTokens(field(other,"companyName"));return a.length>0&&b.some(word=>a.includes(word));
}
export function mergeSourceAnalyses(accepted,links,reports){
  const primary=accepted[0],byField=new Map();
  for(const analysis of accepted)for(const field of analysis.fields||[]){
    const previous=byField.get(field.key);
    if(!previous)byField.set(field.key,{...field});
    else if(["companySocialLinks","servicesOther","portfolioHighlights"].includes(field.key)&&field.value&&!previous.value.includes(field.value))byField.set(field.key,{...previous,value:[previous.value,field.value].filter(Boolean).join("\n").slice(0,3000)});
  }
  const suppliedSocial=links.filter(url=>socialNetwork(url)&&reports.find(report=>report.url===url)?.status!=="different_company");
  if(suppliedSocial.length){const previous=byField.get("companySocialLinks");byField.set("companySocialLinks",{key:"companySocialLinks",label:"Redes sociales",status:"suggested",sourceUrl:previous?.sourceUrl||"",evidence:"Enlaces públicos aportados para esta configuración.",value:[previous?.value,...suppliedSocial].filter(Boolean).join("\n")});}
  const questions=completeQuestionnaire(accepted.flatMap(analysis=>analysis.questions||[]));
  const decisions=new Map();for(const analysis of accepted)for(const plan of analysis.stepPlans||[])for(const decision of plan.decisions||[]){const previous=decisions.get(decision.field);if(!previous||previous.status==="pending"&&decision.status!=="pending")decisions.set(decision.field,decision);}
  const stepPlans=questionnaireSections.map(section=>({...primary.stepPlans?.find(plan=>plan.section===section.id),section:section.id,decisions:questions.filter(q=>q.section===section.id).map(q=>decisions.get(q.field)).filter(Boolean)}));
  const unique=(values,key)=>[...new Map(values.map(value=>[key(value),value])).values()];
  const warnings=[...new Set(accepted.flatMap(analysis=>analysis.warnings||[]))];
  if(reports.some(report=>report.status!=="used"&&report.status!=="covered"))warnings.push("Algunos enlaces no pudieron utilizarse. La configuración se preparó con la información disponible.");
  return {...primary,ok:true,fields:[...byField.values()],questions,stepPlans,priceEntries:unique(accepted.flatMap(analysis=>analysis.priceEntries||[]),price=>JSON.stringify([price.service,price.amount,price.currency,price.basis])),leadQuestions:unique(accepted.flatMap(analysis=>analysis.leadQuestions||[]),question=>question.question).slice(0,15),sources:[...new Set(accepted.flatMap(analysis=>analysis.sources||[]))],inputLinks:links,sourceReports:reports,warnings,usage:accepted.reduce((sum,analysis)=>({inputTokens:sum.inputTokens+(analysis.usage?.inputTokens||0),outputTokens:sum.outputTokens+(analysis.usage?.outputTokens||0)}),{inputTokens:0,outputTokens:0})};
}
export async function analyzeSourceLinks(raw,{analyze,onEvent=()=>{}}={}){
  let lastError;
  const links=normalizeSourceLinks(raw),ordered=[...links].sort((a,b)=>Number(Boolean(socialNetwork(a)))-Number(Boolean(socialNetwork(b)))),accepted=[],reports=[];
  for(const url of ordered){
    onEvent({type:'source',message:`Revisando ${new URL(url).hostname}…`});
    if(accepted.some(analysis=>(analysis.sources||[]).some(source=>sourceIdentity(source)===sourceIdentity(url)))){reports.push({url,status:"covered"});continue;}
    try{const result=await analyze(url,{primary:accepted.length===0});if(!result?.ok||result.stepPlans?.length!==6||new Set(result.stepPlans.flatMap(plan=>(plan.decisions||[]).map(decision=>decision.field))).size!==completeQuestionnaire().length)throw Error("unavailable");if(accepted.length&&!sameSourceCompany(accepted[0],result,url)){reports.push({url,status:"different_company"});continue;}accepted.push(result);reports.push({url,status:"used"});onEvent({type:'source',message:`Información de ${new URL(url).hostname} incorporada.`});}catch(error){lastError=error;reports.push({url,status:"unavailable"});if(!accepted.length)onEvent({type:'reset'});onEvent({type:'source',message:`No se completó la preparación con ${new URL(url).hostname}.`});}
  }
  if(!accepted.length){const code=preparationErrorCode(lastError);if(code!=='unavailable')throw new PreparationError(code);throw Error("No pudimos consultar los enlaces. Prueba con otro enlace público o completa los datos manualmente.");}
  return mergeSourceAnalyses(accepted,links,links.map(url=>reports.find(report=>report.url===url)));
}
