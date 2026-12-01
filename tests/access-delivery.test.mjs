import test from 'node:test';
import assert from 'node:assert/strict';
import {initialAccessDelivery,MagicLinkDeliveryUnconfirmedError} from '../lib/initial-access-delivery.mjs';
test('a possibly delivered link remains valid, while an explicitly rejected email revokes it',async()=>{
 for(const mode of ['confirmed','ambiguous','rejected','cooldown','creation-failed']){
  let sends=0,revokes=0;
  const sent=await initialAccessDelivery({create:async()=>{if(mode==='creation-failed')throw Error();return {email:'qa@example.test',magicToken:mode==='cooldown'?'':'test-only-value'};},send:async()=>{sends++;if(mode==='ambiguous')throw new MagicLinkDeliveryUnconfirmedError();if(mode==='rejected')throw Error();},revoke:async()=>{revokes++;}});
  assert.equal(sent,mode==='confirmed');assert.equal(sends,['cooldown','creation-failed'].includes(mode)?0:1);assert.equal(revokes,mode==='rejected'?1:0);
 }
});
