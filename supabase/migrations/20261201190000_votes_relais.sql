-- 1/12 (Eddy : « fais-le pour ServeursMinecraft.Org ») : ce site ne vérifie les votes que par adresse IP, et derrière playit le
-- serveur Minecraft ne voit pas l'IP des joueurs. Le lien de vote du jeu passe donc par la fonction vote-relais, qui note ici
-- l'IP du joueur au moment du clic (« armé » si elle pouvait encore voter), puis le renvoie sur la page de vote. Le serveur
-- demande ensuite à vote-relais (clé admin) si cette IP a voté : oui → une clé de vote, et la ligne est désarmée.
-- Pas de politique RLS : seule la fonction (rôle service) lit et écrit.
create table if not exists public.votes_relais (
    pseudo text primary key,
    ip text not null,
    arme boolean not null default false,
    clique_le timestamptz not null default now(),
    recompense_le timestamptz
);
alter table public.votes_relais enable row level security;
