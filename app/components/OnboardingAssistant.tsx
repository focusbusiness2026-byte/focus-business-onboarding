"use client";
import {useEffect,useRef,useState} from "react";
import {readAssistantResponse,PreparationError} from '../../lib/assistant-progress.mjs';
import ContextHelp,{type HelpUpdate} from "./ContextHelp";
import {configureOnboarding} from "../../lib/configure-onboarding.mjs";
import {normalizeSourceLinks,maxSourceLinks,sourceEntryFeedback} from "../../lib/onboarding-sources.mjs";
import {jsonList} from "../../lib/assistant-config";
import {customerError} from "../../lib/customer-journey.mjs";
import {retiredCustomerFields} from "../../lib/onboarding-customer.mjs";
type Values=Record<string,string|string[]|boolean>;
type LinkNote={kind:string;message:string;url?:string};
type SourceReport={url:string;status:string};
type ProgressEvent={type:string;message?:string;section?:number;answers?:{label:string;value:string;suggested?:boolean}[]};
const sectionNames=["Empresa","Oferta","Captación","Equipo","Herramientas","Revisión"];
export default function OnboardingAssistant({onApply,onManual,onWeb,onBusy,onHelpPatch,currentData,manual,reviewing,onReview}:{onApply:(patch:Values)=>void;onManual:()=>void;onWeb:()=>void;onBusy:(busy:boolean)=>void;onHelpPatch:(patch:Values)=>void;currentData:Values;manual:boolean;reviewing:boolean;onReview:()=>void}){
  const [enteredLinks,setEnteredLinks]=useState<string[]|null>(null),[phase,setPhase]=useState<"idle"|"sources"|"steps">("idle"),[error,setError]=useState(""),[message,setMessage]=useState("");
  const [helpOpen,setHelpOpen]=useState(false),[completed,setCompleted]=useState<number[]>([]),[linkNotes,setLinkNotes]=useState<Record<number,LinkNote>>({});
  const [entryMode,setEntryMode]=useState<"choice"|"automatic">("choice");
  const [progressMessage,setProgressMessage]=useState(''),[previews,setPreviews]=useState<Record<number,NonNullable<ProgressEvent['answers']>>>({}),[elapsed,setElapsed]=useState(0);
  const controller=useRef<AbortController|null>(null),sourceInput=useRef<HTMLInputElement>(null);
  const savedLinks=jsonList<string>(currentData.assistantSourceLinks).filter(value=>typeof value==="string");
  const links=enteredLinks??(savedLinks.length?savedLinks:[String(currentData.website||"")]);
  const reports=jsonList<SourceReport>(currentData.assistantSourceReports);
  let prepared=false;try{prepared=Boolean(currentData.assistantPreparedSections)&&currentData.assistantPreparedLinks===JSON.stringify(normalizeSourceLinks(links));}catch{ /* Incomplete typing is explained beside the field. */ }
  const canResume=prepared&&enteredLinks===null;
  const working=phase!=="idle",done=working?completed:prepared?[0,1,2,3,4,5]:[];
  const activeSection=working?done.length:null;
  useEffect(()=>{if(!working)return;const start=Date.now(),timer=window.setInterval(()=>setElapsed(Math.floor((Date.now()-start)/1000)),1000);return()=>window.clearInterval(timer);},[working]);
  useEffect(()=>()=>controller.current?.abort(),[]);
  function changeLinks(next:string[]){setEnteredLinks(next);setError("");setMessage("");setLinkNotes({});onHelpPatch({assistantSourceLinks:JSON.stringify(next.map(link=>{try{return normalizeSourceLinks([link])[0];}catch{return "";}}))});}
  function chooseManual(){controller.current?.abort();setPhase("idle");onBusy(false);setError("");onManual();}
  function chooseWeb(){setEnteredLinks(null);onWeb();window.requestAnimationFrame(()=>{sourceInput.current?.scrollIntoView({behavior:"smooth",block:"center"});sourceInput.current?.focus({preventScroll:true});});}
  async function analyze(){
    if(phase!=="idle")return;
    const feedback=links.map(sourceEntryFeedback),notes:Record<number,LinkNote>={};
    feedback.forEach((note,index)=>{if(note.kind!=="empty")notes[index]=note;});
    if(!links.some(link=>link.trim()))notes[0]={kind:"invalid",message:"Escribe tu web o pega el enlace de una red social."};
    setLinkNotes(notes);
    const invalid=Object.entries(notes).find(([,note])=>note.kind==="invalid");
    if(invalid){document.querySelector<HTMLInputElement>(`[name="assistantSource${invalid[0]}"]`)?.focus();return;}
    let normalized:string[];try{normalized=normalizeSourceLinks(links);}catch(error){setError(error instanceof Error?error.message:"Revisa los enlaces.");return;}
    const requestController=new AbortController();controller.current=requestController;onBusy(true);setError("");setMessage("");setPreviews({});setElapsed(0);setProgressMessage('Abriendo los enlaces de tu empresa…');
    try{
      const patch=await configureOnboarding(normalized,currentData,{
        signal:requestController.signal,
        onPhase:(next:"sources"|"steps")=>setPhase(next),
        onProgress:(next:number[])=>setCompleted(next),
        onEvent:(event:ProgressEvent)=>{
          if(event.type==='reset'){setPreviews({});setCompleted([]);}
          if(event.type==='source'&&event.message)setProgressMessage(event.message);
          const section=event.section;
          if(event.type==='section'&&typeof section==='number'&&Number.isInteger(section)&&section>=0&&section<6){setPreviews(previous=>({...previous,[section]:event.answers||[]}));setProgressMessage(`${sectionNames[section]}: propuesta preparada.`);}
        },
        request:async(payload:{links?:string[]},onEvent?:(event:ProgressEvent)=>void)=>{const response=await fetch("/api/onboarding/assistant",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...payload,...(payload.links?{stream:true}:{})}),signal:requestController.signal});const result=await readAssistantResponse(response,onEvent) as {ok?:boolean;error?:string};if(!response.ok||!result.ok)throw Error(result.error||"unavailable");return result;}
      }) as Values;
      if(requestController.signal.aborted)return;
      onApply(patch);setEnteredLinks(normalized);setMessage("Ya está. Revisa los datos de tu empresa.");
    }catch(error){if(!requestController.signal.aborted){setCompleted([]);setPreviews({});setError(error instanceof PreparationError||error instanceof Error&&/^(No pudimos|Añade|Revisa|Utiliza|Puedes añadir)/.test(error.message)?error.message:customerError());}}
    finally{if(controller.current===requestController){setPhase("idle");onBusy(false);}}
  }
  function applyHelp(updates:HelpUpdate[]){
    const patch:Values={};
    for(const update of updates){
      if([...retiredCustomerFields,"accuracy","terms","ghlPreparationAuthorization","legalName","billingLegalName","customDomainEnabled","whatsappCostAcceptance","adCampaignHistory"].includes(update.field))continue;
      if(Array.isArray(currentData[update.field])){try{const value=JSON.parse(update.value);patch[update.field]=Array.isArray(value)?value.map(String):[String(value)];}catch{patch[update.field]=update.value.split(/[,\n]+/).map(value=>value.trim()).filter(Boolean);}}
      else patch[update.field]=update.value;
    }
    onHelpPatch(patch);
  }
  function checkLink(index:number){
    const note=sourceEntryFeedback(links[index]);
    if(note.kind==="valid"&&note.url&&note.url!==links[index])changeLinks(links.map((link,i)=>i===index?note.url!:link));
    setLinkNotes(previous=>({...previous,[index]:note}));
  }
  return <>
    <section className={`inline-source simple-setup${working?" is-working":""}`} aria-label="Prepara tu empresa" aria-busy={working} hidden={manual||reviewing&&!working}>
      <div className={`brand setup-brand${working?" is-working":""}`} role="img" aria-label="Focus Business"><i aria-hidden="true">F</i><span>FOCUS<small>BUSINESS</small></span></div>
      {working?<>
        <h1>Estamos preparando tu empresa</h1><p role="status" aria-live="polite">{progressMessage}</p>
        <p className="preparation-wait">Puede tardar unos minutos. Mantén esta página abierta mientras preparamos tus datos.</p>
        <small className="preparation-elapsed" aria-live="off">{Math.floor(elapsed/60)}:{String(elapsed%60).padStart(2,'0')} transcurridos · Seguimos preparando tu configuración.</small>
      </>:entryMode==="choice"?<>
        <h1>Configura tu empresa</h1><p>Elige cómo quieres completar tus datos.</p>
        <div className="setup-mode-options"><button type="button" className="setup-mode automatic-answer-button" onClick={()=>setEntryMode("automatic")}><strong>Completar automáticamente →</strong><span>Con tu web o una red social. Prepararemos los datos para que los revises.</span></button><button type="button" className="setup-mode" onClick={chooseManual}><strong>Completar manualmente →</strong><span>Escribe tus datos. No necesitas web ni redes sociales.</span></button></div>
        {canResume&&<button type="button" className="primary simple-start" onClick={onReview}>Continuar con mis datos</button>}
        <button type="button" className="assistant-link" onClick={()=>setHelpOpen(value=>!value)}>¿Necesitas ayuda?</button>
      </>:<>
        <h1>Pega un enlace de tu empresa</h1><p>Puede ser tu web o tu red social. Nosotros preparamos el resto.</p>
        <div className="source-links">{links.map((link,index)=><div className="source-link-row" key={index}>
          <div className="source-field"><label className="input"><span>{index===0?"Web o red social":"Otro enlace"}</span><input ref={index===0?sourceInput:undefined} name={`assistantSource${index}`} inputMode="url" autoComplete="url" value={link} onChange={event=>changeLinks(links.map((value,i)=>i===index?event.target.value:value))} onBlur={()=>checkLink(index)} onKeyDown={event=>{if(event.key==="Enter"){event.preventDefault();void analyze();}}} placeholder={index===0?"tuempresa.com":"instagram.com/tuempresa"} aria-invalid={linkNotes[index]?.kind==="invalid"} aria-describedby={`source-note-${index}`}/></label>
          <small id={`source-note-${index}`} className={`source-note${linkNotes[index]?.kind==="invalid"?" invalid":""}`} role={linkNotes[index]?.kind==="invalid"?"alert":undefined}>{linkNotes[index]?.message||(index===0?"También vale sin https://.":"")}</small></div>
          {links.length>1&&<button type="button" className="assistant-link" aria-label={`Quitar enlace ${index+1}`} onClick={()=>changeLinks(links.filter((_,i)=>i!==index))}>Quitar</button>}
        </div>)}</div>
        {links.length<maxSourceLinks&&<button className="assistant-link add-source" type="button" onClick={()=>changeLinks([...links,""])}>+ Añadir otro enlace</button>}
        <button className="primary configure-all simple-start" type="button" onClick={()=>canResume?onReview():void analyze()}>{canResume?"Ver mis datos":"Empezar"}</button>
        {canResume&&<button className="assistant-link" type="button" onClick={()=>void analyze()}>Volver a preparar</button>}
        <div className="setup-alternatives"><button type="button" className="assistant-link" onClick={()=>setEntryMode("choice")}>← Elegir otra forma de completar</button><button type="button" className="assistant-link" onClick={()=>setHelpOpen(value=>!value)}>¿Necesitas ayuda?</button></div>
      </>}
      {working&&<ol className="preparation-list" aria-label="Preparación de tu empresa">{sectionNames.map((name,index)=><li className={done.includes(index)?"is-complete":activeSection===index?"is-active":""} key={name} aria-current={activeSection===index?"step":undefined}><span className="stage-check" aria-hidden="true">{done.includes(index)?"✓":activeSection===index?"":"·"}</span><span>{name}{previews[index]?.length>0&&<ul className="preparation-answers">{previews[index].map((answer,i)=><li key={i}><span>{answer.label}</span><strong>{answer.value}</strong>{answer.suggested&&<small>Propuesta editable</small>}</li>)}</ul>}</span><small>{done.includes(index)?"Listo":activeSection===index?"Preparando…":""}</small></li>)}</ol>}
      {error&&<><p className="notice error" role="alert">{error}</p><button type="button" className="secondary" onClick={chooseManual}>Continuar manualmente con mis datos</button></>}{!working&&reviewing&&message&&<p className="notice success" role="status">{message}</p>}
      {working&&<button className="assistant-link" type="button" onClick={chooseManual}>Prefiero completarlo yo</button>}
      {!working&&reviewing&&prepared&&<><button type="button" className="primary" onClick={onReview}>Revisar mis datos ↓</button><button type="button" className="assistant-link" onClick={chooseWeb}>Cambiar enlaces</button></>}
      {reviewing&&currentData.assistantPreparationNotice&&<p className="config-hint">{String(currentData.assistantPreparationNotice)}</p>}
    </section>
      {reviewing&&prepared&&reports.length>0&&<details className="source-reports"><summary>Enlaces utilizados</summary><ul>{reports.map(report=><li key={report.url}><a href={report.url} target="_blank" rel="noreferrer">{report.url}</a><span>{report.status==="used"||report.status==="covered"?"Información incorporada":report.status==="different_company"?"No incorporado: parece corresponder a otra empresa":"No pudimos leer este enlace. Usamos los demás."}</span></li>)}</ul></details>}
    {(manual||reviewing)&&!working&&<div className="inline-help-entry"><button type="button" className="assistant-link" onClick={()=>setHelpOpen(value=>!value)}>Tengo una duda</button><span>Tu avance se guarda en este navegador.</span></div>}
    <ContextHelp inline open={helpOpen} scope="onboarding" onClose={()=>setHelpOpen(false)} getContext={()=>({page:"onboarding",journey:"Inicio automático con enlaces o manual sin web. Un paso visible cada vez; Continuar abre el siguiente y Anterior permite volver. Solo se ofrecen Google Meet, WhatsApp, Meta Ads y Google Ads. Al final se puede reservar una llamada opcional de 15 minutos con Moisses Bossio. Se puede enviar sin agendar. Los permisos se revisan en la llamada. Nunca confirmes una reserva, costes ni permisos por el cliente.",contextId:String(currentData.website||"draft"),company:currentData.companyName,values:currentData})} onApply={applyHelp}/>
  </>;
}
