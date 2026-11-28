// Vérification de l'en-tête Stripe-Signature (« t=…,v1=… », HMAC-SHA256 de « t.corps »), sans bibliothèque.
// Testée sous Node : supabase/tests/essai-signature.mjs.
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

function egal(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function signatureValide(corps: string, entete: string, secret: string, maintenantS = Date.now() / 1000): Promise<boolean> {
  const morceaux = entete.split(",").map((p) => p.trim());
  const t = morceaux.find((p) => p.startsWith("t="))?.slice(2);
  const v1 = morceaux.filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  if (!t || !/^\d+$/.test(t) || v1.length === 0 || Math.abs(maintenantS - Number(t)) > 300) return false;
  const cle = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const attendu = hex(await crypto.subtle.sign("HMAC", cle, new TextEncoder().encode(`${t}.${corps}`)));
  return v1.some((s) => egal(s, attendu));
}
