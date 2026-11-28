// Suite de essai-sql.mjs : clés Stripe (Vault), état du paiement, commande payée.
export default async function ({ q, un, erreur, verifier }) {
  const s = (await un(`select public.pf_admin_connexion('Starless_Kirito', 'motdepasse-eddy')`)).session;
  const joueur = (await un(`select public.pf_connexion('Joueur_Test', 'motdepasse-joueur')`)).session;
  const eddySite = (await un(`select public.pf_connexion('Starless_Kirito', 'motdepasse-eddy')`)).session;

  let e = await un(`select public.pf_paiement_etat(null)`);
  verifier('sans clés : pas prêt', e.pret === false && e.pour_moi === false);
  verifier('clé publiable à la place de la secrète refusée', /publiable/.test(await erreur(`select public.pf_admin_paiement_enregistrer($1, null, 'pk_test_abcdefghij12', null)`, [s])));
  verifier('modes mélangés refusés', /même mode/.test(await erreur(`select public.pf_admin_paiement_enregistrer($1, 'pk_live_abcdefghij12', 'rk_test_ABCDEFGHIJ9876', null)`, [s])));
  verifier('joueur refusé', !!(await erreur(`select public.pf_admin_paiement_enregistrer($1, null, 'rk_test_ABCDEFGHIJ9876', null)`, [joueur])));
  const m = await un(`select public.pf_admin_paiement_enregistrer($1, 'pk_test_abcdefghij12', 'rk_test_ABCDEFGHIJ9876', 'whsec_secretwebhook4321')`, [s]);
  verifier('enregistré, masqué', m.mode === 'test' && m.secrete === 'test …9876' && m.webhook_masque === 'whsec_…4321' && !JSON.stringify(m).includes('ABCDEFGHIJ'), JSON.stringify(m));
  verifier('secret dans le Vault', (await un(`select decrypted_secret from vault.decrypted_secrets where name = 'pf_stripe_secrete'`)) === 'rk_test_ABCDEFGHIJ9876');
  verifier('champ vide = on garde', (await un(`select public.pf_admin_paiement_enregistrer($1, '', '', '')`, [s])).secrete === 'test …9876');
  verifier('anon ne lit pas les secrets', !!(await erreur(`set role anon; select public.pf_paiement_secrets()`)));
  await q(`reset role`);
  verifier('service_role lit les secrets', (await un(`select public.pf_paiement_secrets()`)).secrete === 'rk_test_ABCDEFGHIJ9876');

  e = await un(`select public.pf_paiement_etat($1)`, [joueur]);
  verifier('mode test : le joueur ne peut pas payer', e.pret === true && e.pour_moi === false, JSON.stringify(e));
  e = await un(`select public.pf_paiement_etat($1)`, [eddySite]);
  verifier('mode test : l’admin peut payer', e.pour_moi === true);
  await q(`select public.pf_admin_paiement_ouvrir($1, true)`, [s]);
  verifier('mode test ouvert : toujours admin seulement', (await un(`select public.pf_paiement_etat($1)`, [joueur])).pour_moi === false);
  await q(`select public.pf_admin_paiement_enregistrer($1, 'pk_live_abcdefghij12', 'rk_live_ZZZZZZZZZZ1111', null)`, [s]);
  verifier('passer en réel referme la boutique', (await un(`select public.pf_admin_paiement($1)`, [s])).ouvert === false);
  await q(`select public.pf_admin_paiement_ouvrir($1, true)`, [s]);
  verifier('réel ouvert : le joueur peut payer', (await un(`select public.pf_paiement_etat($1)`, [joueur])).pour_moi === true);

  // commande payée par le webhook : montant vérifié
  const cmd = await un(`select public.pf_commande_creer($1, '["grade_shiny"]'::jsonb)`, [joueur]);
  await q(`select public.pf_commande_stripe($1, 'cs_test_1', 'live')`, [cmd.id]);
  verifier('montant faux = pas payée', (await un(`select public.pf_commande_payee('cs_test_1', 1, 'live')`)) === false);
  verifier('note pour l’admin', /≠/.test(await un(`select note from public.commandes where id = $1`, [cmd.id])));
  verifier('bon montant = payée', (await un(`select public.pf_commande_payee('cs_test_1', $1, 'live')`, [cmd.total])) === true);
  verifier('deux fois = rien', (await un(`select public.pf_commande_payee('cs_test_1', $1, 'live')`, [cmd.total])) === false);
  await q(`select public.pf_admin_paiement_effacer($1)`, [s]);
  verifier('effacé : Vault vide, fermé', (await un(`select count(*)::int from vault.secrets`)) === 0 && (await un(`select public.pf_paiement_etat(null)`)).pret === false);
}
