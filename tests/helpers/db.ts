import { PGlite, type Transaction } from '@electric-sql/pglite';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const MIGRATIONS = path.join(process.cwd(), 'supabase/migrations');

/**
 * A new in-memory Postgres with the parts of Supabase the migrations rely on (the anon, authenticated
 * and service_role roles, auth.identities and auth.uid()), then every migration in supabase/migrations
 * run in order, as in the SQL Editor.
 */
export async function freshDb() {
  const db = new PGlite({ extensions: { citext } });
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    grant usage on schema auth to anon, authenticated, service_role;
    create table auth.identities (user_id uuid, provider text, identity_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema public to anon, authenticated, service_role;
  `);
  for (const f of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(path.join(MIGRATIONS, f), 'utf8'));
  }
  return db;
}

export type Role = 'anon' | 'authenticated' | 'service_role';

/** Run `work` as an API role, as PostgREST would. `user` is the signed-in user's id (auth.uid()). */
export async function as<T>(db: PGlite, role: Role, work: (tx: Transaction) => Promise<T>, user?: string): Promise<T> {
  return db.transaction(async (tx) => {
    if (user) await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user]);
    await tx.exec(`set local role ${role}`);
    return work(tx);
  });
}

/** Run a statement as a role; resolves to the Postgres error message, or null if it was allowed. */
export async function deniedAs(db: PGlite, role: Role, sql: string, params: unknown[] = []) {
  try {
    await as(db, role, (tx) => tx.query(sql, params));
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

/** Make a signed-in executive (a Google identity whose email is in public.executives); returns their user id. */
export async function makeExecutive(db: PGlite, email = 'exec@example.com') {
  const id = crypto.randomUUID();
  await db.query(`insert into public.executives (email) values ($1) on conflict do nothing`, [email]);
  await db.query(`insert into auth.identities (user_id, provider, identity_data) values ($1, 'google', $2)`, [id, JSON.stringify({ email })]);
  return id;
}

/** Wait for work handed to Next's after() (stubbed in tests/run.mjs) to finish. */
export async function afterTasks() {
  const g = globalThis as { __afterTasks?: Promise<unknown>[] };
  while (g.__afterTasks?.length) await Promise.all(g.__afterTasks.splice(0));
}
