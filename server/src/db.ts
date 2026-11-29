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
  id           integer primary key autoincrement,
  idx          integer unique not null,
  capacity     integer not null default 50,
  status       text not null default 'open' check (status in ('open','completed')),
  completed_at text,
  blessing_text text,
  created_at   text not null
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
  visitor_hash text not null,          -- hash(salt + ip + session), no plaintext
  ring_date    text not null,          -- 'YYYY-MM-DD' in DAY_TZ
  created_at   text not null,
  unique (plaque_id, visitor_hash, ring_date)
);
create index if not exists idx_bell_plaque_date on bell_ring (plaque_id, ring_date);
create index if not exists idx_bell_visitor_date on bell_ring (visitor_hash, ring_date);
`;

export function openDb(path: string): DB {
  const db = new Database(path);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);
  migrate(db);
  ensureFirstTorii(db);
  return db;
}

/**
 * Bring a pre-V2 database up to the current shape (new DBs are already v2 via
 * SCHEMA). Idempotent: each step checks the live schema before changing it.
 *   - torii: add status / completed_at / blessing_text columns
 *   - plaque: widen the status CHECK to allow 'removed' AND add the coat column
 *     (both need a table rebuild — SQLite can't alter a CHECK in place)
 */
export function migrate(db: DB): void {
  const toriiCols = (db.prepare("pragma table_info(torii)").all() as {
    name: string;
  }[]).map((c) => c.name);
  if (!toriiCols.includes("status")) {
    db.exec(
      "alter table torii add column status text not null default 'open' check (status in ('open','completed'))"
    );
  }
  if (!toriiCols.includes("completed_at")) {
    db.exec("alter table torii add column completed_at text");
  }
  if (!toriiCols.includes("blessing_text")) {
    db.exec("alter table torii add column blessing_text text");
  }

  const plaqueCols = (db.prepare("pragma table_info(plaque)").all() as {
    name: string;
  }[]).map((c) => c.name);
  const hasCoat = plaqueCols.includes("coat");
  const plaqueSql = (
    db
      .prepare("select sql from sqlite_master where type='table' and name='plaque'")
      .get() as { sql: string } | undefined
  )?.sql;
  const hasRemoved = !!plaqueSql && plaqueSql.includes("'removed'");
  if (!hasCoat || !hasRemoved) {
    rebuildPlaqueTable(db, hasCoat);
  }
}

/**
 * Recreate the plaque table with the current schema (status incl. 'removed',
 * coat column), copying all rows. Existing rows without a coat become 'unknown'.
 */
function rebuildPlaqueTable(db: DB, hasCoat: boolean): void {
  const coatSelect = hasCoat ? "coat" : "'unknown'";
  db.pragma("foreign_keys = OFF");
  db.exec(`
    begin;
    create table plaque_new (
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
    insert into plaque_new
      (id, torii_id, slot, pet_name, owner_name, pet_status, coat, delete_hash, ip_hash, status, created_at)
      select id, torii_id, slot, pet_name, owner_name, pet_status, ${coatSelect}, delete_hash, ip_hash, status, created_at
      from plaque;
    drop table plaque;
    alter table plaque_new rename to plaque;
    create index if not exists idx_plaque_torii on plaque(torii_id);
    create index if not exists idx_plaque_ip on plaque(ip_hash);
    commit;
  `);
  db.pragma("foreign_keys = ON");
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

// The calendar day used for "once per day" logic, in a fixed timezone so it
// doesn't depend on the server's local time. Configurable via DAY_TZ.
const DAY_TZ = process.env.DAY_TZ ?? "Asia/Shanghai";

/** 'YYYY-MM-DD' for `d` in DAY_TZ (offsetDays shifts by whole days). */
export function dayStr(offsetDays = 0, d = new Date()): string {
  const shifted = new Date(d.getTime() + offsetDays * 86400000);
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone: DAY_TZ }).format(shifted);
}
