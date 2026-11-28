-- Offres et promotions de la boutique, gérées par Eddy dans /admin → Offres / Promotions (28/11/2026, lot « admin »).
-- Avant : les prix étaient écrits dans pf_catalogue() (il fallait une migration pour changer un prix).
-- Maintenant : table offres (+ promotions automatiques ou par code). pf_catalogue() garde son nom et sa forme
-- (le site et les anciennes fonctions continuent de marcher), il lit la table et applique les promotions en cours.
-- Le prix de chaque ligne est FIGÉ dans la commande à sa création (commandes.lignes) : une promo qui finit pendant le
-- paiement ne change rien (le webhook vérifie que le montant payé = commandes.total_centimes).
-- Règles de Mojang : tout ce qui s'achète ici est cosmétique / confort sans effet en combat. Les Écailles (monnaie
-- premium) ne s'échangent que contre des apparences en jeu : jamais contre des CobbleDollars, des objets de combat ou le casino.

create table public.offres (
    id text primary key check (id ~ '^[a-z0-9_]{2,40}$'),
    type text not null check (type in ('grade', 'passe', 'ecailles', 'apparence', 'cosmetique')),
    nom text not null check (length(nom) between 2 and 60),
    description text not null default '' check (length(description) <= 400),
    prix_centimes int not null check (prix_centimes between 50 and 50000),   -- Stripe : 0,50 € minimum
    ecailles int check (ecailles is null or ecailles between 1 and 1000000),  -- packs d'Écailles : quantité livrée (bonus compris)
    ecailles_bonus int not null default 0 check (ecailles_bonus between 0 and 1000000), -- dont offertes (affichage)
    livraison text not null check (livraison ~ '^[a-z_]+:[a-z0-9_]+$'),      -- ce que le serveur donne : grade:shiny, ecailles:1100…
    actif boolean not null default true,
    ordre int not null default 100,
    maj_le timestamptz not null default now(),
    maj_par text
);

create table public.promotions (
    id uuid primary key default gen_random_uuid(),
    nom text not null check (length(nom) between 2 and 60),
    pourcent int not null check (pourcent between 1 and 90),
    offres text[],                                   -- null = toute la boutique
    code text unique check (code is null or code ~ '^[A-Z0-9_-]{3,24}$'),   -- null = automatique (visible de tous)
    debut timestamptz,
    fin timestamptz,
    utilisations_max int check (utilisations_max is null or utilisations_max > 0),
    utilisations int not null default 0,             -- commandes PAYÉES avec cette promo
    actif boolean not null default true,
    cree_le timestamptz not null default now(),
    cree_par text,
    check (fin is null or debut is null or fin > debut)
);

alter table public.offres enable row level security;
alter table public.promotions enable row level security;
revoke all on public.offres, public.promotions from anon, authenticated;

alter table public.commandes add column if not exists lignes jsonb;      -- [{id, nom, type, prix, prix_base, livraison}]
alter table public.commandes add column if not exists promo_id uuid references public.promotions(id) on delete set null;
alter table public.commandes add column if not exists code_promo text;

-- ---------------------------------------------------------------- offres de départ (les prix d'avant + packs d'Écailles)
insert into public.offres (id, type, nom, description, prix_centimes, ecailles, ecailles_bonus, livraison, ordre) values
    ('grade_shiny',    'grade', 'Grade Shiny',    'Badge et couleur Shiny, apparences exclusives.', 2000, null, 0, 'grade:shiny', 10),
    ('grade_mega',     'grade', 'Grade Méga',     'Tout le grade Shiny, plus encore.', 5000, null, 0, 'grade:mega', 20),
    ('grade_rayquaza', 'grade', 'Grade Rayquaza', 'Le plus haut grade du serveur.', 8000, null, 0, 'grade:rayquaza', 30),
    ('passe_premium',  'passe', 'Passe de combat Premium', 'La ligne Premium du passe de la saison en cours.', 1500, null, 0, 'passe:premium', 40),
    ('ecailles_500',   'ecailles', '500 Écailles',   'Monnaie d''apparence, à dépenser en jeu.', 499, 500, 0, 'ecailles:500', 50),
    ('ecailles_1100',  'ecailles', '1 100 Écailles', 'Monnaie d''apparence, à dépenser en jeu.', 999, 1100, 100, 'ecailles:1100', 51),
    ('ecailles_2400',  'ecailles', '2 400 Écailles', 'Monnaie d''apparence, à dépenser en jeu.', 1999, 2400, 400, 'ecailles:2400', 52),
    ('ecailles_6500',  'ecailles', '6 500 Écailles', 'Monnaie d''apparence, à dépenser en jeu.', 4999, 6500, 1500, 'ecailles:6500', 53),
    ('cosm_pokeball',  'cosmetique', 'Poké Ball dorée',   'Apparence.', 300, null, 0, 'cosmetique:pokeball', 60),
    ('cosm_aureole',   'cosmetique', 'Auréole de Ho-Oh',  'Apparence.', 400, null, 0, 'cosmetique:aureole', 61),
    ('cosm_ailes_or',  'cosmetique', 'Ailes d''Arceus',   'Apparence.', 600, null, 0, 'cosmetique:ailes_or', 62),
    ('cosm_ailes_rayquaza', 'cosmetique', 'Ailes de Rayquaza', 'Apparence.', 600, null, 0, 'cosmetique:ailes_rayquaza', 63)
on conflict (id) do nothing;

-- ---------------------------------------------------------------- prix (promotions appliquées)
-- Une promo s'applique si : active, dans ses dates, pas épuisée, et (automatique, ou son code est donné).
-- Plusieurs promos possibles sur une offre : la plus forte gagne (jamais cumulées).
create function public.pf_promo_valide(p public.promotions, p_code text) returns boolean
language sql stable set search_path = '' as $$
    select p.actif and (p.debut is null or p.debut <= now()) and (p.fin is null or p.fin > now())
        and (p.utilisations_max is null or p.utilisations < p.utilisations_max)
        and (p.code is null or (p_code is not null and p.code = upper(trim(p_code))))
$$;

create function public.pf_catalogue_promo(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
    select coalesce(jsonb_object_agg(o.id, jsonb_build_object(
        'nom', o.nom, 'type', o.type, 'description', o.description, 'ordre', o.ordre,
        'prix_base', o.prix_centimes,
        'prix', case when b.pourcent is null then o.prix_centimes
                     else greatest(50, round(o.prix_centimes * (100 - b.pourcent) / 100.0)::int) end,
        'pourcent', b.pourcent, 'promo', b.id, 'promo_nom', b.nom, 'promo_fin', b.fin, 'par_code', b.code is not null,
        'ecailles', o.ecailles, 'ecailles_bonus', o.ecailles_bonus, 'livraison', o.livraison)), '{}'::jsonb)
    from public.offres o
    left join lateral (
        select p.id, p.nom, p.pourcent, p.fin, p.code from public.promotions p
        where public.pf_promo_valide(p, p_code) and (p.offres is null or o.id = any (p.offres))
        order by p.pourcent desc, p.code nulls last limit 1
    ) b on true
    where o.actif
$$;

-- Même nom et même forme qu'avant ({id: {nom, prix, type}} + champs en plus) : promotions automatiques appliquées.
create or replace function public.pf_catalogue() returns jsonb
language sql stable security definer set search_path = '' as $$
    select public.pf_catalogue_promo(null)
$$;

-- Pour le site (/boutique, /panier) : offres actives triées, prix du moment. p_code = code promo tapé dans le panier.
create function public.pf_boutique_offres(p_code text default null) returns json
language plpgsql stable security definer set search_path = '' as $$
declare
    cat jsonb := public.pf_catalogue_promo(p_code);
    code_ok boolean := null;
begin
    if nullif(trim(coalesce(p_code, '')), '') is not null then
        code_ok := exists (select 1 from public.promotions p where p.code = upper(trim(p_code)) and public.pf_promo_valide(p, p_code));
    end if;
    return json_build_object('code_valide', code_ok, 'offres', coalesce((
        select json_agg(jsonb_build_object('id', k) || (v - 'livraison') order by (v ->> 'ordre')::int, k)
        from jsonb_each(cat) e(k, v)), '[]'::json));
end $$;

-- ---------------------------------------------------------------- commandes (prix figés)
drop function if exists public.pf_commande_creer(text, jsonb);
create function public.pf_commande_creer(p_session text, p_articles jsonb, p_code text default null) returns json
language plpgsql security definer set search_path = '' as $$
declare
    c public.comptes := public.pf_session_compte(p_session);
    v_code text := nullif(upper(trim(coalesce(p_code, ''))), '');
    cat jsonb := public.pf_catalogue_promo(v_code);
    a text;
    total int := 0;
    liste jsonb := '[]'::jsonb;
    v_lignes jsonb := '[]'::jsonb;
    promo uuid := null;
    nouveau uuid;
begin
    if p_articles is null or jsonb_typeof(p_articles) <> 'array' or jsonb_array_length(p_articles) = 0 or jsonb_array_length(p_articles) > 10 then
        raise exception 'Panier vide ou invalide.';
    end if;
    if v_code is not null and not exists (select 1 from public.promotions p where p.code = v_code and public.pf_promo_valide(p, v_code)) then
        raise exception 'Code promo invalide ou expiré.';
    end if;
    for a in select distinct jsonb_array_elements_text(p_articles) loop
        if not cat ? a then raise exception 'Article indisponible : %. Recharge la boutique.', a; end if;
        total := total + (cat -> a ->> 'prix')::int;
        liste := liste || to_jsonb(a);
        v_lignes := v_lignes || jsonb_build_object('id', a, 'nom', cat -> a ->> 'nom', 'type', cat -> a ->> 'type',
            'prix', (cat -> a ->> 'prix')::int, 'prix_base', (cat -> a ->> 'prix_base')::int, 'livraison', cat -> a ->> 'livraison');
        -- la promo par code utilisée (pour compter ses utilisations au paiement)
        if (cat -> a ->> 'par_code')::boolean then promo := (cat -> a ->> 'promo')::uuid; end if;
    end loop;
    insert into public.commandes (compte_id, pseudo, articles, total_centimes, lignes, promo_id, code_promo)
        values (c.id, c.pseudo, liste, total, v_lignes, promo, case when promo is not null then v_code end) returning id into nouveau;
    return json_build_object('id', nouveau, 'total', total);
end $$;

create or replace function public.pf_commande_pour_paiement(p_session text, p_id uuid) returns json
language plpgsql security definer set search_path = '' as $$
declare
    c public.comptes := public.pf_session_compte(p_session);
    cmd public.commandes;
    cat jsonb;
begin
    select * into cmd from public.commandes where id = p_id and compte_id = c.id and statut = 'en_attente';
    if not found then raise exception 'Commande introuvable ou déjà payée.'; end if;
    if cmd.lignes is not null then
        return json_build_object('id', cmd.id, 'pseudo', cmd.pseudo, 'total', cmd.total_centimes,
            'lignes', (select json_agg(json_build_object('nom', l ->> 'nom', 'prix', (l ->> 'prix')::int)) from jsonb_array_elements(cmd.lignes) l));
    end if;
    cat := public.pf_catalogue_promo(null);   -- anciennes commandes (avant ce lot)
    return json_build_object('id', cmd.id, 'pseudo', cmd.pseudo, 'total', cmd.total_centimes,
        'lignes', (select json_agg(json_build_object('nom', cat -> x ->> 'nom', 'prix', (cat -> x ->> 'prix')::int)) from jsonb_array_elements_text(cmd.articles) x));
end $$;

create or replace function public.pf_commande_payee(p_stripe text, p_montant int, p_mode text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
    cmd public.commandes;
begin
    select * into cmd from public.commandes where stripe_session = p_stripe for update;
    if not found or cmd.statut <> 'en_attente' then return false; end if;
    if p_montant is distinct from cmd.total_centimes then
        update public.commandes set note = format('Montant payé %s ≠ total %s : pas livrée, à vérifier dans Stripe.', p_montant, cmd.total_centimes),
            montant_paye = p_montant where id = cmd.id;
        return false;
    end if;
    update public.commandes set statut = 'payee', payee_le = now(), montant_paye = p_montant, mode = coalesce(p_mode, mode) where id = cmd.id;
    if cmd.promo_id is not null then update public.promotions set utilisations = utilisations + 1 where id = cmd.promo_id; end if;
    return true;
end $$;

-- Livraison : le serveur Minecraft reçoit aussi « lignes » (avec « livraison » : grade:shiny, ecailles:1100…).
create or replace function public.pf_commandes_a_livrer(p_cle text) returns json
language plpgsql security definer set search_path = '' as $$
begin
    perform public.pf_verifier_admin(p_cle);
    return coalesce((select json_agg(json_build_object('id', id, 'pseudo', pseudo, 'articles', articles,
        'lignes', coalesce(lignes, '[]'::jsonb), 'mode', mode)) from public.commandes where statut = 'payee'), '[]'::json);
end $$;

-- ---------------------------------------------------------------- panel admin → Offres / Promotions / Commandes
create function public.pf_admin_offres(p_session text) returns json
language plpgsql security definer set search_path = '' as $$
begin
    perform public.pf_admin_compte(p_session);
    return json_build_object(
        'offres', coalesce((select json_agg(to_jsonb(o) || jsonb_build_object('vendues',
            (select count(*) from public.commandes c where c.articles ? o.id and c.statut in ('payee', 'livree'))) order by o.ordre, o.id)
            from public.offres o), '[]'::json),
        'promotions', coalesce((select json_agg(to_jsonb(p) || jsonb_build_object('en_cours', public.pf_promo_valide(p, p.code)) order by p.cree_le desc)
            from public.promotions p), '[]'::json),
        'en_vigueur', public.pf_catalogue());
end $$;

create function public.pf_admin_offre_enregistrer(p_session text, p_offre jsonb) returns json
language plpgsql security definer set search_path = '' as $$
declare
    c public.comptes := public.pf_admin_compte(p_session);
    v_id text := lower(trim(coalesce(p_offre ->> 'id', '')));
    v_type text := coalesce(p_offre ->> 'type', '');
    v_ecailles int := nullif(p_offre ->> 'ecailles', '')::int;
    v_livraison text := lower(trim(coalesce(p_offre ->> 'livraison', '')));
begin
    if v_id !~ '^[a-z0-9_]{2,40}$' then raise exception 'Identifiant invalide : lettres minuscules, chiffres et _ (ex. ecailles_3000).'; end if;
    if v_type = 'ecailles' then
        if v_ecailles is null then raise exception 'Un pack d''Écailles doit dire combien il en donne.'; end if;
        v_livraison := 'ecailles:' || v_ecailles;
    elsif v_livraison = '' then
        raise exception 'Livraison manquante : ce que le serveur donne (ex. grade:shiny, cosmetique:aureole).';
    end if;
    insert into public.offres as o (id, type, nom, description, prix_centimes, ecailles, ecailles_bonus, livraison, actif, ordre, maj_le, maj_par)
    values (v_id, v_type, trim(p_offre ->> 'nom'), coalesce(trim(p_offre ->> 'description'), ''),
        (p_offre ->> 'prix_centimes')::int, case when v_type = 'ecailles' then v_ecailles end,
        coalesce(nullif(p_offre ->> 'ecailles_bonus', '')::int, 0), v_livraison,
        coalesce((p_offre ->> 'actif')::boolean, true), coalesce(nullif(p_offre ->> 'ordre', '')::int, 100), now(), c.pseudo)
    on conflict (id) do update set type = excluded.type, nom = excluded.nom, description = excluded.description,
        prix_centimes = excluded.prix_centimes, ecailles = excluded.ecailles, ecailles_bonus = excluded.ecailles_bonus,
        livraison = excluded.livraison, actif = excluded.actif, ordre = excluded.ordre, maj_le = now(), maj_par = c.pseudo;
    return public.pf_admin_offres(p_session);
exception
    when check_violation then raise exception 'Valeur refusée (nom 2 à 60 caractères, prix entre 0,50 € et 500 €, type connu).';
    when invalid_text_representation then raise exception 'Nombre invalide (prix en centimes, quantité d''Écailles).';
end $$;

-- Une offre déjà achetée ne se supprime pas (les commandes la gardent) : on la désactive.
create function public.pf_admin_offre_supprimer(p_session text, p_id text) returns json
language plpgsql security definer set search_path = '' as $$
begin
    perform public.pf_admin_compte(p_session);
    if exists (select 1 from public.commandes where articles ? p_id) then
        raise exception 'Cette offre a déjà des commandes : désactive-la au lieu de la supprimer.';
    end if;
    delete from public.offres where id = p_id;
    update public.promotions set offres = array_remove(offres, p_id) where p_id = any (offres);
    return public.pf_admin_offres(p_session);
end $$;

create function public.pf_admin_promo_enregistrer(p_session text, p_promo jsonb) returns json
language plpgsql security definer set search_path = '' as $$
declare
    c public.comptes := public.pf_admin_compte(p_session);
    v_id uuid := nullif(p_promo ->> 'id', '')::uuid;
    v_code text := nullif(upper(trim(coalesce(p_promo ->> 'code', ''))), '');
    v_offres text[] := case when jsonb_typeof(p_promo -> 'offres') = 'array' and jsonb_array_length(p_promo -> 'offres') > 0
        then array(select jsonb_array_elements_text(p_promo -> 'offres')) end;
    inconnue text;
begin
    select x into inconnue from unnest(v_offres) x where not exists (select 1 from public.offres o where o.id = x) limit 1;
    if inconnue is not null then raise exception 'Offre inconnue : %', inconnue; end if;
    if v_id is null then
        insert into public.promotions (nom, pourcent, offres, code, debut, fin, utilisations_max, actif, cree_par)
        values (trim(p_promo ->> 'nom'), (p_promo ->> 'pourcent')::int, v_offres, v_code,
            nullif(p_promo ->> 'debut', '')::timestamptz, nullif(p_promo ->> 'fin', '')::timestamptz,
            nullif(p_promo ->> 'utilisations_max', '')::int, coalesce((p_promo ->> 'actif')::boolean, true), c.pseudo);
    else
        update public.promotions set nom = trim(p_promo ->> 'nom'), pourcent = (p_promo ->> 'pourcent')::int, offres = v_offres,
            code = v_code, debut = nullif(p_promo ->> 'debut', '')::timestamptz, fin = nullif(p_promo ->> 'fin', '')::timestamptz,
            utilisations_max = nullif(p_promo ->> 'utilisations_max', '')::int, actif = coalesce((p_promo ->> 'actif')::boolean, true)
            where id = v_id;
        if not found then raise exception 'Promotion introuvable.'; end if;
    end if;
    return public.pf_admin_offres(p_session);
exception
    when check_violation then raise exception 'Valeur refusée (nom 2 à 60 caractères, réduction de 1 à 90 %%, code en lettres/chiffres de 3 à 24, fin après le début).';
    when unique_violation then raise exception 'Ce code promo existe déjà.';
    when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then raise exception 'Nombre ou date invalide.';
end $$;

create function public.pf_admin_promo_supprimer(p_session text, p_id uuid) returns json
language plpgsql security definer set search_path = '' as $$
begin
    perform public.pf_admin_compte(p_session);
    delete from public.promotions where id = p_id;
    return public.pf_admin_offres(p_session);
end $$;

create function public.pf_admin_commandes(p_session text, p_statut text default null) returns json
language plpgsql security definer set search_path = '' as $$
begin
    perform public.pf_admin_compte(p_session);
    return json_build_object(
        'commandes', coalesce((select json_agg(json_build_object('id', id, 'pseudo', pseudo, 'articles', articles, 'total', total_centimes,
            'statut', statut, 'mode', mode, 'code', code_promo, 'note', note, 'cree_le', cree_le, 'payee_le', payee_le, 'livree_le', livree_le) order by cree_le desc)
            from (select * from public.commandes where p_statut is null or statut = p_statut order by cree_le desc limit 100) x), '[]'::json),
        'resume', (select json_build_object(
            'payees', count(*) filter (where statut in ('payee', 'livree') and mode is distinct from 'test'),
            'chiffre', coalesce(sum(total_centimes) filter (where statut in ('payee', 'livree') and mode is distinct from 'test'), 0),
            'a_livrer', count(*) filter (where statut = 'payee'),
            'en_attente', count(*) filter (where statut = 'en_attente')) from public.commandes));
end $$;

-- ---------------------------------------------------------------- droits
revoke execute on function public.pf_promo_valide(public.promotions, text), public.pf_catalogue_promo(text), public.pf_catalogue(),
    public.pf_boutique_offres(text), public.pf_commande_creer(text, jsonb, text), public.pf_admin_offres(text),
    public.pf_admin_offre_enregistrer(text, jsonb), public.pf_admin_offre_supprimer(text, text),
    public.pf_admin_promo_enregistrer(text, jsonb), public.pf_admin_promo_supprimer(text, uuid), public.pf_admin_commandes(text, text)
    from public, anon, authenticated;
grant execute on function public.pf_catalogue(), public.pf_boutique_offres(text), public.pf_commande_creer(text, jsonb, text),
    public.pf_admin_offres(text), public.pf_admin_offre_enregistrer(text, jsonb), public.pf_admin_offre_supprimer(text, text),
    public.pf_admin_promo_enregistrer(text, jsonb), public.pf_admin_promo_supprimer(text, uuid), public.pf_admin_commandes(text, text)
    to anon, authenticated;
grant execute on function public.pf_catalogue_promo(text), public.pf_commande_pour_paiement(text, uuid) to service_role;
