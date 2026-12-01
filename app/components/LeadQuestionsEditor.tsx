"use client";
import {useState} from 'react';
import {isOtherAnswer,otherAnswer,leadQuestionIssues,maxLeadQuestions} from '../../lib/lead-question-rules.mjs';
export type LeadQuestion={question:string;type:string;options:string[];required?:boolean};
type Props={questions:LeadQuestion[];onChange:(questions:LeadQuestion[])=>void;context:Record<string,unknown>;language:string;onLanguage:(language:string)=>void;approved:boolean;onApprove:(approved:boolean)=>void;hideGeneration?:boolean;fixedCount?:boolean;onTranslate?:()=>void;disabled?:boolean};
export default function LeadQuestionsEditor({questions,onChange,language,onLanguage,approved,onApprove,onTranslate,disabled=false}:Props){
 const [editing,setEditing]=useState<number|null>(null);
 const update=(next:LeadQuestion[])=>{onChange(next.map(q=>({...q,required:true})));onApprove(false);};
 const change=(index:number,patch:Partial<LeadQuestion>)=>update(questions.map((q,i)=>i===index?{...q,...patch}:q));
 const issues=leadQuestionIssues(questions);
 return <section className={`config-section${approved?' approved':''}`} aria-label="Preguntas del formulario de captación">
  <div className="config-section-head"><div><h3>Así será tu formulario</h3><small>{questions.length} preguntas adicionales · todas obligatorias</small></div><button className="primary" type="button" disabled={disabled||issues.length>0} onClick={()=>{onApprove(true);setEditing(null);}}>{approved?'Aprobado':'Aprobar preguntas'}</button></div>
  <p className="config-hint">Puedes editar o quitar cualquier pregunta. En las listas, el contacto elige una respuesta. Si necesitas que explique algo con sus palabras, elige «Respuesta corta».</p>
  <label className="config-control"><span>Idioma del formulario</span><select disabled={disabled} value={language} onChange={e=>{onLanguage(e.target.value);onApprove(false);}}>{['Español','Inglés','Catalán','Portugués','Francés','Alemán','Italiano'].map(item=><option key={item}>{item}</option>)}</select></label>
  {onTranslate&&<button type="button" className="secondary" disabled={disabled||!questions.length} onClick={onTranslate}>Traducir las preguntas actuales</button>}
  {questions.map((question,index)=><div className="config-lead-question" key={index}>
   <div className="lead-question-heading"><strong>{index+1}. {question.question||'Escribe tu pregunta'}</strong><span>Obligatoria</span></div>
   <div className="config-review-buttons"><button type="button" className="secondary" disabled={disabled} aria-expanded={editing===index} onClick={()=>setEditing(editing===index?null:index)}>{editing===index?'Cerrar edición':`Editar pregunta ${index+1}`}</button><button type="button" className="assistant-link" disabled={disabled} onClick={()=>{update(questions.filter((_,i)=>i!==index));setEditing(null);}}>Quitar pregunta {index+1}</button></div>
   {editing===index?<>
    <label className="config-control"><span>Texto de la pregunta {index+1}</span><input maxLength={200} value={question.question} onChange={e=>change(index,{question:e.target.value})}/></label>
    <label className="config-control"><span>Tipo de respuesta de la pregunta {index+1}</span><select value={question.type==='Selección múltiple'?'Selección única':question.type} onChange={e=>change(index,{type:e.target.value,options:e.target.value==='Respuesta corta'?[]:['Opción 1','Opción 2',otherAnswer(language)]})}><option value="Selección única">Lista de opciones</option><option>Respuesta corta</option></select></label>
    {question.type!=='Respuesta corta'&&<fieldset className="lead-answer-options"><legend>Respuestas de la pregunta {index+1}</legend>{question.options.filter(o=>!isOtherAnswer(o)).map((option,optionIndex)=><div className="lead-answer-row" key={optionIndex}><label className="config-control"><span>Respuesta {optionIndex+1}</span><input maxLength={120} value={option} onChange={e=>{const options=question.options.filter(o=>!isOtherAnswer(o));options[optionIndex]=e.target.value;change(index,{options:[...options,otherAnswer(language)]});}}/></label><button type="button" className="assistant-link" aria-label={`Quitar respuesta ${optionIndex+1} de pregunta ${index+1}`} onClick={()=>change(index,{options:[...question.options.filter(o=>!isOtherAnswer(o)).filter((_,i)=>i!==optionIndex),otherAnswer(language)]})}>Quitar</button></div>)}<p className="config-hint">Última respuesta: <strong>{otherAnswer(language)}</strong></p><button className="secondary" type="button" disabled={question.options.length>=8} onClick={()=>change(index,{options:[...question.options.filter(o=>!isOtherAnswer(o)),`Opción ${question.options.length}`,otherAnswer(language)]})}>Añadir respuesta</button></fieldset>}
   </>:<label className="config-control lead-question-preview"><span>Vista previa de la pregunta {index+1}</span>{question.type==='Respuesta corta'?<input placeholder="El contacto escribirá su respuesta" aria-label={`Respuesta de ejemplo ${index+1}`}/>:<select key={JSON.stringify(question.options)} defaultValue="" aria-label={`Vista previa de la pregunta ${index+1}`}><option value="">Selecciona una respuesta</option>{question.options.map((option,i)=><option key={i}>{option}</option>)}</select>}</label>}
  </div>)}
  {issues.length>0&&<div className="notice error" role="status">{issues.map(issue=><p key={issue}>{issue}</p>)}</div>}
  <button type="button" className="secondary" disabled={disabled||questions.length>=maxLeadQuestions} onClick={()=>{update([...questions,{question:'Nueva pregunta',type:'Selección única',options:['Opción 1','Opción 2',otherAnswer(language)],required:true}]);setEditing(questions.length);}}>Añadir pregunta</button>
  <p className="config-hint">{questions.length} de {maxLeadQuestions} preguntas adicionales disponibles. Nombre, teléfono y correo se mantienen siempre.</p>
 </section>;
}
