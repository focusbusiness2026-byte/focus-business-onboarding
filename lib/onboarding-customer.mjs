// Keep the legacy API/Sheets catalogue compatible while retiring questions from the customer journey.
import {completeQuestionnaire} from './onboarding-questionnaire.mjs';
import {activeLeadFormPayload} from './lead-form-options.mjs';
import {requiredLeadFields} from './lead-question-rules.mjs';
export const connectionTools=['Google Meet','WhatsApp','Meta Ads','Google Ads'];
export const manualCustomerFields=['adCampaignHistory'];
export const technicalCaptureFields=[
 'campaignObjective','campaignConversion','campaignAudience','campaignDestination',
 'landingGoal','landingSections','landingCopyOwner','landingCopyBrief','landingVslChoice','landingVslUrl','landingVslNotes',
 'objectives','channels','responseTime','assignment','salesCycle','qualification',
];
export const retiredCustomerFields=[
  ...technicalCaptureFields,
  'pronoun','customDomainEnabled','subdomainSetup','domainOption1','domainOption1Status','domainOption2Status','domainOption3Status','existingDomainName',
  'toolsInUse','workflowAutomations','emailAutomations','adPlatforms','adAccess','adMeeting','desiredDomain','whatsappSetup',
  'metaBusinessAccess','metaPageAccess','metaAdsAccess','metaPaymentStatus',
  'whatsappBusinessAccount','whatsappNumberChoice','whatsappUsNumberArea','whatsappDisplayNumber',
  'callingSetup','callingNumberChoice','callingDisplayNumber','callRecording','callRecordingNotice',
  'domainOption2','domainOption3','existingDomainAccess','existingDomainMeeting',
  'subdomainPurpose','subdomainPreferred','subdomainAlternative','subdomainOwnership','subdomainDnsStatus','subdomainVerification',
];
export function customerQuestionnaire(adaptations=[]){
  return completeQuestionnaire(adaptations).filter(q=>![...retiredCustomerFields,'whatsappCostAcceptance','whatsappAutomations'].includes(q.field)).map(q=>q.field==='toolsToConnect'?{...q,options:connectionTools}:q);
}
export function customerConnections(values,{submission=true}={}){
  const next={...values,...(submission?activeLeadFormPayload(values):{})};
  next.leadFields=[...requiredLeadFields];next.leadFieldsOther='';
  if(Array.isArray(next.toolsToConnect))next.toolsToConnect=next.toolsToConnect.filter(item=>connectionTools.includes(item));
  // Removed answers are never sent invisibly from an older browser draft.
  for(const field of retiredCustomerFields)delete next[field];
  next.whatsappSetup=Array.isArray(next.toolsToConnect)&&next.toolsToConnect.includes('WhatsApp')?'Sí, conectar WhatsApp Business':'No';
  next.adPlatforms=Array.isArray(next.toolsToConnect)?next.toolsToConnect.filter(item=>['Meta Ads','Google Ads'].includes(item)):[];
  if(Array.isArray(next.whatsappAutomations)&&!next.whatsappAutomations.includes('Preparar automatizaciones en la llamada'))next.whatsappAutomations=[];
  next.whatsappCostAcceptance='';
  if(!Array.isArray(next.toolsToConnect)||!next.toolsToConnect.includes('WhatsApp')){
    next.whatsappAutomations=[];next.whatsappCostAcceptance='';
  }
  return next;
}
