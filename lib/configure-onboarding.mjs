import {completeQuestionnaire,hasQuestionAnswer,matchesCondition} from "./onboarding-questionnaire.mjs";
import {prepareInlineConfiguration,inlineSuggestionContext,automaticConfigurationPatch} from "./inline-onboarding.mjs";
import {customerQuestionnaire,customerConnections} from "./onboarding-customer.mjs";
const active=signal=>{if(signal?.aborted)throw new DOMException("Cancelled","AbortError");};
/**
 * @param {string[]} links
 * @param {Record<string,any>} current
 * @param {{request:(payload:any,onEvent?:(event:any)=>void)=>Promise<any>,onPhase?:(phase:"sources"|"steps")=>void,onProgress?:(completed:number[])=>void,onEvent?:(event:any)=>void,signal?:AbortSignal}} options
 */
export async function configureOnboarding(links,current,{request,onPhase=phase=>{void phase;},onProgress=completed=>{void completed;},onEvent=()=>{},signal}){
  active(signal);onProgress([]);onPhase("sources");
  const event=update=>{active(signal);onEvent(update);};
  const analysis=await request({links},event);active(signal);
  if(!analysis?.ok||analysis.stepPlans?.length!==6||new Set(analysis.stepPlans.flatMap(plan=>(plan.decisions||[]).map(item=>item.field))).size!==completeQuestionnaire().length)throw Error("No pudimos preparar tu configuración. Conservamos tu avance.");
  let patch=prepareInlineConfiguration(analysis,current),options=[],notice="";
  const preview=section=>{
    const fields=section===0?[{field:'companyName',question:'Empresa'},{field:'activity',question:'Actividad'},{field:'location',question:'Ubicación'}]:customerQuestionnaire(analysis.questions).filter(q=>q.section===section&&matchesCondition(q.when,patch));
    const answers=fields.filter(q=>hasQuestionAnswer(q,patch)&&typeof patch[q.field]!=='boolean').slice(0,3).map(q=>({label:q.question,value:(Array.isArray(patch[q.field])?patch[q.field]:[patch[q.field]]).join(', ').slice(0,300),suggested:section!==0||q.field==='activity'}));
    event({type:'section',section,answers});
  };
  preview(0);
  onPhase("steps");
  for(let section=0;section<5;section++){
    active(signal);
    const fields=customerQuestionnaire(analysis.questions).filter(q=>q.field!=='additionalLeadQuestions'&&q.section===section&&matchesCondition(q.when,patch)&&!hasQuestionAnswer(q,patch)).map(q=>q.field);
    if(fields.length){
      onEvent({type:'source',message:`Completando las opciones de ${['Empresa','Oferta','Captación','Equipo','Herramientas'][section]}…`});
      try{
        const result=await request({action:"pending_options",context:inlineSuggestionContext(patch),fields});active(signal);
        if(!result?.ok||!Array.isArray(result.options))throw Error("unavailable");
        options=[...options.filter(previous=>!result.options.some(item=>item.field===previous.field)),...result.options];
        patch=automaticConfigurationPatch(patch,options);
      }catch{active(signal);notice="La configuración está preparada. Algunas sugerencias quedan por revisar manualmente.";}
    }
    preview(section);onProgress(Array.from({length:section+1},(_,index)=>index));
  }
  active(signal);onProgress([0,1,2,3,4,5]);
  const customer=customerConnections(patch,{submission:false});
  return {...customer,assistantPendingOptions:JSON.stringify(options),assistantPendingOptionsContext:JSON.stringify(inlineSuggestionContext(customer)),assistantPreparedLinks:JSON.stringify(links),assistantPreparedSections:JSON.stringify([0,1,2,3,4,5]),assistantPreparationNotice:notice,accuracy:false,terms:false,ghlPreparationAuthorization:false};
}
