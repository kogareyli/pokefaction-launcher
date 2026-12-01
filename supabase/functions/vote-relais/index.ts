// 1/12 : votes ServeursMinecraft.Org (fiche 7850), qui ne vérifie que par adresse IP, alors que derrière playit le serveur
// Minecraft ne voit pas l'IP des joueurs.
//  GET  ?p=<pseudo>  : lien personnel donné par /vote en jeu. On note l'IP du joueur (table votes_relais) ; la ligne est
//                      « armée » si cette IP pouvait encore voter (pas de vote récent), puis on renvoie sur la page de vote.
//  POST {cle, pseudo}: le serveur Minecraft (clé admin) demande si l'IP notée a voté depuis : oui → { vote: true }, une seule
//                      fois (la ligne est désarmée). L'API du site répond « true » si l'IP peut voter, sinon les secondes restantes.
// À déployer avec verify_jwt = false. Les trois sites (ce site, Supabase, ServeursMinecraft.Org) ne parlent qu'IPv4 : même IP vue.
import { createClient } from "jsr:@supabase/supabase-js@2";

const ID = "7850";
const PAGE = "https://www.serveursminecraft.org/serveur/7850/";
const json = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { "Content-Type": "application/json" } });
async function peutVoter(ip: string): Promise<string> {
  const r = await fetch(`https://www.serveursminecraft.org/sm_api/peutVoter.php?id=${ID}&ip=${encodeURIComponent(ip)}`, {
    signal: AbortSignal.timeout(6000), headers: { "User-Agent": "PokeFaction-vote" } });
  return (await r.text()).trim();
}

Deno.serve(async (req) => {
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  if (req.method === "GET") {
    const pseudo = (new URL(req.url).searchParams.get("p") ?? "").trim();
    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || (req.headers.get("cf-connecting-ip") ?? "");
    if (/^[A-Za-z0-9_]{3,16}$/.test(pseudo) && /^[0-9.]{7,15}$|^[0-9a-fA-F:]{2,39}$/.test(ip)) {
      let arme = false;
      try { arme = (await peutVoter(ip)) === "true"; } catch { arme = false; } // site injoignable : pas armé (pas de double clé)
      await admin.from("votes_relais").upsert({ pseudo: pseudo.toLowerCase(), ip, arme, clique_le: new Date().toISOString() });
    }
    return new Response(null, { status: 302, headers: { Location: PAGE, "Cache-Control": "no-store" } });
  }
  if (req.method === "POST") {
    let corps: { cle?: string; pseudo?: string } = {};
    try { corps = await req.json(); } catch { /* corps vide */ }
    const { error } = await admin.rpc("pf_verifier_admin", { p_cle: corps.cle ?? "" });
    if (error) return json({ erreur: "Clé admin invalide." }, 403);
    const p = String(corps.pseudo ?? "").toLowerCase();
    const { data: l } = await admin.from("votes_relais").select("ip, arme, clique_le").eq("pseudo", p).maybeSingle();
    if (!l || !l.arme || Date.now() - Date.parse(l.clique_le) > 3 * 3600e3) return json({ vote: false });
    let rep = "true";
    try { rep = await peutVoter(l.ip); } catch { /* réessai au prochain passage */ }
    if (!/^\d+$/.test(rep)) return json({ vote: false, attente: true }); // « true » : pas encore voté
    await admin.from("votes_relais").update({ arme: false, recompense_le: new Date().toISOString() }).eq("pseudo", p);
    return json({ vote: true });
  }
  return json({ erreur: "Méthode non autorisée." }, 405);
});
