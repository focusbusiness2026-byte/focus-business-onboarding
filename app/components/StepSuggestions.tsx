"use client";
import {useState} from "react";
import {hasQuestionAnswer,matchesCondition} from "../../lib/onboarding-questionnaire.mjs";
import {customerQuestionnaire} from "../../lib/onboarding-customer.mjs";
import {inlineSuggestionContext} from "../../lib/inline-onboarding.mjs";
type Values=Record<string,string|string[]|boolean>;
export type SuggestedField={field:string;options:{label:string;value:string;mode:string}[]};
export default function StepSuggestions({section,values,onOptions}:{section:number;values:Values;onOptions:(options:SuggestedField[],signature:string)=>void}){
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const prepared=Boolean(values.assistantPreparedSections);
  const missing=customerQuestionnaire().filter(q=>q.section===section&&!["ownerName","contactName","driveAssetsUrl"].includes(q.field)&&matchesCondition(q.when,values)&&!hasQuestionAnswer(q,values));
  if(!missing.length||prepared&&values.assistantPendingOptionsContext===JSON.stringify(inlineSuggestionContext(values)))return null;
  async function prepare(){
    setBusy(true);setError("");const context=inlineSuggestionContext(values),signature=JSON.stringify(context);
    try{const response=await fetch("/api/onboarding/assistant",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"pending_options",context,fields:missing.map(q=>q.field)}),signal:AbortSignal.timeout(130000)});const result=await response.json() as {ok?:boolean;options:SuggestedField[]};if(!response.ok||!result.ok||!Array.isArray(result.options))throw Error("unavailable");onOptions(result.options,signature);}catch{setError("No pudimos preparar las opciones. Puedes completar los campos o volver a intentarlo.");}finally{setBusy(false);}
  }
  return <div className="step-suggestions"><p>{prepared?"¿Quieres nuevas sugerencias para este paso?":"¿Quieres que preparemos las respuestas de este paso por ti?"}</p><button type="button" className="primary automatic-answer-button" onClick={()=>void prepare()} disabled={busy||!values.companyName}>{busy?"Preparando respuestas…":prepared?"Actualizar sugerencias":"Completar automáticamente"}</button><small>Podrás revisar las sugerencias y cambiar cualquier respuesta.</small>{error&&<p role="alert">{error}</p>}</div>;
}
