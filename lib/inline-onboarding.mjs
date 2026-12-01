import {completeQuestionnaire,questionnairePatch,questionnaireVersion,reviewCoveredFields,matchesCondition,hasQuestionAnswer,questionOptions} from "./onboarding-questionnaire.mjs";
import {stepPlanAnswers,proposalFields} from "./onboarding-plan.mjs";
import {normalizeReviewValues,normalizePatch,jsonList,parseSocialProfiles,serializeSocialProfiles} from "./assistant-config.ts";
import {customerPatch} from "./customer-journey.mjs";
import {pendingOptionsContext} from "./pending-options.mjs";
import {customerQuestionnaire} from "./onboarding-customer.mjs";
import {leadFormMode} from './lead-form-options.mjs';
const identity=value=>{try{const url=new URL(String(value));return url.origin+url.pathname.replace(/\/$/,"");}catch{return "";}};
const approvalFields={social:["socialProfiles","companySocialLinks"],brand:["logoUrl","brandPrimaryColor","brandSecondaryColor","brandAccentColor","headingFont","bodyFont","formality"],prices:["servicePrices","ticket","priceModel","minimumBudget"],questions:["leadQuestionConfig","leadQuestionLanguage","leadQuestionPreset","additionalLeadQuestions","leadQuestionBrief"]};
const signature=(group,data)=>JSON.stringify((approvalFields[group]||[]).map(field=>data[field]??""));
function approvalEntries(data){try{const value=JSON.parse(String(data.assistantApprovals||"[]"));return Array.isArray(value)?value.filter(entry=>entry&&typeof entry.group==="string"&&typeof entry.signature==="string"):[];}catch{return [];}}
export function approvedInlineGroups(data){return approvalEntries(data).filter(entry=>entry.signature===signature(entry.group,data)).map(entry=>entry.group);}
export function inlineApprovalValue(data,group,approved){return JSON.stringify([...approvalEntries(data).filter(entry=>entry.group!==group),...(approved?[{group,signature:signature(group,data)}]:[])]);}
export function hasAdditionalEmail(data){return typeof data.additionalEmailEnabled==="boolean"?data.additionalEmailEnabled:Boolean(data.contactEmail&&data.contactEmail!==data.businessEmail);}
export function updateInlineField(data,key,value){
  const next={...data,[key]:value};
  if(key==="additionalEmailEnabled")next.contactEmail=value?hasAdditionalEmail(data)?data.contactEmail||"":"":data.businessEmail||"";
  if(key==="businessEmail"&&!hasAdditionalEmail(data))next.contactEmail=value;
  if(String(next.contactEmail||next.businessEmail||'').trim().toLowerCase()!==String(data.contactEmail||data.businessEmail||'').trim().toLowerCase()){
    next.setupAppointmentId='';next.setupAppointmentStart='';
  }
  if(key==="ownerName"&&(!data.contactName||data.contactName===data.ownerName))next.contactName=value;
  if(key==="contactName"&&(!data.ownerName||data.ownerName===data.contactName))next.ownerName=value;
  return next;
}
export function automaticStepPatch(section,data,options){
  const questions=customerQuestionnaire(),answers={};
  for(const question of questions.filter(q=>q.section===section&&proposalFields.includes(q.field)&&matchesCondition(q.when,data)&&!hasQuestionAnswer(q,data)&&!(Array.isArray(data[q.field])?data[q.field].length:String(data[q.field]||"").trim()))){
    const option=(options.find(item=>item.field===question.field)?.options||[]).find(item=>item.mode==="value"&&typeof item.value==="string"&&item.value.trim()&&!/^Otr[oa]\b/i.test(item.value)&&!(/\b(?:ya (?:tenemos|utilizamos|está|hay|tengo)|acceso enviado|cuenta.*activa)\b/i.test(item.value))&&(question.type==="text"||questionOptions(question,data).includes(item.value)));
    if(option)answers[question.field]=question.type==="multi"?[option.value]:option.value;
  }
  const normalized=questionnairePatch({...data,...answers});
  return Object.fromEntries(Object.keys(answers).flatMap(field=>[field,questions.find(q=>q.field===field)?.otherField].filter(Boolean).map(key=>[key,normalized[key]])));
}
export function automaticConfigurationPatch(data,options){
  let next={...data};for(let section=0;section<6;section++)next={...next,...automaticStepPatch(section,next,options)};
  return {...next,accuracy:false,terms:false,ghlPreparationAuthorization:false};
}
export function prepareInlineConfiguration(analysis,current={}){
  const previousIdentity=current.assistantWebsite||current.website;
  const questions=completeQuestionnaire(analysis.questions),sameCompany=identity(previousIdentity)!==""&&identity(previousIdentity)===identity(analysis.website);
  const fields=new Set([...reviewCoveredFields,"logoUrl","socialProfiles","servicePrices","communicationLanguages","otherLanguages","formality","headingFont","bodyFont","activityOther","primaryLanguageOther","languageCustomOptions","timezoneCustomOptions","leadQuestionPreset","leadQuestionVariants","leadQuestionBrief","leadQuestionSourceText","additionalLeadQuestions",...questions.flatMap(q=>[q.field,q.otherField].filter(Boolean))]);
  const retained=sameCompany?Object.fromEntries(Object.entries(current).filter(([key,value])=>fields.has(key)&&(Array.isArray(value)?value.length:typeof value==="string"&&value.trim()))):{};
  const profile=normalizePatch(normalizeReviewValues({...Object.fromEntries(analysis.fields.map(field=>[field.key,field.value])),website:analysis.website,...(analysis.logo?{logoUrl:analysis.logo.url}:{}),...(analysis.priceEntries?.length?{servicePrices:JSON.stringify(analysis.priceEntries)}:{})}));
  if(sameCompany){
    const profiles=[...jsonList(current.socialProfiles),...parseSocialProfiles(String(current.companySocialLinks||"")),...jsonList(profile.socialProfiles)].filter(item=>item&&typeof item.url==="string"&&/^https?:\/\//i.test(item.url));
    const merged=[...new Map(profiles.map(item=>[item.url.replace(/\/$/,""),item])).values()];
    retained.socialProfiles=JSON.stringify(merged);retained.companySocialLinks=serializeSocialProfiles(merged);
  }
  const answers={...stepPlanAnswers(analysis.stepPlans||[]),...profile,...retained};
  retained.leadQuestionPreset=sameCompany?leadFormMode(current):'brief';
  const leadQuestions=sameCompany&&current.leadQuestionConfig?current.leadQuestionConfig:'[]';
  const result=customerPatch({...profile,...retained,...questionnairePatch(answers,questions),additionalEmailEnabled:sameCompany&&hasAdditionalEmail(current),website:analysis.website,assistantWebsite:analysis.website,assistantSourceLinks:JSON.stringify(analysis.inputLinks||[analysis.website]),assistantSourceReports:JSON.stringify(analysis.sourceReports||[]),assistantQuestionnaireVersion:questionnaireVersion,assistantStepPlans:JSON.stringify(analysis.stepPlans||[]),assistantPendingOptions:"[]",assistantPendingOptionsContext:"",assistantApprovals:"[]",additionalLeadQuestions:sameCompany?String(current.additionalLeadQuestions||""):"",leadQuestionConfig:leadQuestions,leadQuestionLanguage:sameCompany&&current.leadQuestionLanguage?current.leadQuestionLanguage:"Español",accuracy:false,terms:false,ghlPreparationAuthorization:false});
  if(sameCompany&&hasAdditionalEmail(current))result.contactEmail=String(current.contactEmail||"");
  return result;
}
export function inlineSuggestionContext(data){
  const choices=customerQuestionnaire().filter(q=>proposalFields.includes(q.field)).flatMap(q=>{
    const value=data[q.field],text=Array.isArray(value)?value.join(", "):typeof value==="string"?value:"";
    return text?[`${q.question}: ${text.slice(0,130)}`]:[];
  });
  return pendingOptionsContext({...data,description:[choices.length?`Preferencias de configuración propuestas o elegidas; no son hechos publicados: ${choices.join("; ")}`:"",String(data.description||"")].filter(Boolean).join("\n").slice(0,1800)});
}
