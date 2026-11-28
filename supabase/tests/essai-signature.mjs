// node supabase/tests/essai-signature.mjs : la vérification de signature du webhook Stripe (même calcul que Stripe).
import { createHmac } from 'node:crypto';
import assert from 'node:assert/strict';
import { signatureValide } from '../functions/boutique-webhook/signature.ts';
const secret = 'whsec_essai', corps = '{"type":"checkout.session.completed"}', t = Math.floor(Date.now() / 1000);
const sig = (s, tt = t, c = corps) => createHmac('sha256', s).update(`${tt}.${c}`).digest('hex');
assert.equal(await signatureValide(corps, `t=${t},v1=${sig(secret)}`, secret), true);
assert.equal(await signatureValide(corps, `t=${t},v1=${sig('autre')},v1=${sig(secret)}`, secret), true);
assert.equal(await signatureValide(corps, `t=${t},v1=${sig('autre')}`, secret), false);
assert.equal(await signatureValide(corps + ' ', `t=${t},v1=${sig(secret)}`, secret), false);
assert.equal(await signatureValide(corps, `t=${t - 600},v1=${sig(secret, t - 600)}`, secret), false);
assert.equal(await signatureValide(corps, '', secret), false);
console.log('signature du webhook : 6/6 OK');
