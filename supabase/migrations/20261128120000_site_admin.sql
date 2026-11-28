-- Panel admin du site (28/11/2026, lot « admin ») : qui est admin, sessions admin courtes, jeton d'aperçu du nouveau site.
-- Eddy se connecte sur /admin avec son compte PokéFaction (Starless_Kirito). Le rôle est vérifié ICI, jamais dans le navigateur.
-- Aucun mot de passe en dur : le rôle est une ligne de admins_site ; le mot de passe reste celui du compte (bcrypt, pf_connexion).

create table public.admins_site (
    compte_id uuid primary key references public.comptes(id) on delete cascade,
    role text not null default 'admin' check (role in ('fondateur', 'admin')),
    ajoute_le timestamptz not null default now()
);

-- Sessions du panel : séparées des sessions du launcher/site (180 jours), elles durent 12 h.
create table public.sessions_admin (
    jeton_hash text primary key,
    compte_id uuid not null references public.comptes(id) on delete cascade,
    cree_le timestamptz not null default now(),
    expire_le timestamptz not null
);
create index sessions_admin_compte on public.sessions_admin (compte_id);

alter table public.admins_site enable row level security;
alter table public.sessions_admin enable row level security;
revoke all on public.admins_site, public.sessions_admin from anon, authenticated;

-- Eddy = fondateur (son compte existe déjà ; s'il n'existe pas encore, l'ajouter plus tard avec pf_admin_site_ajouter).
insert into public.admins_site (compte_id, role)
    select id, 'fondateur' from public.comptes where lower(pseudo) = 'starless_kirito'
    on conflict (compte_id) do nothing;

-- Secret qui signe le cookie d'aperçu (ne sort jamais de la base ; le changer = déconnecter tous les aperçus).
insert into public.parametres (nom, valeur) values ('apercu_secret', encode(extensions.gen_random_bytes(32), 'hex'))
    on conflict (nom) do nothing;

-- ---------------------------------------------------------------- outils internes
create function public.pf_admin_session_nouvelle(p_compte uuid) returns json
language plpgsql security definer set search_path = '' as $$
declare
    jeton text := public.pf_jeton();
    fin timestamptz := now() + interval '12 hours';
    c public.comptes;
begin
    delete from public.sessions_admin where expire_le < now();
    insert into public.sessions_admin (jeton_hash, compte_id, expire_le) values (public.pf_hash(jeton), p_compte, fin);
    select * into c from public.comptes where id = p_compte;
    return json_build_object('session', jeton, 'pseudo', c.pseudo, 'expire', fin,
        'role', (select role from public.admins_site where compte_id = p_compte));
end $$;

-- Le compte admin derrière une session du panel (sinon erreur). Toutes les fonctions pf_admin_* commencent par là.
create function public.pf_admin_compte(p_session text) returns public.comptes
language plpgsql security definer set search_path = '' as $$
declare
    c public.comptes;
begin
    select co.* into c from public.sessions_admin s
        join public.comptes co on co.id = s.compte_id
        join public.admins_site a on a.compte_id = co.id
        where s.jeton_hash = public.pf_hash(coalesce(p_session, '')) and s.expire_le > now();
    if not found then
        raise exception 'Session du panel expirée ou refusée : reconnecte-toi.';
    end if;
    return c;
end $$;

-- ---------------------------------------------------------------- connexion au panel
create function public.pf_admin_connexion(p_pseudo text, p_mot_de_passe text) returns json
language plpgsql security definer set search_path = '' as $$
declare
    r json := public.pf_connexion(p_pseudo, p_mot_de_passe); -- mêmes règles : 10 essais ratés = 15 min d'attente
    cid uuid;
begin
    if r ->> 'erreur' is not null then return r; end if;
    -- pf_connexion a ouvert une session normale (180 jours) : on la referme, le panel a la sienne
    select compte_id into cid from public.sessions where jeton_hash = public.pf_hash(r ->> 'session');
    delete from public.sessions where jeton_hash = public.pf_hash(r ->> 'session');
    if not exists (select 1 from public.admins_site where compte_id = cid) then
        return json_build_object('erreur', 'Ce compte n''a pas accès au panel.');
    end if;
    return public.pf_admin_session_nouvelle(cid);
end $$;

-- Avec le code donné en jeu par /site (pour un compte sans mot de passe).
create function public.pf_admin_connexion_code(p_code text) returns json
language plpgsql security definer set search_path = '' as $$
declare
    r json := public.pf_code_site_utiliser(p_code);
    cid uuid;
begin
    select compte_id into cid from public.sessions where jeton_hash = public.pf_hash(r ->> 'session');
    delete from public.sessions where jeton_hash = public.pf_hash(r ->> 'session');
    if not exists (select 1 from public.admins_site where compte_id = cid) then
        return json_build_object('erreur', 'Ce compte n''a pas accès au panel.');
    end if;
    return public.pf_admin_session_nouvelle(cid);
end $$;

create function public.pf_admin_moi(p_session text) returns json
language plpgsql security definer set search_path = '' as $$
declare
    c public.comptes := public.pf_admin_compte(p_session);
begin
    return json_build_object('pseudo', c.pseudo,
        'role', (select role from public.admins_site where compte_id = c.id),
        'expire', (select expire_le from public.sessions_admin where jeton_hash = public.pf_hash(p_session)));
end $$;

create function public.pf_admin_deconnexion(p_session text) returns void
language sql security definer set search_path = '' as $$
    delete from public.sessions_admin where jeton_hash = public.pf_hash(coalesce(p_session, ''));
$$;

-- ---------------------------------------------------------------- aperçu du nouveau site (middleware Vercel)
-- Jeton = « pseudo.expiration(epoch s).hmac_sha256(pseudo.expiration) ». Valable 12 h au plus, et jamais plus que la session.
create function public.pf_apercu_jeton(p_session text) returns text
language plpgsql security definer set search_path = '' as $$
declare
    c public.comptes := public.pf_admin_compte(p_session);
    fin bigint := extract(epoch from least(now() + interval '12 hours',
        (select expire_le from public.sessions_admin where jeton_hash = public.pf_hash(p_session))))::bigint;
    corps text := c.pseudo || '.' || fin::text;
begin
    return corps || '.' || encode(extensions.hmac(corps, (select valeur from public.parametres where nom = 'apercu_secret'), 'sha256'), 'hex');
end $$;

-- Appelée par le middleware (clé publique) : signature juste, pas expiré, et le pseudo est TOUJOURS admin.
create function public.pf_apercu_verifier(p_jeton text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
    m text[] := regexp_match(coalesce(p_jeton, ''), '^([A-Za-z0-9_]{3,16})\.(\d{10})\.([0-9a-f]{64})$');
    attendu text;
begin
    if m is null or m[2]::bigint < extract(epoch from now()) then return false; end if;
    attendu := encode(extensions.hmac(m[1] || '.' || m[2], (select valeur from public.parametres where nom = 'apercu_secret'), 'sha256'), 'hex');
    if attendu <> m[3] then return false; end if;
    return exists (select 1 from public.admins_site a join public.comptes c on c.id = a.compte_id where lower(c.pseudo) = lower(m[1]));
end $$;

-- ---------------------------------------------------------------- gérer les admins (clé admin : console du serveur, panel du PC)
create function public.pf_admin_site_ajouter(p_cle text, p_pseudo text, p_role text default 'admin') returns boolean
language plpgsql security definer set search_path = '' as $$
declare
    cid uuid;
begin
    perform public.pf_verifier_admin(p_cle);
    select id into cid from public.comptes where lower(pseudo) = lower(p_pseudo);
    if cid is null then raise exception 'Aucun compte « % ».', p_pseudo; end if;
    insert into public.admins_site (compte_id, role) values (cid, coalesce(p_role, 'admin'))
        on conflict (compte_id) do update set role = excluded.role;
    return true;
end $$;

create function public.pf_admin_site_retirer(p_cle text, p_pseudo text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
    perform public.pf_verifier_admin(p_cle);
    delete from public.admins_site where compte_id = (select id from public.comptes where lower(pseudo) = lower(p_pseudo));
    delete from public.sessions_admin where compte_id = (select id from public.comptes where lower(pseudo) = lower(p_pseudo));
    return found;
end $$;

-- ---------------------------------------------------------------- droits
revoke execute on function public.pf_admin_session_nouvelle(uuid), public.pf_admin_compte(text),
    public.pf_admin_connexion(text, text), public.pf_admin_connexion_code(text), public.pf_admin_moi(text),
    public.pf_admin_deconnexion(text), public.pf_apercu_jeton(text), public.pf_apercu_verifier(text),
    public.pf_admin_site_ajouter(text, text, text), public.pf_admin_site_retirer(text, text)
    from public, anon, authenticated;
grant execute on function public.pf_admin_connexion(text, text), public.pf_admin_connexion_code(text), public.pf_admin_moi(text),
    public.pf_admin_deconnexion(text), public.pf_apercu_jeton(text), public.pf_apercu_verifier(text),
    public.pf_admin_site_ajouter(text, text, text), public.pf_admin_site_retirer(text, text)
    to anon, authenticated;
grant execute on function public.pf_admin_compte(text) to service_role;
