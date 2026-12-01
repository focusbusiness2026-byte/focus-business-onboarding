import {notFound} from 'next/navigation';
import SubmissionReceipt from '../components/SubmissionReceipt';
export default function ConfirmationPreview(){
  if(process.env.NODE_ENV!=='development')notFound();
  return <main className="single-onboarding receipt-preview"><p className="receipt-preview-note"><span>Vista previa</span> No se ha enviado ningún formulario.</p><SubmissionReceipt/></main>;
}
