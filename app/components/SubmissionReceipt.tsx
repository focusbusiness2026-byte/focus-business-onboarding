"use client";
import Image from 'next/image';
export type Receipt={version:number;id:string;company:string;email:string;savedAt:string;bookingStart:string;linkSent:boolean;accessReady:boolean};
export default function SubmissionReceipt(){
  return <section className="submission-receipt card" aria-labelledby="receipt-title" role="status">
    <div className="receipt-brand"><Image src="/focus-business-logo.png" alt="Focus Business" width={56} height={56} unoptimized/><span aria-hidden="true">FOCUS<small>BUSINESS</small></span></div>
    <div className="receipt-divider" aria-hidden="true"/>
    <div className="receipt-state"><span className="receipt-check" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 32 32" fill="none"><path d="m8 16 5.5 5.5L24 11" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></svg></span><p className="receipt-status">Formulario recibido</p></div>
    <h1 id="receipt-title">¡Gracias por confiar<br className="receipt-title-break"/> en Focus Business!</h1>
    <p className="receipt-intro">Hemos recibido los datos de tu empresa correctamente.</p>
    <p className="receipt-close">Puedes cerrar esta página.</p>
  </section>;
}
