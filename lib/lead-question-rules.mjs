// Conservative shared limits: three native contact fields plus twelve custom questions.
export const maxLeadQuestions=12;
export const requiredLeadFields=['Nombre','Teléfono','Email'];
export const leadQuestionTypes=['Selección única','Respuesta corta'];
export const otherAnswer=language=>({Inglés:'Other',Catalán:'Altres',Portugués:'Outro',Francés:'Autre',Alemán:'Andere',Italiano:'Altro'}[language]||'Otro');
export const isOtherAnswer=value=>/^(?:otr[oa]s?|other|altre[so]?|autres?|andere|altro)(?:\s*\([^)]*\))?$/i.test(String(value||'').trim());
export function normalizeLeadQuestions(questions,language='Español'){
 return (Array.isArray(questions)?questions:[]).filter(q=>q&&typeof q.question==='string').map(q=>{
  const type=['Respuesta corta','Texto libre','Texto'].includes(q.type)?'Respuesta corta':'Selección única';
  const options=type==='Respuesta corta'?[]:[...new Set((Array.isArray(q.options)?q.options:[]).filter(o=>typeof o==='string'&&o.trim()&&!isOtherAnswer(o)).map(o=>o.trim())),otherAnswer(language)];
  return {question:q.question.trim(),type,options,required:true};
 });
}
const nativeContact=/(?:\b(?:nombre completo|full name|first name|last name|phone number)\b|c[oó]mo te llamas|nombre (?:de (?:tu|la) )?empresa|company name|(?:tu|su|your)\s+(?:e-?mail|correo|tel[eé]fono)|(?:direcci[oó]n de|n[uú]mero de)\s+(?:correo|tel[eé]fono)|^\s*(?:e-?mail|correo electr[oó]nico|tel[eé]fono)\s*[?¿:]?\s*$)/i;
const restricted=/(?:contraseñ|password|api.?key|clave de acceso|\btoken\b|\biban\b|cuenta bancaria|bank account|credit card|tarjeta de (?:cr[eé]dito|d[eé]bito)|\bdni\b|pasaporte|passport|social security|seguridad social|historial (?:m[eé]dico|penal)|diagn[oó]stico|medical history|health condition|orientaci[oó]n sexual|sexual orientation|religi[oó]n|religion|etnia|ethnicity|afiliaci[oó]n pol[ií]tica|political affiliation|ingresos personales|personal income|deuda personal|credit score)/i;
export function leadQuestionIssues(questions){
 const issues=[];
 if(!Array.isArray(questions))return ['Revisa las preguntas del formulario.'];
 if(questions.length>maxLeadQuestions)issues.push(`Puedes añadir hasta ${maxLeadQuestions} preguntas, además del nombre, teléfono y correo.`);
 questions.forEach((q,index)=>{
  const prefix=`Pregunta ${index+1}: `;
  if(!q.question?.trim())issues.push(prefix+'escribe qué quieres preguntar.');
  if(String(q.question||'').length>200)issues.push(prefix+'usa un texto de hasta 200 caracteres.');
  if(nativeContact.test(q.question||''))issues.push(prefix+'los datos de contacto usan los campos de Meta; no los repitas como pregunta.');
  if(restricted.test([q.question,...(q.options||[])].join(' ')))issues.push(prefix+'cambia la petición de datos personales sensibles o de acceso.');
  if(!leadQuestionTypes.includes(q.type))issues.push(prefix+'elige una lista de opciones o una respuesta corta.');
  if(q.type==='Selección única'&&(!Array.isArray(q.options)||q.options.length<2||q.options.length>8||q.options.some(o=>typeof o!=='string'||!o.trim()||o.length>120)||!isOtherAnswer(q.options.at(-1))))issues.push(prefix+'añade de 2 a 8 respuestas breves, con «Otro» al final.');
 });
 return issues;
}
export function checkedLeadQuestions(questions,language){
 const normalized=normalizeLeadQuestions(questions,language),issues=leadQuestionIssues(normalized);
 if(issues.length)throw Error(issues[0]);
 return normalized;
}
