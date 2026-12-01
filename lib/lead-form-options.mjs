import {normalizeLeadQuestions,checkedLeadQuestions,requiredLeadFields,leadQuestionIssues} from './lead-question-rules.mjs';
const parse=value=>{try{return JSON.parse(String(value||''));}catch{return null;}};
export const hasLeadBrief=values=>typeof values.leadQuestionBrief==='string'&&Boolean(values.leadQuestionBrief.trim());
export const leadFormPrepared=values=>hasLeadBrief(values)&&values.leadQuestionSourceText===values.leadQuestionBrief.trim();
const list=value=>{const parsed=Array.isArray(value)?value:parse(value);return (Array.isArray(parsed)?parsed:[]).filter(q=>q&&typeof q.question==='string'&&typeof q.type==='string').map((q,i)=>({...q,id:String(i+1),required:true,options:Array.isArray(q.options)?q.options.filter(o=>typeof o==='string'):[]}));};
export const leadFormChoices=[
 {id:'qualified',title:'7–8 preguntas',description:'Más información para filtrar. Puede atraer contactos con mejor encaje, pero más personas pueden abandonar el formulario.'},
 {id:'brief',title:'4 preguntas',description:'Un recorrido breve para conocer lo esencial y facilitar el registro.'},
 {id:'none',title:'Sin preguntas adicionales',description:'Solo nombre, teléfono y correo. Menos pasos, con menos información para filtrar.'},
];
export function leadFormMode(values){return ['qualified','brief','none','custom'].includes(values.leadQuestionPreset)?values.leadQuestionPreset:(list(values.leadQuestionConfig).length||String(values.additionalLeadQuestions||'').trim()?'custom':'brief');}
export function leadFormVariants(values){
 const stored=parse(values.leadQuestionVariants)||{};
 const bank={qualified:list(stored.qualified),brief:list(stored.brief),custom:list(stored.custom)};
 const current=list(values.leadQuestionConfig),mode=leadFormMode(values);if(mode!=='none'&&current.length)bank[mode]=current;
 return bank;
}
export function hasLeadFormVariants(values){const bank=leadFormVariants(values);return bank.qualified.length>=7&&bank.qualified.length<=8&&bank.brief.length===4;}
const textOf=questions=>questions.map(q=>`${q.question}\n${q.options.length?'Respuestas: '+q.options.join(' | '):'Respuesta libre'}`).join('\n\n');
export function chooseLeadForm(values,mode){
 if(!['qualified','brief','none','custom'].includes(mode))throw Error('Elige un formato de formulario.');
 const bank=leadFormVariants(values),patch={leadQuestionPreset:mode,leadQuestionVariants:JSON.stringify(bank),leadQuestionConfig:JSON.stringify(mode==='none'?[]:mode==='custom'?bank.custom:bank[mode])};
 if(mode==='custom')patch.additionalLeadQuestions=String(values.additionalLeadQuestions||'')||(bank.custom.length?'':textOf(list(values.leadQuestionConfig)));
 return patch;
}
export function generatedLeadForms(values,questions){
 const qualified=list(checkedLeadQuestions(questions,values.leadQuestionLanguage));if(qualified.length<7||qualified.length>8)throw Error('No se pudieron preparar las opciones. Conservamos tus preguntas.');
 const bank={...leadFormVariants(values),qualified,brief:qualified.slice(0,4)},mode=leadFormMode(values);
 return {leadQuestionPreset:mode,leadQuestionVariants:JSON.stringify(bank),leadQuestionConfig:JSON.stringify(mode==='none'?[]:mode==='custom'?list(values.leadQuestionConfig):bank[mode]),leadQuestionSourceText:String(values.leadQuestionBrief||'').trim()};
}
export function editLeadForm(values,questions){const bank=leadFormVariants(values),next=list(questions);return {leadQuestionPreset:'custom',leadQuestionConfig:JSON.stringify(next),leadQuestionVariants:JSON.stringify({...bank,custom:next}),additionalLeadQuestions:''};}
export function personalizedLeadForm(values,questions){const next=list(checkedLeadQuestions(questions,values.leadQuestionLanguage));return {leadQuestionPreset:'custom',leadQuestionConfig:JSON.stringify(next),leadQuestionVariants:JSON.stringify({...leadFormVariants(values),custom:next}),additionalLeadQuestions:'',leadQuestionSourceText:String(values.leadQuestionBrief||'').trim()};}
export function activeLeadFormPayload(values){
 const mode=leadFormMode(values);
 const contact={leadFields:[...requiredLeadFields],leadFieldsOther:''};
 const config=JSON.stringify(normalizeLeadQuestions(list(values.leadQuestionConfig),values.leadQuestionLanguage));
 return mode==='none'||!leadFormPrepared(values)?{...contact,leadQuestionConfig:'[]',additionalLeadQuestions:''}:mode==='custom'?{...contact,leadQuestionConfig:config}:{...contact,leadQuestionConfig:config,additionalLeadQuestions:''};
}
export function leadFormSubmissionIssues(values){
 if(leadFormMode(values)==='none'||!leadFormPrepared(values))return [];
 const parsed=typeof values.leadQuestionConfig==='string'?parse(values.leadQuestionConfig):[];
 if(values.leadQuestionConfig&&!Array.isArray(parsed))return ['Revisa las preguntas de Captación antes de continuar.'];
 if(Array.isArray(parsed)&&parsed.some(q=>!q||typeof q.question!=='string'||typeof q.type!=='string'||!Array.isArray(q.options)))return ['Revisa las preguntas de Captación antes de continuar.'];
 return leadQuestionIssues(normalizeLeadQuestions(parsed,values.leadQuestionLanguage));
}
// Reuse the public website analysis and the client's earlier commercial answers.
// Personal contacts, private resource links and retired campaign settings are not needed to qualify buyers.
const leadContextFields=['companyName','website','activity','activityOther','description','mainService','mainServiceOther','services','servicesOther','ticket','priceModel','minimumBudget','servicePrices','audience','sectors','sectorsOther','geographies','targetCity','targetRegion','targetRegions','targetCountries','targetClientTypes','idealCompanySize','idealProfileDetail','decisionMaker','prospectExclusions','prospectPreferences','monthlyCapacity','portfolioHighlights','referenceCompanies','primaryLanguage','additionalLanguages','otherLanguages','formality'];
export function leadFormContext(values){return Object.fromEntries(leadContextFields.filter(key=>Array.isArray(values[key])?values[key].length:values[key]).map(key=>[key,values[key]]));}
