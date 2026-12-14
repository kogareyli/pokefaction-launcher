-- 14/12/2026 (Eddy : « on peut encore payer, bloque bien ») : boutique fermée = fermée pour TOUT LE MONDE, admins compris.
-- Avant, un admin pouvait encore payer quand paiement_config.ouvert = false. Appliquée en direct le 14/12.
create or replace function public.pf_paiement_etat(p_session text default null) returns json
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
        'pour_moi', pret and cfg.ouvert and (admin or cfg.mode = 'live'),
        'test', cfg.mode = 'test');
end $$;
