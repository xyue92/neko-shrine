import Database from "better-sqlite3";

export type DB = Database.Database;

/**
 * Schema mirrors the spec's Postgres tables, adapted for SQLite:
 *   serial       → integer primary key autoincrement
 *   uuid default → text (app-generated via crypto.randomUUID)
 *   timestamptz  → text ISO-8601 (stored by the app)
 * The important invariant — unique(torii_id, slot) — is preserved and is what
 * makes slot allocation safe under concurrency (see allocate.ts).
 */
const SCHEMA = `
create table if not exists torii (
  id         integer primary key autoincrement,
  idx        integer unique not null,
  capacity   integer not null default 50,
  created_at text not null
);

create table if not exists plaque (
  id          text primary key,
  torii_id    integer not null references torii(id),
  slot        integer not null check (slot between 0 and 49),
  pet_name    text not null,
  owner_name  text not null,
  pet_status  text not null check (pet_status in ('with_me','passed')),
  delete_hash text not null,
  ip_hash     text not null,
  status      text not null default 'visible' check (status in ('visible','hidden')),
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
`;

export function openDb(path: string): DB {
  const db = new Database(path);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);
  ensureFirstTorii(db);
  return db;
}

/** Guarantee torii #1 exists so the first submission has somewhere to land. */
export function ensureFirstTorii(db: DB): void {
  const row = db.prepare("select count(*) as c from torii").get() as {
    c: number;
  };
  if (row.c === 0) {
    db.prepare(
      "insert into torii (idx, capacity, created_at) values (1, 50, ?)"
    ).run(nowIso());
  }
}

export function nowIso(): string {
  return new Date().toISOString();
}
