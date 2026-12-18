-- 0003 : comptes utilisateurs, projets et rattachement des sessions GNSS.
-- Additive only: new tables + nullable columns on session_gnss.

create table if not exists utilisateur (
  id                  bigint generated always as identity primary key,
  email               text not null,
  nom                 text not null,
  telephone           text,
  mot_de_passe_hash   text not null,
  role                text not null default 'operateur'
                      check (role in ('admin', 'superviseur', 'operateur')),
  actif               boolean not null default true,
  derniere_connexion  timestamptz,
  cree_le             timestamptz not null default now(),
  modifie_le          timestamptz not null default now()
);
create unique index if not exists utilisateur_email_unique on utilisateur (lower(email));

create table if not exists projet (
  id           bigint generated always as identity primary key,
  code         text not null,
  nom          text not null,
  description  text,
  client       text,
  statut       text not null default 'actif'
               check (statut in ('planifie', 'actif', 'termine', 'archive')),
  srid_sortie  integer not null default 4326,
  date_debut   date,
  date_fin     date,
  cree_par     bigint references utilisateur (id) on delete set null,
  cree_le      timestamptz not null default now(),
  modifie_le   timestamptz not null default now()
);
create unique index if not exists projet_code_unique on projet (lower(code));

create table if not exists projet_membre (
  projet_id       bigint not null references projet (id) on delete cascade,
  utilisateur_id  bigint not null references utilisateur (id) on delete cascade,
  role_projet     text not null default 'operateur'
                  check (role_projet in ('chef', 'operateur')),
  ajoute_le       timestamptz not null default now(),
  primary key (projet_id, utilisateur_id)
);
create index if not exists projet_membre_utilisateur_idx on projet_membre (utilisateur_id);

alter table session_gnss
  add column if not exists projet_id      bigint references projet (id) on delete set null,
  add column if not exists utilisateur_id bigint references utilisateur (id) on delete set null;
create index if not exists session_gnss_projet_idx      on session_gnss (projet_id);
create index if not exists session_gnss_utilisateur_idx on session_gnss (utilisateur_id);
