export class MagicLinkDeliveryUnconfirmedError extends Error {}
// A saved onboarding stays saved regardless of the independent email result.
export async function initialAccessDelivery({create,send,revoke}){
  let token='';
  try{const access=await create();token=access.magicToken||'';if(!token)return false;await send(access.email,token);return true;}
  catch(error){if(token&&!(error instanceof MagicLinkDeliveryUnconfirmedError))await revoke(token).catch(()=>undefined);return false;}
}
