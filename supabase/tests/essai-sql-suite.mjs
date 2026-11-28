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

  // ---- offres et promotions (migration 20261128140000)
  const J = (x) => JSON.stringify(x);
  let o = await un(`select public.pf_boutique_offres(null)`);
  verifier('offres de départ visibles', o.offres.length === 12 && o.offres.some((x) => x.id === 'ecailles_1100' && x.ecailles === 1100) && !J(o).includes('livraison'), J(o).slice(0, 200));
  verifier('catalogue compatible', (await un(`select public.pf_catalogue()`)).grade_shiny.prix === 2000);
  verifier('joueur ne gère pas les offres', !!(await erreur(`select public.pf_admin_offres($1)`, [joueur])));
  let a = await un(`select public.pf_admin_offre_enregistrer($1, $2::jsonb)`, [s, J({ id: 'ecailles_13500', type: 'ecailles', nom: '13 500 Écailles', prix_centimes: 9999, ecailles: 13500, ecailles_bonus: 3500, ordre: 54 })]);
  verifier('pack d’Écailles créé, livraison auto', a.offres.find((x) => x.id === 'ecailles_13500')?.livraison === 'ecailles:13500');
  verifier('prix trop bas refusé', /0,50/.test(await erreur(`select public.pf_admin_offre_enregistrer($1, $2::jsonb)`, [s, J({ id: 'x_1', type: 'apparence', nom: 'Essai', prix_centimes: 10, livraison: 'cosmetique:x' })])));
  verifier('id invalide refusé', /Identifiant/.test(await erreur(`select public.pf_admin_offre_enregistrer($1, $2::jsonb)`, [s, J({ id: 'Grade Shiny', type: 'grade', nom: 'X', prix_centimes: 100, livraison: 'grade:x' })])));
  await q(`select public.pf_admin_promo_enregistrer($1, $2::jsonb)`, [s, J({ nom: 'Sortie', pourcent: 20, offres: ['grade_shiny'] })]);
  verifier('promo auto appliquée', (await un(`select public.pf_catalogue()`)).grade_shiny.prix === 1600);
  await q(`select public.pf_admin_promo_enregistrer($1, $2::jsonb)`, [s, J({ nom: 'Code Noël', pourcent: 50, code: 'noel', utilisations_max: 1 })]);
  verifier('code pas appliqué sans le taper', (await un(`select public.pf_catalogue()`)).grade_mega.prix === 5000);
  o = await un(`select public.pf_boutique_offres('NOEL')`);
  verifier('code valide : la plus forte gagne', o.code_valide === true && o.offres.find((x) => x.id === 'grade_shiny').prix === 1000);
  verifier('mauvais code signalé', (await un(`select public.pf_boutique_offres('FAUX')`)).code_valide === false);
  verifier('mauvais code refusé à la commande', /Code promo/.test(await erreur(`select public.pf_commande_creer($1, '["grade_mega"]'::jsonb, 'FAUX')`, [joueur])));
  const c2 = await un(`select public.pf_commande_creer($1, '["grade_mega","ecailles_500"]'::jsonb, 'noel')`, [joueur]);
  verifier('commande au prix du code', c2.total === 2500 + 250, J(c2));
  await q(`update public.promotions set actif = false`);
  const pp = await un(`select public.pf_commande_pour_paiement($1, $2)`, [joueur, c2.id]);
  verifier('prix figés après la fin de la promo', pp.total === 2750 && pp.lignes.reduce((t, l) => t + l.prix, 0) === 2750, J(pp));
  await q(`update public.promotions set actif = true`);
  await q(`select public.pf_commande_stripe($1, 'cs_test_2', 'test')`, [c2.id]);
  verifier('payée', (await un(`select public.pf_commande_payee('cs_test_2', 2750, 'test')`)) === true);
  verifier('code épuisé après 1 utilisation', (await un(`select public.pf_boutique_offres('NOEL')`)).code_valide === false);
  const liv = await un(`select public.pf_commandes_a_livrer('cle-serveur')`);
  verifier('livraison avec lignes', liv.some((x) => x.lignes.some((l) => l.livraison === 'ecailles:500')), J(liv).slice(0, 300));
  verifier('offre vendue non supprimable', /désactive/.test(await erreur(`select public.pf_admin_offre_supprimer($1, 'grade_mega')`, [s])));
  a = await un(`select public.pf_admin_offre_supprimer($1, 'ecailles_13500')`, [s]);
  verifier('offre jamais vendue supprimée', !a.offres.some((x) => x.id === 'ecailles_13500'));
  await q(`select public.pf_admin_offre_enregistrer($1, $2::jsonb)`, [s, J({ id: 'cosm_pokeball', type: 'cosmetique', nom: 'Poké Ball dorée', prix_centimes: 300, livraison: 'cosmetique:pokeball', actif: false })]);
  verifier('offre désactivée = plus vendue', /indisponible/.test(await erreur(`select public.pf_commande_creer($1, '["cosm_pokeball"]'::jsonb)`, [joueur])));
  const cm = await un(`select public.pf_admin_commandes($1)`, [s]);
  verifier('commandes pour l’admin', cm.commandes.length >= 2 && cm.resume.a_livrer >= 1, J(cm.resume));
  verifier('commandes refusées au joueur', !!(await erreur(`select public.pf_admin_commandes($1)`, [joueur])));
}
