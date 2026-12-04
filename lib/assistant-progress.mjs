// One JSON object per line. Progress is separate from the final, validated result.
const preparationMessages={
  timeout:'La preparación ha tardado más de lo previsto. Tu avance sigue guardado. Puedes volver a intentarlo o continuar manualmente.',
  incomplete:'La preparación quedó incompleta. Tu avance sigue guardado. Puedes volver a intentarlo o continuar manualmente.',
  unavailable:'No pudimos completar la preparación. Tu avance sigue guardado. Puedes volver a intentarlo o continuar manualmente.'
};
export class PreparationError extends Error{constructor(code){super(preparationMessages[code]||preparationMessages.unavailable);this.code=Object.hasOwn(preparationMessages,code)?code:'unavailable';}}
export function preparationErrorCode(error){return ['TimeoutError','AbortError'].includes(error?.name)?'timeout':Object.hasOwn(preparationMessages,error?.code)?error.code:'unavailable';}
export function progressResponse(work,{onError=()=>{}}={}){
  const encoder=new TextEncoder();let cancelled=false,settle;
  const completion=new Promise(resolve=>{settle=resolve;});
  const body=new ReadableStream({start(controller){
    const emit=event=>{if(!cancelled)controller.enqueue(encoder.encode(JSON.stringify(event)+'\n'));};
    Promise.resolve().then(()=>work(emit)).then(result=>emit({type:'result',result})).catch(error=>{const code=preparationErrorCode(error);onError(code);emit({type:'error',code,message:preparationMessages[code]});}).finally(()=>{if(!cancelled)controller.close();settle();});
  },cancel(){cancelled=true;}});
  return Object.assign(new Response(body,{headers:{'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}}),{completion});
}
/** @param {Response} response @param {(event:any)=>void} [onEvent] */
export async function readAssistantResponse(response,onEvent=()=>{}){
  if(!response.headers.get('content-type')?.includes('application/x-ndjson'))return response.json();
  const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='',result,size=0;
  function line(text){if(!text.trim())return;const event=JSON.parse(text);if(event.type==='error')throw new PreparationError(event.code);if(event.type==='result')result=event.result;else onEvent(event);}
  try{while(true){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>2_000_000)throw Error('Respuesta demasiado grande');buffer+=decoder.decode(part.value,{stream:true});let end;while((end=buffer.indexOf('\n'))>=0){line(buffer.slice(0,end));buffer=buffer.slice(end+1);}}buffer+=decoder.decode();if(buffer.trim())line(buffer);if(!result?.ok)throw Error('Respuesta incompleta');return result;}finally{await reader.cancel().catch(()=>{});}
}

// Completed object values only: braces and property names inside strings cannot
// become progress events. Never render unfinished model JSON in the interface.
export function completedJsonObjects(onObject){
  let text='',position=0,quoted=false,escaped=false,stringStart=0;const stack=[];
  return delta=>{
    text+=delta;if(text.length>500000)throw Error('Respuesta demasiado grande');
    for(;position<text.length;position++){
      const char=text[position],top=stack.at(-1);
      if(quoted){if(escaped){escaped=false;continue;}if(char==='\\'){escaped=true;continue;}if(char==='"'){quoted=false;if(top?.kind==='object'&&top.expectKey){top.key=JSON.parse(text.slice(stringStart,position+1));top.expectKey=false;}}continue;}
      if(char==='"'){quoted=true;stringStart=position;continue;}
      if(char==='{'||char==='['){const path=top?[...top.path,top.kind==='array'?top.index:top.key]:[];stack.push({kind:char==='{'?'object':'array',start:position,path,key:null,index:0,expectKey:char==='{'});}
      else if(char==='}'||char===']'){const closed=stack.pop();if(!closed)throw Error('Respuesta incompleta');if(closed.kind==='object')onObject(closed.path,JSON.parse(text.slice(closed.start,position+1)));}
      else if(char===','&&top){if(top.kind==='object'){top.expectKey=true;top.key=null;}else top.index++;}
    }
  };
}
export async function readProviderStream(response,onDelta){
  const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='',output='',result=null,size=0;
  function line(text){if(!text.startsWith('data:'))return;const data=text.slice(5).trim();if(!data||data==='[DONE]')return;const event=JSON.parse(data);if(event.type==='response.output_text.delta'){output+=event.delta;onDelta(event.delta);}else if(event.type==='response.completed')result=event.response;else if(['error','response.failed','response.incomplete'].includes(event.type))throw new PreparationError('incomplete');}
  try{while(true){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>4_000_000)throw Error('Respuesta demasiado grande');buffer+=decoder.decode(part.value,{stream:true});let end;while((end=buffer.indexOf('\n'))>=0){line(buffer.slice(0,end).replace(/\r$/,''));buffer=buffer.slice(end+1);}}buffer+=decoder.decode();if(buffer.trim())line(buffer);if(!result)throw Error('Respuesta incompleta');return {result,output};}finally{await reader.cancel().catch(()=>{});}
}
