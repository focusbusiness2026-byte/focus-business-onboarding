"use client";
import {useEffect,useRef,useState} from 'react';
import LeadQuestionsEditor,{type LeadQuestion} from './LeadQuestionsEditor';
import {jsonList} from '../../lib/assistant-config';
import {customerQuestionLanguage} from '../../lib/customer-journey.mjs';
import {approvedInlineGroups,inlineApprovalValue} from '../../lib/inline-onboarding.mjs';
import {leadFormChoices,leadFormMode,leadFormVariants,chooseLeadForm,generatedLeadForms,editLeadForm,personalizedLeadForm,leadFormContext,hasLeadBrief,leadFormPrepared} from '../../lib/lead-form-options.mjs';
import {normalizeLeadQuestions,checkedLeadQuestions,requiredLeadFields,isOtherAnswer,otherAnswer} from '../../lib/lead-question-rules.mjs';
type Values=Record<string,string|string[]|boolean>;
export default function CustomerQuestionsReview({values,onChange}:{values:Values;onChange:(field:string,value:string)=>void}){
 const [busy,setBusy]=useState(''),[error,setError]=useState(''),[status,setStatus]=useState(''),[variant,setVariant]=useState(false),[revision,setRevision]=useState(''),[previous,setPrevious]=useState<LeadQuestion[]|null>(null);
 const current=useRef(values),controller=useRef<AbortController|null>(null);
 useEffect(()=>{current.current=values;},[values]);
 useEffect(()=>()=>controller.current?.abort(),[]);
 const hasBrief=hasLeadBrief(values),prepared=leadFormPrepared(values),storedMode=leadFormMode(values),mode=prepared||storedMode!=='custom'?storedMode:'brief',language=customerQuestionLanguage(values),rawQuestions=jsonList<LeadQuestion>(String(values.leadQuestionConfig||''));
 const questions=(prepared?normalizeLeadQuestions(rawQuestions,language):[]) as LeadQuestion[];
 const bank=prepared?leadFormVariants(values):{custom:[]},choices=[...leadFormChoices,...(bank.custom.length?[{id:'custom',title:`Mi versión · ${bank.custom.length} preguntas`,description:'Recupera las preguntas que has personalizado. Puedes seguir editándolas.'}]:[])];
 // Keep unfinished manual edits until the client approves or generates a new version.
 const editableQuestions=rawQuestions.map(q=>({...q,type:q.type==='Selección múltiple'?'Selección única':q.type,required:true,options:q.type==='Respuesta corta'?[]:[...(q.options||[]).filter(o=>!isOtherAnswer(o)),otherAnswer(language)]}));
 const approved=approvedInlineGroups(values).includes('questions'),brief=String(values.leadQuestionBrief||'');
 const setApproved=(yes:boolean)=>onChange('assistantApprovals',inlineApprovalValue(values,'questions',yes));
 function apply(patch:Record<string,string>){for(const [key,value] of Object.entries(patch))onChange(key,value);setApproved(false);setStatus('');}
 const fingerprint=(v:Values)=>JSON.stringify([leadFormContext(v),customerQuestionLanguage(v),v.leadQuestionBrief,v.leadQuestionConfig,v.leadQuestionPreset,v.additionalLeadQuestions]);
 async function prepare(action:'generate'|'variant'|'translate'){
  if(busy||controller.current)return;
  if(!hasBrief){setError('Primero escribe qué quieres saber de tus contactos.');return;}
  if(action!=='generate'&&!prepared)return;
  const starting=fingerprint(values),requestController=new AbortController();controller.current=requestController;setBusy(action);setError('');setStatus('');
  const count=action==='translate'?questions.length:mode==='custom'?questions.length||4:8;
  try{
   const response=await fetch('/api/onboarding/assistant',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'lead_questions',contract:'lead-form-v2',count,language,brief,revision:action==='variant'?revision:'',translate:action==='translate',questions,context:leadFormContext(values),sourceText:String(values.additionalLeadQuestions||'')}),signal:AbortSignal.any([requestController.signal,AbortSignal.timeout(120000)])});
   const result=await response.json() as {ok?:boolean;questions:LeadQuestion[]};
   if(requestController.signal.aborted)return;
   if(!response.ok||!result.ok)throw Error('No pudimos preparar las preguntas. Tus datos siguen guardados; puedes intentarlo de nuevo.');
   if(fingerprint(current.current)!==starting)throw Error('Has cambiado el formulario durante la preparación. Conservamos tus cambios; vuelve a generar las preguntas.');
   const next=checkedLeadQuestions(result.questions,language);
   if(action==='variant'){setPrevious(questions);apply(personalizedLeadForm(values,next));setVariant(false);setRevision('');}
   else if(action==='translate')apply(editLeadForm(values,next));
   else if(mode==='custom')apply(personalizedLeadForm(values,next));
   else apply({...generatedLeadForms(prepared?values:{...values,leadQuestionPreset:mode,leadQuestionConfig:'[]',leadQuestionVariants:'{}'},next),additionalLeadQuestions:''});
   setStatus(action==='variant'?'Tu variante está lista. Revisa las preguntas antes de aprobarla.':action==='translate'?'Preguntas traducidas. Puedes revisar cada una.':'Tus preguntas están listas. Puedes cambiarlas antes de aprobarlas.');
  }catch(error){if(!requestController.signal.aborted)setError(error instanceof Error?error.message:'No pudimos preparar las preguntas. Conservamos las anteriores.');}
  finally{controller.current=null;if(!requestController.signal.aborted)setBusy('');}
 }
 return <section id="lead-form-options" className="lead-form-options" aria-labelledby="lead-form-options-title">
  <h2 id="lead-form-options-title">Preguntas para tus contactos</h2>
  <fieldset className="lead-form-workspace" disabled={Boolean(busy)}>
   <legend className="sr-only">Preparar preguntas de captación</legend>
   <label className="config-control"><span>¿Qué quieres saber de tus contactos?</span><textarea maxLength={2000} value={brief} onChange={e=>{onChange('leadQuestionBrief',e.target.value);setApproved(false);}} placeholder="Por ejemplo: qué vídeo necesitan, para qué lo usarán, cuándo quieren empezar y cuánto quieren invertir en el proyecto."/></label>
   <p className="config-hint">Usaremos lo que escribas, la información de tu empresa y su web, y las respuestas que ya has dado. Prepararemos listas de opciones o una respuesta corta cuando haga falta.</p>
   <div className="lead-contact-fields"><strong>Datos que se pedirán siempre</strong><ul>{requiredLeadFields.map(field=><li key={field}>{field==='Email'?'Correo electrónico':field} <span>Obligatorio</span></li>)}</ul><p>Estos tres campos no se pueden quitar. Todas las preguntas que añadas también serán obligatorias.</p></div>
   <p>Más preguntas pueden ayudar a filtrar mejor y encontrar contactos con mejor encaje, pero también hacer que menos personas terminen el registro. Podemos ajustarlo juntos en la llamada.</p>
   {hasBrief&&<fieldset className="lead-form-presets"><legend>¿Cuántas preguntas quieres añadir?</legend>{choices.map(choice=><label aria-label={`${choice.title}. ${choice.description}`} htmlFor={`lead-form-${choice.id}`} className={`lead-form-choice${mode===choice.id?' selected':''}`} key={choice.id}><input id={`lead-form-${choice.id}`} type="radio" name="lead-form-preset" value={choice.id} checked={mode===choice.id} onChange={()=>apply(chooseLeadForm(values,choice.id))}/><span><strong>{choice.title}</strong><small>{choice.description}</small></span></label>)}</fieldset>}
   {mode==='custom'&&<p className="notice">Estás editando tu versión personalizada, con {questions.length} preguntas.</p>}
   {(!hasBrief||mode!=='none')&&<button type="button" className="primary" disabled={!hasBrief} onClick={()=>void prepare('generate')}>{busy==='generate'?'Preparando tus preguntas…':'Crear preguntas con mis indicaciones'}</button>}
   {!hasBrief?<p className="config-hint">Primero escribe o pega qué quieres saber de tus contactos. Después podrás preparar tus preguntas.</p>:mode==='none'?<p className="notice">Tu formulario pedirá nombre, teléfono y correo, sin preguntas adicionales.</p>:prepared?<>
    {String(values.additionalLeadQuestions||'')&&<details className="lead-legacy-questions"><summary>Preguntas que habías escrito</summary><label className="config-control"><span>Tus preguntas y respuestas</span><textarea value={String(values.additionalLeadQuestions||'')} onChange={e=>{onChange('additionalLeadQuestions',e.target.value);setApproved(false);}}/></label><p className="config-hint">Pulsa «Crear preguntas con mis indicaciones» para convertirlas en preguntas editables.</p></details>}
    <LeadQuestionsEditor questions={editableQuestions} onChange={next=>apply(editLeadForm(values,next))} context={leadFormContext(values)} language={language} onLanguage={next=>{onChange('leadQuestionLanguage',next);setApproved(false);}} approved={approved} onApprove={setApproved} onTranslate={()=>void prepare('translate')} disabled={Boolean(busy)}/>
    <button type="button" className="secondary" aria-expanded={variant} onClick={()=>setVariant(!variant)}>Crear una variante</button>
    {variant&&<div className="lead-variant"><label className="config-control"><span>¿Qué quieres cambiar del formulario?</span><textarea maxLength={2000} value={revision} onChange={e=>setRevision(e.target.value)} placeholder="Por ejemplo: déjalo en 3 preguntas, quita la de presupuesto y añade una sobre la fecha de entrega."/></label><button type="button" className="primary" disabled={!revision.trim()} onClick={()=>void prepare('variant')}>Preparar esta variante</button></div>}
    {previous&&<button type="button" className="assistant-link" onClick={()=>{apply(personalizedLeadForm(values,previous));setPrevious(null);}}>Volver al formulario anterior</button>}
   </>:<p className="config-hint">Pulsa «Crear preguntas con mis indicaciones» para preparar el formulario con este texto.</p>}
  </fieldset>
  {busy&&<p className="notice" role="status" aria-live="polite">{busy==='variant'?'Estamos preparando los cambios que has pedido…':busy==='translate'?'Estamos traduciendo tus preguntas y respuestas…':'Estamos preparando las preguntas con tus indicaciones…'} Puede tardar un minuto. Mantén esta página abierta.</p>}
  {error&&<p role="alert" className="notice error">{error}</p>}{status&&<p className="notice" role="status">{status}</p>}
 </section>;
}
