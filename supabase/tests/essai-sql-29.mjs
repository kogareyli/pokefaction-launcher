// Essai local (PGlite) de la migration 20261129100000_admin_back_office.sql : rejoue toutes les migrations puis teste.
//   PGLITE_DIR=<dossier avec @electric-sql/pglite@0.5.16> node supabase/tests/essai-sql-29.mjs
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('PGLITE_DIR manquant (voir en tête du fichier)'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(join(dir, 'node_modules/@electric-sql/pglite/dist/index.js')));
const { pgcrypto } = await import(pathToFileURL(join(dir, 'node_modules/@electric-sql/pglite/dist/contrib/pgcrypto.js')));
const migrations = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create schema extensions; create extension pgcrypto with schema extensions;
  create schema vault;
  create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, secret text, description text);
  create view vault.decrypted_secrets as select id, name, secret as decrypted_secret, description from vault.secrets;
  create function vault.create_secret(new_secret text, new_name text default null, new_description text default '') returns uuid
    language sql as $$ insert into vault.secrets (secret, name, description) values (new_secret, new_name, new_description) returning id $$;
  create function vault.update_secret(secret_id uuid, new_secret text default null, new_name text default null, new_description text default null) returns void
    language sql as $$ update vault.secrets set secret = coalesce(new_secret, secret), name = coalesce(new_name, name) where id = secret_id $$;
`);
let ok = 0, ko = 0;
const v = (nom, cond, detail = '') => { if (cond) ok++; else { ko++; console.log('ÉCHEC', nom, detail); } };
const q = async (sql, p = []) => (await db.query(sql, p)).rows;
const un = async (sql, p = []) => Object.values((await q(sql, p))[0] ?? {})[0];
const erreur = async (sql, p = []) => { try { await db.query(sql, p); return null; } catch (e) { return e.message; } };

for (const f of readdirSync(migrations).filter((f) => f.endsWith('.sql')).sort()) {
  if (f >= '20261128' && !(await un(`select count(*)::int from public.comptes`))) {
    await q(`select public.pf_inscription('Starless_Kirito', 'motdepasse-eddy')`);
    await q(`select public.pf_inscription('Joueur_Test', 'motdepasse-joueur')`);
    await q(`insert into public.parametres values ('cle_admin_hash', public.pf_hash('cle-serveur')) on conflict do nothing`);
  }
  try { await db.exec(readFileSync(join(migrations, f), 'utf8')); console.log('migration OK :', f); }
  catch (e) { console.log('migration ÉCHEC :', f, e.message); process.exit(1); }
}

const s = (await un(`select public.pf_admin_connexion('Starless_Kirito', 'motdepasse-eddy')`)).session;
const sj = (await un(`select public.pf_connexion('Joueur_Test', 'motdepasse-joueur')`)).session;
// commandes d'essai : une livrée (réelle), une payée (test), une en attente, une au montant différent
const cmd = async (statut, mode, total, extra = '') => un(`insert into public.commandes (compte_id, pseudo, articles, total_centimes, statut, mode ${extra ? ', montant_paye, note' : ''})
  select id, pseudo, '["grade_shiny"]'::jsonb, $1, $2, $3 ${extra} from public.comptes where pseudo = 'Joueur_Test' returning id`, [total, statut, mode]);
const livree = await cmd('livree', 'live', 2000);
await q(`update public.commandes set payee_le = now(), livree_le = now() where id = $1`, [livree]);
const payeeTest = await cmd('payee', 'test', 1500);
const attente = await cmd('en_attente', null, 999);
const ecart = await cmd('en_attente', 'live', 999, `, 500, 'Montant payé 500 ≠ total 999'`);
await q(`insert into public.signalements (compte_id, pseudo, texte, journal, version) select id, pseudo, 'Le jeu plante au lobby', 'ligne 1\nligne 2', '3.7.7' from public.comptes where pseudo = 'Joueur_Test'`);

// tableau
const t = await un(`select public.pf_admin_tableau($1)`, [s]);
v('tableau comptes', t.comptes.total === 2 && t.comptes.nouveaux_7j === 2, JSON.stringify(t.comptes));
v('tableau chiffre réel seulement', t.ventes.chiffre === 2000 && t.ventes.payees === 1, JSON.stringify(t.ventes));
v('tableau à livrer', t.ventes.a_livrer === 1 && t.ventes.en_attente === 1 && t.ventes.a_verifier === 1, JSON.stringify(t.ventes));
v('tableau offres', t.offres_en_vente === 12 && t.offres_total === 12, `${t.offres_en_vente}/${t.offres_total}`);
v('tableau signalements', t.signalements_ouverts === 1);
v('tableau paiement sans secret', t.paiement && t.paiement.secrete == null && t.paiement.cles === false, JSON.stringify(t.paiement));
v('tableau dernières', t.dernieres.length === 4);
v('tableau refusé sans session', !!(await erreur(`select public.pf_admin_tableau('faux')`)));
v('tableau refusé session joueur', !!(await erreur(`select public.pf_admin_tableau($1)`, [sj])));

// commandes (liste)
const c1 = await un(`select public.pf_admin_commandes($1, 'a_verifier')`, [s]);
v('filtre à vérifier', c1.commandes.length === 1 && c1.commandes[0].montant_paye === 500, JSON.stringify(c1.commandes));
const c2 = await un(`select public.pf_admin_commandes($1, null)`, [s]);
v('liste complète', c2.commandes.length === 4 && 'lignes' in c2.commandes[0] && c2.resume.a_verifier === 1);

// actions
v('livrée : seulement si payée', /payée et pas encore/.test(await erreur(`select public.pf_admin_commande_action($1, $2, 'livree')`, [s, livree])));
const a1 = await un(`select public.pf_admin_commande_action($1, $2, 'livree')`, [s, payeeTest]);
v('marquer livrée', a1.statut === 'livree' && /Marquée livrée à la main par Starless_Kirito/.test(a1.note), JSON.stringify(a1));
const a2 = await un(`select public.pf_admin_commande_action($1, $2, 'relivrer')`, [s, livree]);
v('relivrer', a2.statut === 'payee' && a2.livree_le === null, JSON.stringify(a2));
v('annuler refuse une commande payée', /en attente de paiement/.test(await erreur(`select public.pf_admin_commande_action($1, $2, 'annuler')`, [s, ecart])));
const a3 = await un(`select public.pf_admin_commande_action($1, $2, 'annuler')`, [s, attente]);
v('annuler', a3.statut === 'annulee');
const a4 = await un(`select public.pf_admin_commande_action($1, $2, 'valider')`, [s, ecart]);
v('valider malgré le montant', a4.statut === 'payee' && /Montant payé 500/.test(a4.note) && /Validée/.test(a4.note), JSON.stringify(a4));
v('action inconnue', /inconnue/.test(await erreur(`select public.pf_admin_commande_action($1, $2, 'xx')`, [s, livree])));
v('action refusée joueur', !!(await erreur(`select public.pf_admin_commande_action($1, $2, 'livree')`, [sj, livree])));

// comptes
const k = await un(`select public.pf_admin_comptes($1, 'kirito', 50)`, [s]);
v('recherche comptes', k.trouves === 1 && k.comptes[0].pseudo === 'Starless_Kirito' && k.comptes[0].role === 'fondateur', JSON.stringify(k));
const k2 = await un(`select public.pf_admin_comptes($1, null, null)`, [s]);
const jt = k2.comptes.find((c) => c.pseudo === 'Joueur_Test');
v('comptes : dépense réelle', k2.total === 2 && jt.commandes >= 1 && jt.depense >= 2000 && !('mot_de_passe' in jt), JSON.stringify(jt));
v('recherche avec _', (await un(`select public.pf_admin_comptes($1, 'joueur_', 50)`, [s])).trouves === 1);

// signalements
const sg = await un(`select public.pf_admin_signalements($1, false)`, [s]);
v('signalements', sg.ouverts === 1 && sg.signalements[0].journal > 0 && typeof sg.signalements[0].journal === 'number', JSON.stringify(sg));
v('journal', (await un(`select public.pf_admin_signalement_journal($1, $2)`, [s, sg.signalements[0].id])) === 'ligne 1\nligne 2');
await q(`select public.pf_admin_signalement_traite($1, $2, true)`, [s, sg.signalements[0].id]);
v('traité', (await un(`select public.pf_admin_signalements($1, false)`, [s])).ouverts === 0);
v('tous', (await un(`select public.pf_admin_signalements($1, true)`, [s])).signalements.length === 1);
v('traité inconnu', /introuvable/.test(await erreur(`select public.pf_admin_signalement_traite($1, 999, true)`, [s])));

console.log(`${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);
