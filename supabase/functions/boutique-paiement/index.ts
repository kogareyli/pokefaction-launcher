// Boutique PokéFaction : crée la page de paiement Stripe Checkout d'une commande (créée avant par pf_commande_creer).
// Le joueur envoie { session, commande } ; on vérifie que c'est SA commande (pf_commande_pour_paiement) et qu'il peut payer
// maintenant (pf_paiement_etat : mode test = admins seulement ; mode réel = boutique ouverte par Eddy).
// Clé secrète : celle entrée dans /admin → Paiements (Vault) ; secours : secret STRIPE_SECRET_KEY. Sans clé :
// « Paiement bientôt disponible ». À déployer avec verify_jwt = false (le site n'envoie pas de jeton Supabase).
import { createClient } from "jsr:@supabase/supabase-js@2";

const entetes = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Content-Type": "application/json",
};
const reponse = (corps: unknown, statut = 200) => new Response(JSON.stringify(corps), { status: statut, headers: entetes });
const SITE = Deno.env.get("SITE_URL") ?? "https://www.pokefaction.com"; // 1/12 : adresse principale du site

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: entetes });
  if (req.method !== "POST") return reponse({ erreur: "Méthode non autorisée." }, 405);
  let session = "", commande = "";
  try {
    ({ session, commande } = await req.json());
  } catch {
    return reponse({ erreur: "Requête invalide." }, 400);
  }
  if (typeof session !== "string" || !/^[0-9a-f-]{36}$/.test(commande ?? "")) return reponse({ erreur: "Requête invalide." }, 400);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: etat } = await admin.rpc("pf_paiement_etat", { p_session: session });
  const { data: cfg } = await admin.rpc("pf_paiement_secrets");
  const cle: string | undefined = cfg?.secrete || Deno.env.get("STRIPE_SECRET_KEY");
  if (!cle || !etat?.pour_moi) return reponse({ erreur: "Paiement bientôt disponible : la boutique ouvre très vite !" }, 503);

  const { data: cmd, error } = await admin.rpc("pf_commande_pour_paiement", { p_session: session, p_id: commande });
  if (error) return reponse({ erreur: error.message }, 400);

  const f = new URLSearchParams();
  f.set("mode", "payment");
  f.set("success_url", `${SITE}/boutique/merci?commande=${cmd.id}`);
  f.set("cancel_url", `${SITE}/boutique/annule?commande=${cmd.id}`);
  f.set("client_reference_id", cmd.id);
  f.set("metadata[commande]", cmd.id);
  f.set("metadata[pseudo]", cmd.pseudo);
  f.set("payment_intent_data[metadata][commande]", cmd.id);
  f.set("locale", "fr");
  f.set("expires_at", String(Math.floor(Date.now() / 1000) + 35 * 60)); // Stripe : 30 min minimum
  // 1/12 : plus de custom_text : Stripe le refuse avec Managed Payments (activé par défaut sur le compte d'Eddy).
  // Le pseudo reste dans le nom de chaque article.
  (cmd.lignes as { nom: string; prix: number }[]).forEach((l, i) => {
    f.set(`line_items[${i}][quantity]`, "1");
    f.set(`line_items[${i}][price_data][currency]`, "eur");
    f.set(`line_items[${i}][price_data][unit_amount]`, String(l.prix));
    f.set(`line_items[${i}][price_data][product_data][name]`, `${l.nom} (PokéFaction, pour ${cmd.pseudo})`);
    // 1/12 : Managed Payments exige un code de taxe par article (contenu numérique : services fournis par voie électronique),
    // et nos prix sont TTC : la taxe est comprise dedans (sinon Stripe l'ajouterait et le montant payé ne correspondrait plus)
    f.set(`line_items[${i}][price_data][product_data][tax_code]`, "txcd_10000000");
    f.set(`line_items[${i}][price_data][tax_behavior]`, "inclusive");
  });
  const r = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: { Authorization: `Bearer ${cle}`, "Content-Type": "application/x-www-form-urlencoded", "Idempotency-Key": `pf3-${cmd.id}` },
    body: f,
  });
  const s = await r.json();
  if (!r.ok || !s.url) return reponse({ erreur: "Stripe a refusé la commande : " + (s.error?.message ?? r.status) }, 502);
  await admin.rpc("pf_commande_stripe", { p_id: cmd.id, p_stripe: s.id, p_mode: s.livemode ? "live" : "test" });
  return reponse({ url: s.url });
});
