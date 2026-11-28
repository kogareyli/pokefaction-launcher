// Essai local des migrations Supabase, sans rien toucher en ligne : PGlite (Postgres compilé en WebAssembly).
//   mkdir <dossier> && cd <dossier> && npm i @electric-sql/pglite@0.5.16
//   PGLITE_DIR=<dossier> node supabase/tests/essai-sql.mjs
// Rejoue TOUTES les migrations dans l'ordre (rôles et Vault de Supabase simulés), puis vérifie les fonctions du lot admin.
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('PGLITE_DIR manquant (voir en tête du fichier)'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(join(dir, 'node_modules/@electric-sql/pglite/dist/index.js')));
const { pgcrypto } = await import(pathToFileURL(join(dir, 'node_modules/@electric-sql/pglite/dist/contrib/pgcrypto.js')));

const ici = dirname(fileURLToPath(import.meta.url));
const migrations = join(ici, '..', 'migrations');
const db = new PGlite({ extensions: { pgcrypto } });

await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create schema extensions; create extension pgcrypto with schema extensions;
  -- Vault de Supabase (simulé : en ligne, decrypted_secrets déchiffre ; ici le texte est gardé tel quel)
  create schema vault;
  create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, secret text, description text);
  create view vault.decrypted_secrets as select id, name, secret as decrypted_secret, description from vault.secrets;
  create function vault.create_secret(new_secret text, new_name text default null, new_description text default '') returns uuid
    language sql as $$ insert into vault.secrets (secret, name, description) values (new_secret, new_name, new_description) returning id $$;
  create function vault.update_secret(secret_id uuid, new_secret text default null, new_name text default null, new_description text default null) returns void
    language sql as $$ update vault.secrets set secret = coalesce(new_secret, secret), name = coalesce(new_name, name) where id = secret_id $$;
`);

let ok = 0, ko = 0;
const verifier = (nom, cond, detail = '') => { if (cond) ok++; else { ko++; console.log('ÉCHEC', nom, detail); } };
const q = async (sql, params = []) => (await db.query(sql, params)).rows;
const un = async (sql, params = []) => Object.values((await q(sql, params))[0] ?? {})[0];
const erreur = async (sql, params = []) => { try { await db.query(sql, params); return null; } catch (e) { return e.message; } };

const fichiers = readdirSync(migrations).filter((f) => f.endsWith('.sql')).sort();
for (const f of fichiers) {
  // comptes d'essai créés juste avant le lot admin (la migration donne le rôle à Starless_Kirito s'il existe)
  if (f >= '20261128' && !(await un(`select count(*)::int from public.comptes`))) {
    await q(`select public.pf_inscription('Starless_Kirito', 'motdepasse-eddy')`);
    await q(`select public.pf_inscription('Joueur_Test', 'motdepasse-joueur')`);
    await q(`insert into public.parametres values ('cle_admin_hash', public.pf_hash('cle-serveur')) on conflict do nothing`);
  }
  try { await db.exec(readFileSync(join(migrations, f), 'utf8')); console.log('migration OK :', f); }
  catch (e) { console.log('migration ÉCHEC :', f, e.message); process.exit(1); }
}

// ---------------------------------------------------------------- lot admin : connexion, rôle, aperçu
const refus = await un(`select public.pf_admin_connexion('Joueur_Test', 'motdepasse-joueur')`);
verifier('joueur sans rôle refusé', refus?.erreur?.includes('pas accès'), JSON.stringify(refus));
const mauvais = await un(`select public.pf_admin_connexion('Starless_Kirito', 'faux')`);
verifier('mauvais mot de passe refusé', mauvais?.erreur?.includes('incorrect'), JSON.stringify(mauvais));
const s = await un(`select public.pf_admin_connexion('Starless_Kirito', 'motdepasse-eddy')`);
verifier('Eddy connecté au panel', typeof s?.session === 'string' && s.role === 'fondateur', JSON.stringify(s));
verifier('pas de session de 180 jours en trop', (await un(`select count(*)::int from public.sessions`)) === 2);
const moi = await un(`select public.pf_admin_moi($1)`, [s.session]);
verifier('pf_admin_moi', moi?.pseudo === 'Starless_Kirito');
verifier('session du site refusée au panel', !!(await erreur(`select public.pf_admin_moi((public.pf_connexion('Starless_Kirito','motdepasse-eddy'))->>'session')`)));
const jeton = await un(`select public.pf_apercu_jeton($1)`, [s.session]);
verifier('format du jeton', /^Starless_Kirito\.\d{10}\.[0-9a-f]{64}$/.test(jeton), jeton);
verifier('jeton accepté', (await un(`select public.pf_apercu_verifier($1)`, [jeton])) === true);
verifier('jeton trafiqué refusé', (await un(`select public.pf_apercu_verifier($1)`, [jeton.replace(/.$/, (c) => (c === '0' ? '1' : '0'))])) === false);
const exp = Number(jeton.split('.')[1]);
verifier('jeton ≤ 12 h', exp - Date.now() / 1000 <= 12 * 3600 + 5);
const faux = await un(`select 'Joueur_Test.' || $1 || '.' || encode(extensions.hmac('Joueur_Test.' || $1, (select valeur from public.parametres where nom = 'apercu_secret'), 'sha256'), 'hex')`, [String(exp)]);
verifier('jeton bien signé mais pas admin refusé', (await un(`select public.pf_apercu_verifier($1)`, [faux])) === false);
await q(`select public.pf_admin_site_retirer('cle-serveur', 'Starless_Kirito')`);
verifier('admin retiré → jeton refusé', (await un(`select public.pf_apercu_verifier($1)`, [jeton])) === false);
verifier('admin retiré → session fermée', !!(await erreur(`select public.pf_admin_moi($1)`, [s.session])));
await q(`select public.pf_admin_site_ajouter('cle-serveur', 'Starless_Kirito', 'fondateur')`);
verifier('mauvaise clé serveur refusée', !!(await erreur(`select public.pf_admin_site_ajouter('faux', 'Joueur_Test')`)));
verifier('anon ne lit pas les tables', !!(await erreur(`set role anon; select * from public.admins_site`)));
await q(`reset role`);

// les essais des lots suivants (paiement, offres) se branchent ici
const suite = join(ici, 'essai-sql-suite.mjs');
try { readFileSync(suite); const m = await import(pathToFileURL(suite)); await m.default({ db, q, un, erreur, verifier }); } catch (e) { if (e.code !== 'ENOENT') throw e; }

console.log(`\n${ok} vérifications OK, ${ko} en échec`);
process.exit(ko ? 1 : 0);
