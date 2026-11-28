-- Clés Stripe d'Eddy entrées dans le panel /admin → Paiements (28/11/2026, lot « admin »).
-- La clé secrète et le secret du webhook vont dans le Vault de Supabase (chiffrés), jamais dans git, jamais renvoyés au
-- navigateur : le panel ne reçoit que « rk_test_…1234 ». Seules les fonctions Edge (service_role) les lisent.
-- Mode test (clés *_test_*) : seuls les admins peuvent payer (sinon n'importe qui recevrait un grade avec la carte 4242…).
-- Mode réel (clés *_live_*) : les joueurs paient quand Eddy a cliqué « Ouvrir les paiements » (et que les mentions légales sont remplies).

create table public.paiement_config (
    id int primary key default 1 check (id = 1),
    publiable text,                   -- pk_test_… / pk_live_… (publique par nature, gardée pour plus tard : Stripe.js)
    secrete_fin text,                 -- 4 derniers caractères, pour l'affichage
    webhook_fin text,
    mode text check (mode in ('test', 'live')),
    ouvert boolean not null default false,
    maj_le timestamptz,
    maj_par text,
    dernier_test jsonb,
    dernier_webhook timestamptz
);
insert into public.paiement_config (id) values (1) on conflict do nothing;
alter table public.paiement_config enable row level security;
revoke all on public.paiement_config from anon, authenticated;

alter table public.commandes add column if not exists mode text check (mode in ('test', 'live'));
alter table public.commandes add column if not exists montant_paye int;
alter table public.commandes add column if not exists note text;

-- ---------------------------------------------------------------- outils internes
create function public.pf_vault_ecrire(p_nom text, p_valeur text) returns void
language plpgsql security definer set search_path = '' as $$
declare
    vid uuid := (select id from vault.secrets where name = p_nom);
begin
    if vid is null then perform vault.create_secret(p_valeur, p_nom, 'PokéFaction : boutique du site (panel admin)');
    else perform vault.update_secret(vid, p_valeur); end if;
end $$;

create function public.pf_vault_lire(p_nom text) returns text
language sql stable security definer set search_path = '' as $$
    select decrypted_secret from vault.decrypted_secrets where name = p_nom
$$;

create function public.pf_paiement_masque(p_admin boolean) returns json
language sql stable security definer set search_path = '' as $$
    select json_build_object(
        'mode', c.mode,
        'ouvert', c.ouvert,
        'cles', c.publiable is not null and c.secrete_fin is not null,
        'webhook', c.webhook_fin is not null,
        'publiable', case when p_admin and c.publiable is not null then left(c.publiable, 8) || '…' || right(c.publiable, 4) end,
        'secrete', case when p_admin and c.secrete_fin is not null then (case c.mode when 'live' then 'live' else 'test' end) || ' …' || c.secrete_fin end,
        'webhook_masque', case when p_admin and c.webhook_fin is not null then 'whsec_…' || c.webhook_fin end,
        'maj_le', case when p_admin then c.maj_le end,
        'maj_par', case when p_admin then c.maj_par end,
        'dernier_test', case when p_admin then c.dernier_test end,
        'dernier_webhook', case when p_admin then c.dernier_webhook end)
    from public.paiement_config c where c.id = 1
$$;

-- ---------------------------------------------------------------- panel admin → Paiements
create function public.pf_admin_paiement(p_session text) returns json
language plpgsql security definer set search_path = '' as $$
begin
    perform public.pf_admin_compte(p_session);
    return public.pf_paiement_masque(true);
end $$;

-- Champ vide ou null = on garde la valeur déjà enregistrée.
create function public.pf_admin_paiement_enregistrer(p_session text, p_publiable text, p_secrete text, p_webhook text) returns json
language plpgsql security definer set search_path = '' as $$
declare
    c public.comptes := public.pf_admin_compte(p_session);
    pub text := nullif(trim(coalesce(p_publiable, '')), '');
    sec text := nullif(trim(coalesce(p_secrete, '')), '');
    wh text := nullif(trim(coalesce(p_webhook, '')), '');
    cfg public.paiement_config;
    mode_pub text;
    mode_sec text;
begin
    if pub is not null and pub !~ '^pk_(test|live)_[A-Za-z0-9]{10,}$' then
        raise exception 'Clé publiable invalide : elle commence par pk_test_ ou pk_live_.';
    end if;
    if sec is not null and sec ~ '^pk_' then
        raise exception 'C''est une clé publiable (pk_…) : la clé secrète commence par rk_ (restreinte, conseillée) ou sk_.';
    end if;
    if sec is not null and sec !~ '^(rk|sk)_(test|live)_[A-Za-z0-9]{10,}$' then
        raise exception 'Clé secrète invalide : elle commence par rk_test_, rk_live_, sk_test_ ou sk_live_.';
    end if;
    if wh is not null and wh !~ '^whsec_[A-Za-z0-9+/=]{10,}$' then
        raise exception 'Secret du webhook invalide : il commence par whsec_.';
    end if;
    select * into cfg from public.paiement_config where id = 1 for update;
    mode_pub := coalesce(substring(coalesce(pub, cfg.publiable) from '^pk_(test|live)_'), null);
    mode_sec := case when sec is not null then substring(sec from '^[rs]k_(test|live)_') else cfg.mode end;
    if mode_pub is not null and mode_sec is not null and mode_pub <> mode_sec then
        raise exception 'Les clés ne sont pas du même mode (test et réel mélangés) : prends les deux dans le même mode Stripe.';
    end if;
    if sec is not null then perform public.pf_vault_ecrire('pf_stripe_secrete', sec); end if;
    if wh is not null then perform public.pf_vault_ecrire('pf_stripe_webhook', wh); end if;
    update public.paiement_config set
        publiable = coalesce(pub, publiable),
        secrete_fin = coalesce(right(sec, 4), secrete_fin),
        webhook_fin = coalesce(right(wh, 4), webhook_fin),
        mode = coalesce(mode_sec, mode_pub, mode),
        -- changer de mode referme la boutique : Eddy la rouvre après avoir testé
        ouvert = case when coalesce(mode_sec, mode_pub, mode) is distinct from mode then false else ouvert end,
        dernier_test = case when sec is not null then null else dernier_test end,
        maj_le = now(), maj_par = c.pseudo
        where id = 1;
    return public.pf_paiement_masque(true);
end $$;

create function public.pf_admin_paiement_effacer(p_session text) returns json
language plpgsql security definer set search_path = '' as $$
declare
    c public.comptes := public.pf_admin_compte(p_session);
begin
    delete from vault.secrets where name in ('pf_stripe_secrete', 'pf_stripe_webhook');
    update public.paiement_config set publiable = null, secrete_fin = null, webhook_fin = null, mode = null, ouvert = false,
        dernier_test = null, maj_le = now(), maj_par = c.pseudo where id = 1;
    return public.pf_paiement_masque(true);
end $$;

create function public.pf_admin_paiement_ouvrir(p_session text, p_ouvert boolean) returns json
language plpgsql security definer set search_path = '' as $$
declare
    c public.comptes := public.pf_admin_compte(p_session);
    cfg public.paiement_config;
begin
    select * into cfg from public.paiement_config where id = 1;
    if p_ouvert and (cfg.secrete_fin is null or cfg.webhook_fin is null) then
        raise exception 'Il manque la clé secrète ou le secret du webhook.';
    end if;
    update public.paiement_config set ouvert = coalesce(p_ouvert, false), maj_le = now(), maj_par = c.pseudo where id = 1;
    return public.pf_paiement_masque(true);
end $$;

-- ---------------------------------------------------------------- site public : peut-on payer ? (rien de secret)
-- p_session = session du SITE (/compte), facultative. « pour_moi » : ce compte peut-il payer maintenant ?
create function public.pf_paiement_etat(p_session text default null) returns json
language plpgsql stable security definer set search_path = '' as $$
declare
    cfg public.paiement_config;
    admin boolean := false;
    pret boolean;
begin
    select * into cfg from public.paiement_config where id = 1;
    if p_session is not null then
        admin := exists (select 1 from public.sessions s join public.admins_site a on a.compte_id = s.compte_id
            where s.jeton_hash = public.pf_hash(p_session) and s.expire_le > now());
    end if;
    pret := cfg.secrete_fin is not null and cfg.webhook_fin is not null;
    return json_build_object('pret', pret, 'mode', cfg.mode, 'ouvert', cfg.ouvert,
        'pour_moi', pret and (admin or (cfg.mode = 'live' and cfg.ouvert)),
        'test', cfg.mode = 'test');
end $$;

-- ---------------------------------------------------------------- fonctions Edge (service_role seulement)
create function public.pf_paiement_secrets() returns json
language sql stable security definer set search_path = '' as $$
    select json_build_object('secrete', public.pf_vault_lire('pf_stripe_secrete'), 'webhook', public.pf_vault_lire('pf_stripe_webhook'),
        'publiable', c.publiable, 'mode', c.mode, 'ouvert', c.ouvert)
    from public.paiement_config c where c.id = 1
$$;

create function public.pf_paiement_noter_test(p_resultat jsonb) returns void
language sql security definer set search_path = '' as $$
    update public.paiement_config set dernier_test = p_resultat || jsonb_build_object('le', now()) where id = 1
$$;

create function public.pf_paiement_noter_webhook() returns void
language sql security definer set search_path = '' as $$
    update public.paiement_config set dernier_webhook = now() where id = 1
$$;

-- Lier la session Stripe (et son mode) à la commande.
drop function if exists public.pf_commande_stripe(uuid, text);
create function public.pf_commande_stripe(p_id uuid, p_stripe text, p_mode text) returns void
language sql security definer set search_path = '' as $$
    update public.commandes set stripe_session = p_stripe, mode = p_mode where id = p_id and statut = 'en_attente'
$$;

-- Paiement reçu (webhook signé). Le montant payé doit être celui de la commande, sinon elle n'est pas livrée (note pour l'admin).
drop function if exists public.pf_commande_payee(text);
create function public.pf_commande_payee(p_stripe text, p_montant int, p_mode text) returns boolean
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
    return true;
end $$;

-- Session Stripe expirée ou paiement différé refusé : la commande est annulée (rien n'est livré).
create function public.pf_commande_annulee(p_stripe text, p_raison text) returns void
language sql security definer set search_path = '' as $$
    update public.commandes set statut = 'annulee', note = p_raison where stripe_session = p_stripe and statut = 'en_attente'
$$;

-- ---------------------------------------------------------------- droits
revoke execute on function public.pf_vault_ecrire(text, text), public.pf_vault_lire(text), public.pf_paiement_masque(boolean),
    public.pf_admin_paiement(text), public.pf_admin_paiement_enregistrer(text, text, text, text), public.pf_admin_paiement_effacer(text),
    public.pf_admin_paiement_ouvrir(text, boolean), public.pf_paiement_etat(text), public.pf_paiement_secrets(),
    public.pf_paiement_noter_test(jsonb), public.pf_paiement_noter_webhook(), public.pf_commande_stripe(uuid, text, text),
    public.pf_commande_payee(text, int, text), public.pf_commande_annulee(text, text)
    from public, anon, authenticated;
grant execute on function public.pf_admin_paiement(text), public.pf_admin_paiement_enregistrer(text, text, text, text),
    public.pf_admin_paiement_effacer(text), public.pf_admin_paiement_ouvrir(text, boolean), public.pf_paiement_etat(text)
    to anon, authenticated;
grant execute on function public.pf_paiement_secrets(), public.pf_paiement_noter_test(jsonb), public.pf_paiement_noter_webhook(),
    public.pf_commande_stripe(uuid, text, text), public.pf_commande_payee(text, int, text), public.pf_commande_annulee(text, text),
    public.pf_paiement_etat(text), public.pf_commande_pour_paiement(text, uuid), public.pf_admin_compte(text), public.pf_admin_moi(text)
    to service_role;
