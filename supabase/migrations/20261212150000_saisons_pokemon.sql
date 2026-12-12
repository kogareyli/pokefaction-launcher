-- Saisons de Pokémon (12/12/2026, Eddy : « dans le launcher je veux que dans le Profil tu mettes les saisons, bêta, etc. » ;
-- « chaque saison, ça enregistre tes Pokémon de fin de saison les plus utilisés »).
--
-- Le serveur Minecraft (SaisonsPokemon.java du mod) envoie, pour chaque joueur et chaque saison, ses 6 Pokémon les plus
-- utilisés : la saison en cours (provisoire, toutes les 5 minutes et à la déconnexion) et les saisons finies (la photo de fin de
-- saison, envoyée pour tous les joueurs au changement de saison). Le launcher les lit avec pf_mon_profil (nouvelle clé « saisons »).
--
-- La Bêta est reprise des profils déjà enregistrés : l'équipe que le serveur a envoyée pendant la bêta (profilsLauncher est coupé
-- sur le vrai serveur depuis, les lignes datent toutes du 22/11 au plus tard). À APPLIQUER AVANT de remettre profilsLauncher à
-- true : chaque connexion écrase la ligne du joueur dans « profils » (son équipe de la bêta serait perdue).

create table public.profils_saisons (
    pseudo_min text not null,             -- pseudo en minuscules (comme profils)
    saison text not null,                 -- « beta », « s1 », « s2 »…
    ordre int not null default 0,         -- ordre d'affichage : beta 0, s1 1, s2 2…
    donnees jsonb not null,               -- { id, nom, ordre, enCours, debut, fin, mesure, top: [...] } (voir le mod)
    maj_le timestamptz not null default now(),
    primary key (pseudo_min, saison)
);

alter table public.profils_saisons enable row level security;
revoke all on public.profils_saisons from anon, authenticated;

-- ---------------------------------------------------------------- reprise de la Bêta (équipes des profils de la bêta)
insert into public.profils_saisons (pseudo_min, saison, ordre, donnees, maj_le)
select p.pseudo_min, 'beta', 0,
       jsonb_build_object(
           'id', 'beta', 'nom', 'Bêta', 'ordre', 0, 'enCours', false,
           'fin', '2026-11-22T20:00:00+01:00', 'mesure', 'equipe', 'source', 'profil',
           'maj', to_char(p.maj_le at time zone 'Europe/Paris', 'YYYY-MM-DD"T"HH24:MI:SS') || '+01:00',
           'top', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                           'rang', t.n,
                           'nom', t.e->>'nom',
                           'dex', case when (t.e->>'dex') ~ '^\d{1,5}$' then (t.e->>'dex')::int end,
                           'niveau', case when (t.e->>'niveau') ~ '^\d{1,3}$' then (t.e->>'niveau')::int end,
                           'chromatique', coalesce(t.e->>'shiny' = 'true', false)
                       )) order by t.n), '[]'::jsonb)
                   from jsonb_array_elements(p.donnees->'equipe') with ordinality as t(e, n)
                   where t.n <= 6 and jsonb_typeof(t.e) = 'object')),
       p.maj_le
from public.profils p
where p.maj_le < timestamptz '2026-11-23 00:00:00+01'
  and jsonb_typeof(p.donnees->'equipe') = 'array'
  and jsonb_array_length(p.donnees->'equipe') > 0
on conflict (pseudo_min, saison) do nothing;

-- ---------------------------------------------------------------- serveur Minecraft (clé admin)
-- p_saisons : [{ "pseudo": "...", "saison": "s1", "donnees": { ... } }, ...]
-- La Bêta reprise ci-dessus n'est jamais remplacée (le serveur n'ajoute une Bêta que pour un joueur qui n'en a pas).
create function public.pf_saisons_maj(p_cle text, p_saisons jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare
    s jsonb;
    v_saison text;
    v_ordre int;
    n int := 0;
begin
    perform public.pf_verifier_admin(p_cle);
    if jsonb_typeof(p_saisons) <> 'array' then
        raise exception 'Liste de saisons attendue.';
    end if;
    for s in select * from jsonb_array_elements(p_saisons) limit 1000 loop
        v_saison := lower(s->>'saison');
        if (s->>'pseudo') is null or (s->>'pseudo') !~ '^[A-Za-z0-9_]{3,16}$'
           or v_saison is null or v_saison !~ '^[a-z0-9_+-]{1,32}$'
           or jsonb_typeof(s->'donnees') is distinct from 'object'
           or length((s->'donnees')::text) > 20000 then
            continue;
        end if;
        v_ordre := case when (s->'donnees'->>'ordre') ~ '^\d{1,6}$' then (s->'donnees'->>'ordre')::int else 0 end;
        if v_saison = 'beta' then
            insert into public.profils_saisons (pseudo_min, saison, ordre, donnees)
                values (lower(s->>'pseudo'), v_saison, v_ordre, s->'donnees')
                on conflict (pseudo_min, saison) do nothing;
        else
            insert into public.profils_saisons (pseudo_min, saison, ordre, donnees, maj_le)
                values (lower(s->>'pseudo'), v_saison, v_ordre, s->'donnees', now())
                on conflict (pseudo_min, saison) do update set ordre = excluded.ordre, donnees = excluded.donnees, maj_le = now();
        end if;
        n := n + 1;
    end loop;
    return n;
end $$;

-- ---------------------------------------------------------------- launcher (session du compte) : + « saisons »
create or replace function public.pf_mon_profil(p_session text) returns json
language plpgsql security definer set search_path = '' as $$
declare
    c public.comptes;
    pr public.profils;
    v_saisons json;
begin
    c := public.pf_session_compte(p_session);
    select coalesce(json_agg(s.donnees order by s.ordre, s.saison), '[]'::json) into v_saisons
        from public.profils_saisons s where s.pseudo_min = lower(c.pseudo);
    select * into pr from public.profils where pseudo_min = lower(c.pseudo);
    if not found then
        return json_build_object('pseudo', c.pseudo, 'aucun', true, 'saisons', v_saisons);
    end if;
    return json_build_object('pseudo', pr.pseudo, 'donnees', pr.donnees, 'maj_le', pr.maj_le, 'saisons', v_saisons);
end $$;

-- ---------------------------------------------------------------- droits (comme les autres fonctions pf_*)
revoke execute on function public.pf_saisons_maj(text, jsonb) from public, anon, authenticated;
grant execute on function public.pf_saisons_maj(text, jsonb) to anon, authenticated;
revoke execute on function public.pf_mon_profil(text) from public;
grant execute on function public.pf_mon_profil(text) to anon, authenticated;
