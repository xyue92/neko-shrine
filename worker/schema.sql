-- D1 schema for 猫の神社. Apply with:
--   wrangler d1 execute neko --local  --file=schema.sql   (local dev)
--   wrangler d1 execute neko --remote --file=schema.sql   (production)

create table if not exists torii (
  id            integer primary key autoincrement,
  idx           integer unique not null,
  capacity      integer not null default 50,
  status        text not null default 'open' check (status in ('open','completed')),
  completed_at  text,
  blessing_text text,
  created_at    text not null
);

create table if not exists plaque (
  id          text primary key,
  torii_id    integer not null references torii(id),
  slot        integer not null check (slot between 0 and 49),
  pet_name    text not null,
  owner_name  text not null,
  pet_status  text not null check (pet_status in ('with_me','passed')),
  coat        text not null default 'unknown' check (coat in ('unknown','orange','black','white','cow','calico','tabby','gray','point')),
  delete_hash text not null,
  ip_hash     text not null,
  status      text not null default 'visible' check (status in ('visible','hidden','removed')),
  created_at  text not null,
  unique (torii_id, slot)
);
create index if not exists idx_plaque_torii on plaque(torii_id);
create index if not exists idx_plaque_ip on plaque(ip_hash);

create table if not exists report (
  id         integer primary key autoincrement,
  plaque_id  text not null references plaque(id),
  reason     text,
  created_at text not null
);

create table if not exists event (
  id         integer primary key autoincrement,
  name       text not null,
  session_id text not null,
  created_at text not null
);

create table if not exists bell_ring (
  id           integer primary key autoincrement,
  plaque_id    text not null references plaque(id),
  visitor_hash text not null,
  ring_date    text not null,
  created_at   text not null,
  unique (plaque_id, visitor_hash, ring_date)
);
create index if not exists idx_bell_plaque_date on bell_ring (plaque_id, ring_date);
create index if not exists idx_bell_visitor_date on bell_ring (visitor_hash, ring_date);

-- Make sure the first torii exists.
insert or ignore into torii (idx, capacity, status, created_at)
  values (1, 50, 'open', datetime('now'));
