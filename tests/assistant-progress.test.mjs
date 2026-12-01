import test from 'node:test';
import assert from 'node:assert/strict';
import {completedJsonObjects,progressResponse,readAssistantResponse,readProviderStream} from '../lib/assistant-progress.mjs';

test('partial JSON emits only complete objects at their real paths, including escaped braces and fake property names',()=>{
  const objects=[],parse=completedJsonObjects((path,value)=>objects.push({path,value}));
  const value={summary:'A "stepPlans": {"0": {fake}}',stepPlans:{0:{summary:'Color \\ "rojo" }',decisions:{activity:{values:['Estudio'],reason:'{ejemplo}'}}},1:{summary:'Oferta',decisions:{}}}};
  for(const char of JSON.stringify(value))parse(char);
  const plans=objects.filter(item=>item.path.length===2&&item.path[0]==='stepPlans');
  assert.deepEqual(plans.map(item=>item.path),[['stepPlans','0'],['stepPlans','1']]);assert.deepEqual(plans[0].value,value.stepPlans[0]);
});
test('progress reaches the reader before the completed result and does not fabricate results for a disconnected stream',async()=>{
  let finish;const gate=new Promise(resolve=>{finish=resolve;});let progressSeen;
  const seen=new Promise(resolve=>{progressSeen=resolve;});
  const response=progressResponse(async emit=>{emit({type:'section',section:0,answers:[{label:'Actividad',value:'Estudio'}]});await gate;return {ok:true,company:'Empresa'};});
  const reading=readAssistantResponse(response,event=>{assert.equal(event.section,0);progressSeen();});
  await seen;finish();assert.deepEqual(await reading,{ok:true,company:'Empresa'});
  await assert.rejects(readAssistantResponse(new Response('{"type":"section","section":0}\n',{headers:{'content-type':'application/x-ndjson'}})),/incompleta/);
});
test('stream failures never expose upstream secrets and cannot be mistaken for a saved result',async()=>{
  const response=progressResponse(()=>{throw Error('private upstream secret');});const text=await response.text();assert.ok(!text.includes('secret'));
  await assert.rejects(readAssistantResponse(new Response(text,{headers:{'content-type':'application/x-ndjson'}})),/No pudimos/);
});
test('provider SSE reconstructs split Unicode deltas and requires a completed response',async()=>{
  const data=[{type:'response.output_text.delta',delta:'{"company":"Vídeo"}'},{type:'response.completed',response:{usage:{output_tokens:12}}}].map(event=>'data: '+JSON.stringify(event)+'\r\n\r\n').join('');
  const bytes=new TextEncoder().encode(data);const response=new Response(new ReadableStream({start(controller){for(const byte of bytes)controller.enqueue(Uint8Array.of(byte));controller.close();}}));let output='';
  const result=await readProviderStream(response,delta=>{output+=delta;});assert.equal(output,'{"company":"Vídeo"}');assert.equal(result.result.usage.output_tokens,12);
  await assert.rejects(readProviderStream(new Response('data: {"type":"response.incomplete"}\n'),()=>{}),/incompleta/);
});
