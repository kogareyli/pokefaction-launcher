-- Panel admin du site, vague du 29/11/2026 (Eddy : « le site encore brouillon, même l'admin, fais un truc mieux et plus sérieux »).
-- À appliquer APRÈS 20261128120000, 20261128130000 et 20261128140000. Le panel marche sans (message clair), avec moins d'écrans.
-- Ajoute, pour la session du panel (/admin) : tableau de bord, comptes (lecture), signalements, actions sur une commande.
-- Toutes les fonctions commencent par pf_admin_compte(p_session) : session du panel valide ET compte dans admins_site.
-- Écritures possibles : signalements.traite, et le statut d'une commande (chaque action laisse une note : qui, quand).

-- ---------------------------------------------------------------- tableau de bord
create or replace function public.pf_admin_tableau(p_session text) returns json
language plpgsql security definer set search_path = '' as $$
begin
    perform public.pf_admin_compte(p_session);
    return json_build_object(
        'comptes', (select json_build_object(
            'total', count(*),
            'nouveaux_7j', count(*) filter (where cree_le > now() - interval '7 days'),
            'actifs_7j', count(*) filter (where derniere_connexion > now() - interval '7 days')) from public.comptes),
        'ventes', (select json_build_object(
            'chiffre', coalesce(sum(total_centimes) filter (where reel), 0),
            'chiffre_30j', coalesce(sum(total_centimes) filter (where reel and payee_le > now() - interval '30 days'), 0),
            'payees', count(*) filter (where reel),
            'a_livrer', count(*) filter (where statut = 'payee'),
            'en_attente', count(*) filter (where statut = 'en_attente' and montant_paye is null),
            -- payée mais montant différent du total : pas livrée, à regarder dans Stripe
            'a_verifier', count(*) filter (where statut = 'en_attente' and montant_paye is not null))
            from (select c.*, c.statut in ('payee', 'livree') and c.mode is distinct from 'test' as reel from public.commandes c) x),
        'offres_en_vente', (select count(*) from public.offres where actif),
        'offres_total', (select count(*) from public.offres),
        'promos_en_cours', (select count(*) from public.promotions p where public.pf_promo_valide(p, p.code)),
        'signalements_ouverts', (select count(*) from public.signalements where not traite),
        'paiement', public.pf_paiement_masque(false),
        'dernieres', coalesce((select json_agg(json_build_object('id', d.id, 'pseudo', d.pseudo, 'articles', d.articles, 'lignes', d.lignes,
            'total', d.total_centimes, 'montant_paye', d.montant_paye, 'statut', d.statut, 'mode', d.mode, 'cree_le', d.cree_le) order by d.cree_le desc)
            from (select * from public.commandes order by cree_le desc limit 6) d), '[]'::json));
end $$;

-- ---------------------------------------------------------------- commandes : liste (même signature qu'avant, plus de champs)
-- p_statut : null = toutes, 'en_attente' | 'payee' | 'livree' | 'annulee', ou 'a_verifier' (payée, montant différent).
create or replace function public.pf_admin_commandes(p_session text, p_statut text default null) returns json
language plpgsql security definer set search_path = '' as $$
begin
    perform public.pf_admin_compte(p_session);
    return json_build_object(
        'commandes', coalesce((select json_agg(json_build_object('id', id, 'pseudo', pseudo, 'articles', articles, 'lignes', lignes,
            'total', total_centimes, 'montant_paye', montant_paye, 'statut', statut, 'mode', mode, 'code', code_promo, 'note', note,
            'cree_le', cree_le, 'payee_le', payee_le, 'livree_le', livree_le) order by cree_le desc)
            from (select * from public.commandes
                  where p_statut is null
                     or (p_statut = 'a_verifier' and statut = 'en_attente' and montant_paye is not null)
                     or statut = p_statut
                  order by cree_le desc limit 200) x), '[]'::json),
        'resume', (select json_build_object(
            'payees', count(*) filter (where statut in ('payee', 'livree') and mode is distinct from 'test'),
            'chiffre', coalesce(sum(total_centimes) filter (where statut in ('payee', 'livree') and mode is distinct from 'test'), 0),
            'a_livrer', count(*) filter (where statut = 'payee'),
            'en_attente', count(*) filter (where statut = 'en_attente' and montant_paye is null),
            'a_verifier', count(*) filter (where statut = 'en_attente' and montant_paye is not null)) from public.commandes));
end $$;

-- ---------------------------------------------------------------- commandes : actions à la main
-- 'livree'   : payée → livrée (déjà donnée en jeu à la main ; le serveur ne la livrera pas)
-- 'relivrer' : livrée → payée (le serveur la redonne : TOUT le contenu, Écailles comprises)
-- 'valider'  : payée avec un montant différent → payée (livrer quand même, après vérification dans Stripe)
-- 'annuler'  : en attente de paiement → annulée (une commande payée se rembourse dans Stripe, pas ici)
create or replace function public.pf_admin_commande_action(p_session text, p_id uuid, p_action text) returns json
language plpgsql security definer set search_path = '' as $$
declare
    c public.comptes := public.pf_admin_compte(p_session);
    cmd public.commandes;
    trace text;
begin
    select * into cmd from public.commandes where id = p_id for update;
    if not found then raise exception 'Commande introuvable.'; end if;
    trace := format('%s par %s le %s.',
        case p_action when 'livree' then 'Marquée livrée à la main' when 'relivrer' then 'Remise à livrer'
                      when 'valider' then 'Validée malgré le montant' when 'annuler' then 'Annulée à la main' else '?' end,
        c.pseudo, to_char(now() at time zone 'Europe/Paris', 'DD/MM/YYYY HH24:MI'));
    if p_action = 'livree' then
        if cmd.statut <> 'payee' then raise exception 'Seule une commande payée et pas encore livrée peut être marquée livrée.'; end if;
        update public.commandes set statut = 'livree', livree_le = now(), note = concat_ws(' ', note, trace) where id = p_id;
    elsif p_action = 'relivrer' then
        if cmd.statut <> 'livree' then raise exception 'Seule une commande déjà livrée peut être remise à livrer.'; end if;
        update public.commandes set statut = 'payee', livree_le = null, note = concat_ws(' ', note, trace) where id = p_id;
    elsif p_action = 'valider' then
        if cmd.statut <> 'en_attente' or cmd.montant_paye is null then
            raise exception 'Seule une commande payée avec un montant différent peut être validée.';
        end if;
        update public.commandes set statut = 'payee', payee_le = coalesce(payee_le, now()), note = concat_ws(' ', note, trace) where id = p_id;
        if cmd.promo_id is not null then update public.promotions set utilisations = utilisations + 1 where id = cmd.promo_id; end if;
    elsif p_action = 'annuler' then
        if cmd.statut <> 'en_attente' or cmd.montant_paye is not null then
            raise exception 'Seule une commande en attente de paiement peut être annulée (une commande payée se rembourse dans Stripe).';
        end if;
        update public.commandes set statut = 'annulee', note = concat_ws(' ', note, trace) where id = p_id;
    else
        raise exception 'Action inconnue : %.', p_action;
    end if;
    return (select json_build_object('id', id, 'statut', statut, 'note', note, 'livree_le', livree_le) from public.commandes where id = p_id);
end $$;

-- ---------------------------------------------------------------- comptes (lecture seule, jamais de mot de passe)
create or replace function public.pf_admin_comptes(p_session text, p_recherche text default null, p_limite int default 100) returns json
language plpgsql security definer set search_path = '' as $$
declare
    motif text := lower(nullif(trim(coalesce(p_recherche, '')), ''));
    limite int := least(greatest(coalesce(p_limite, 100), 1), 500);
begin
    perform public.pf_admin_compte(p_session);
    return json_build_object(
        'total', (select count(*) from public.comptes),
        'trouves', (select count(*) from public.comptes where motif is null or strpos(lower(pseudo), motif) > 0),
        'comptes', coalesce((select json_agg(json_build_object(
            'pseudo', c.pseudo, 'type', c.type, 'cree_le', c.cree_le, 'derniere_connexion', c.derniere_connexion,
            'role', a.role, 'commandes', coalesce(k.n, 0), 'depense', coalesce(k.total, 0))
            order by c.derniere_connexion desc nulls last, c.cree_le desc)
            from (select * from public.comptes where motif is null or strpos(lower(pseudo), motif) > 0
                  order by derniere_connexion desc nulls last, cree_le desc limit limite) c
            left join public.admins_site a on a.compte_id = c.id
            left join lateral (select count(*) as n, sum(o.total_centimes) as total from public.commandes o
                where o.compte_id = c.id and o.statut in ('payee', 'livree') and o.mode is distinct from 'test') k on true), '[]'::json));
end $$;

-- ---------------------------------------------------------------- signalements (ceux du launcher)
create or replace function public.pf_admin_signalements(p_session text, p_tous boolean default false) returns json
language plpgsql security definer set search_path = '' as $$
begin
    perform public.pf_admin_compte(p_session);
    return json_build_object(
        'ouverts', (select count(*) from public.signalements where not traite),
        'signalements', coalesce((select json_agg(json_build_object('id', s.id, 'pseudo', s.pseudo, 'texte', s.texte,
            'version', s.version, 'cree_le', s.cree_le, 'traite', s.traite, 'journal', coalesce(length(s.journal), 0))
            order by s.cree_le desc)
            from (select * from public.signalements where coalesce(p_tous, false) or not traite order by cree_le desc limit 100) s), '[]'::json));
end $$;

create or replace function public.pf_admin_signalement_journal(p_session text, p_id bigint) returns text
language plpgsql security definer set search_path = '' as $$
begin
    perform public.pf_admin_compte(p_session);
    return (select journal from public.signalements where id = p_id);
end $$;

create or replace function public.pf_admin_signalement_traite(p_session text, p_id bigint, p_traite boolean) returns json
language plpgsql security definer set search_path = '' as $$
begin
    perform public.pf_admin_compte(p_session);
    update public.signalements set traite = coalesce(p_traite, true) where id = p_id;
    if not found then raise exception 'Signalement introuvable.'; end if;
    return json_build_object('id', p_id, 'traite', coalesce(p_traite, true));
end $$;

-- ---------------------------------------------------------------- droits (comme les autres pf_admin_* : clé publique + session du panel)
revoke execute on function public.pf_admin_tableau(text), public.pf_admin_commande_action(text, uuid, text),
    public.pf_admin_comptes(text, text, int), public.pf_admin_signalements(text, boolean),
    public.pf_admin_signalement_journal(text, bigint), public.pf_admin_signalement_traite(text, bigint, boolean)
    from public, anon, authenticated;
grant execute on function public.pf_admin_tableau(text), public.pf_admin_commande_action(text, uuid, text),
    public.pf_admin_comptes(text, text, int), public.pf_admin_signalements(text, boolean),
    public.pf_admin_signalement_journal(text, bigint), public.pf_admin_signalement_traite(text, bigint, boolean)
    to anon, authenticated;
