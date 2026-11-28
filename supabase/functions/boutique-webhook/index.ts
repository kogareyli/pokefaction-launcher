// Boutique PokéFaction : Stripe nous prévient qu'un paiement est fait. On vérifie la signature avec le secret du webhook
// entré par Eddy dans /admin → Paiements (Vault ; secours : secret STRIPE_WEBHOOK_SECRET), puis la commande passe « payée »
// (montant vérifié) : le serveur Minecraft la livre tout seul (SiteCompte, toutes les 2 min, ou à la connexion du joueur).
// À déployer avec verify_jwt = false (Stripe n'envoie pas de jeton Supabase). URL à mettre dans Stripe :
//   https://fsqmzwsjuzryjdxfamlg.supabase.co/functions/v1/boutique-webhook
// Événements : checkout.session.completed, checkout.session.async_payment_succeeded,
//              checkout.session.async_payment_failed, checkout.session.expired
import { createClient } from "jsr:@supabase/supabase-js@2";
import { signatureValide } from "./signature.ts";

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Méthode non autorisée", { status: 405 });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: cfg } = await admin.rpc("pf_paiement_secrets");
  const secret = cfg?.webhook || Deno.env.get("STRIPE_WEBHOOK_SECRET");
  if (!secret) return new Response("Boutique pas encore configurée", { status: 503 });
  const corps = await req.text();
  if (!(await signatureValide(corps, req.headers.get("stripe-signature") ?? "", secret))) return new Response("Signature invalide", { status: 400 });
  await admin.rpc("pf_paiement_noter_webhook");

  const ev = JSON.parse(corps);
  const s = ev.data?.object ?? {};
  const mode = ev.livemode ? "live" : "test";
  let erreur = null;
  if ((ev.type === "checkout.session.completed" && s.payment_status === "paid") || ev.type === "checkout.session.async_payment_succeeded") {
    ({ error: erreur } = await admin.rpc("pf_commande_payee", { p_stripe: s.id, p_montant: s.amount_total, p_mode: mode }));
  } else if (ev.type === "checkout.session.expired" || ev.type === "checkout.session.async_payment_failed") {
    ({ error: erreur } = await admin.rpc("pf_commande_annulee", { p_stripe: s.id, p_raison: ev.type === "checkout.session.expired" ? "Paiement non terminé (session expirée)." : "Paiement refusé par la banque." }));
  }
  if (erreur) return new Response("Erreur : " + erreur.message, { status: 500 }); // Stripe réessaiera
  return new Response("ok");
});
