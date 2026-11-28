// Panel admin du site : « Tester la connexion » Stripe. Le navigateur envoie { session } (session du PANEL, 12 h) ;
// on vérifie le rôle admin (pf_admin_moi), on lit la clé secrète dans le Vault (jamais renvoyée), puis on demande à Stripe :
//   GET /v1/checkout/sessions?limit=1   → la clé marche et peut créer des paiements (permission Checkout Sessions)
//   GET /v1/webhook_endpoints           → un webhook pointe-t-il vers boutique-webhook ? (facultatif pour une clé restreinte)
// À déployer avec verify_jwt = false.
import { createClient } from "jsr:@supabase/supabase-js@2";

const entetes = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Content-Type": "application/json" };
const reponse = (corps: unknown, statut = 200) => new Response(JSON.stringify(corps), { status: statut, headers: entetes });
const URL_WEBHOOK = `${Deno.env.get("SUPABASE_URL")}/functions/v1/boutique-webhook`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: entetes });
  if (req.method !== "POST") return reponse({ erreur: "Méthode non autorisée." }, 405);
  let session = "";
  try { ({ session } = await req.json()); } catch { return reponse({ erreur: "Requête invalide." }, 400); }
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { error: refus } = await admin.rpc("pf_admin_moi", { p_session: session });
  if (refus) return reponse({ erreur: refus.message }, 403);

  const { data: cfg } = await admin.rpc("pf_paiement_secrets");
  const resultat: { ok: boolean; mode: string | null; lignes: { ok: boolean | null; texte: string }[] } = { ok: false, mode: cfg?.mode ?? null, lignes: [] };
  if (!cfg?.secrete) {
    resultat.lignes.push({ ok: false, texte: "Aucune clé secrète enregistrée." });
    return reponse(resultat);
  }
  const stripe = (chemin: string) => fetch(`https://api.stripe.com/v1/${chemin}`, { headers: { Authorization: `Bearer ${cfg.secrete}` } });

  const r1 = await stripe("checkout/sessions?limit=1");
  const j1 = await r1.json().catch(() => ({}));
  if (r1.ok) resultat.lignes.push({ ok: true, texte: `Clé acceptée par Stripe (mode ${cfg.mode === "live" ? "réel" : "test"}), création de paiements autorisée.` });
  else resultat.lignes.push({ ok: false, texte: `Stripe refuse la clé : ${j1.error?.message ?? r1.status}. Pour une clé restreinte : permission « Checkout Sessions : écriture ».` });

  resultat.lignes.push(cfg.publiable ? { ok: true, texte: "Clé publiable enregistrée." } : { ok: null, texte: "Clé publiable absente (pas obligatoire pour Stripe Checkout)." });
  resultat.lignes.push(cfg.webhook ? { ok: true, texte: "Secret du webhook enregistré." } : { ok: false, texte: "Secret du webhook manquant : sans lui, les commandes payées ne sont jamais livrées." });

  const r2 = await stripe("webhook_endpoints?limit=100");
  if (r2.ok) {
    const j2 = await r2.json();
    const w = (j2.data ?? []).find((x: { url: string }) => x.url === URL_WEBHOOK);
    resultat.lignes.push(w
      ? { ok: w.status === "enabled", texte: `Webhook trouvé chez Stripe (${w.status === "enabled" ? "actif" : "désactivé"}).` }
      : { ok: false, texte: `Aucun webhook Stripe vers ${URL_WEBHOOK} dans ce mode.` });
  } else {
    resultat.lignes.push({ ok: null, texte: "Webhook non vérifiable avec cette clé restreinte (normal). Vérifie-le dans Stripe → Développeurs → Webhooks." });
  }
  resultat.ok = r1.ok && Boolean(cfg.webhook);
  await admin.rpc("pf_paiement_noter_test", { p_resultat: resultat });
  return reponse(resultat);
});
