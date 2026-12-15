import type { PGlite } from '@electric-sql/pglite';
import type { SupabaseClient } from '@supabase/supabase-js';
import { as, type Role } from './db';

/**
 * A small stand-in for supabase-js, run against PGlite. It covers the query-builder calls the app's
 * server code makes (from/select/insert/upsert/update/delete, eq/neq/in/is/not/or, order/range/limit,
 * maybeSingle/single, count) and rpc(). By default it runs as the table owner, like the secret key;
 * pass { role, user } to run as an API role so RLS and grants apply.
 *
 * It also records every request it was asked to make (`requests`), with the parts supabase-js would put
 * in the URL, so tests can check that no email address ends up in a query string.
 */
export function fakeSupabase(db: PGlite, opts: { role?: Role; user?: string } = {}) {
  const requests: { url: string; body: unknown }[] = [];
  const client = {
    requests,
    from: (table: string) => new Query(db, opts, requests, { table }),
    rpc: (fn: string, args: Record<string, unknown> = {}, o: { count?: string; head?: boolean } = {}) => {
      const q = new Query(db, opts, requests, { fn, args });
      q.count = o.count ?? null;
      q.head = !!o.head;
      return q;
    },
  };
  return client as unknown as SupabaseClient & { requests: typeof requests };
}

const ident = (c: string) => c.split('.').map((p) => `"${p}"`).join('.');

class Query {
  op: 'select' | 'insert' | 'update' | 'remove' = 'select';
  cols = '*';
  where: string[] = [];
  urlParts: string[] = [];
  params: unknown[] = [];
  orders: string[] = [];
  lim: number | null = null;
  off: number | null = null;
  wantRows: string | false = false;
  one: 'maybe' | 'single' | null = null;
  head = false;
  count: string | null = null;
  rows: Record<string, unknown>[] = [];
  conflict: { onConflict?: string; ignoreDuplicates?: boolean } | null = null;
  patch: Record<string, unknown> = {};

  constructor(
    private db: PGlite,
    private opts: { role?: Role; user?: string },
    private log: { url: string; body: unknown }[],
    private target: { table?: string; fn?: string; args?: Record<string, unknown> },
  ) {}

  private p(v: unknown) {
    this.params.push(v);
    return `$${this.params.length}`;
  }
  private url(part: string) {
    this.urlParts.push(part);
    return this;
  }

  select(cols = '*', o: { head?: boolean; count?: string } = {}) {
    if (this.op === 'select') this.cols = cols;
    else this.wantRows = cols;
    if (o.head) this.head = true;
    if (o.count) this.count = o.count;
    return this.url(`select=${cols}`);
  }
  insert(rows: any) { this.op = 'insert'; this.rows = Array.isArray(rows) ? rows : [rows]; return this; }
  upsert(rows: any, o: { onConflict?: string; ignoreDuplicates?: boolean } = {}) {
    this.op = 'insert'; this.rows = Array.isArray(rows) ? rows : [rows]; this.conflict = o;
    return this.url(`on_conflict=${o.onConflict ?? ''}`);
  }
  update(patch: Record<string, unknown>) { this.op = 'update'; this.patch = patch; return this; }
  delete() { this.op = 'remove'; return this; }

  eq(c: string, v: unknown) { this.where.push(`${ident(c)} = ${this.p(v)}`); return this.url(`${c}=eq.${v}`); }
  neq(c: string, v: unknown) { this.where.push(`${ident(c)} <> ${this.p(v)}`); return this.url(`${c}=neq.${v}`); }
  lte(c: string, v: unknown) { this.where.push(`${ident(c)} <= ${this.p(v)}`); return this.url(`${c}=lte.${v}`); }
  gte(c: string, v: unknown) { this.where.push(`${ident(c)} >= ${this.p(v)}`); return this.url(`${c}=gte.${v}`); }
  lt(c: string, v: unknown) { this.where.push(`${ident(c)} < ${this.p(v)}`); return this.url(`${c}=lt.${v}`); }
  gt(c: string, v: unknown) { this.where.push(`${ident(c)} > ${this.p(v)}`); return this.url(`${c}=gt.${v}`); }
  in(c: string, arr: unknown[]) {
    this.where.push(`${ident(c)}::text = any(${this.p(arr.map(String))}::text[])`);
    return this.url(`${c}=in.(${arr.join(',')})`);
  }
  is(c: string, v: boolean | null) { this.where.push(`${ident(c)} is ${v === null ? 'null' : v ? 'true' : 'false'}`); return this.url(`${c}=is.${v}`); }
  not(c: string, op: string, v: unknown) {
    if (op !== 'is' || v !== null) throw new Error('fake supabase: only not(col, "is", null)');
    this.where.push(`${ident(c)} is not null`);
    return this.url(`${c}=not.is.null`);
  }
  /** PostgREST's or=(…) syntax: a.eq.x,and(b.eq.y,c.is.null), with eq/neq/lt/gt/is/ilike. */
  or(expr: string) {
    this.where.push(`(${this.logic(expr, 'or')})`);
    return this.url(`or=(${expr})`);
  }
  private logic(expr: string, joiner: 'and' | 'or'): string {
    const parts: string[] = [];
    let depth = 0, start = 0;
    for (let i = 0; i <= expr.length; i++) {
      const ch = expr[i];
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      else if ((ch === ',' && depth === 0) || i === expr.length) { parts.push(expr.slice(start, i)); start = i + 1; }
    }
    return parts.map((part) => {
      const nested = /^(and|or)\((.*)\)$/.exec(part);
      if (nested) return `(${this.logic(nested[2], nested[1] as 'and' | 'or')})`;
      const [, col, op, val] = /^([^.]+)\.(eq|neq|lt|gt|is|ilike)\.(.*)$/.exec(part) ?? [];
      if (!col) throw new Error(`fake supabase: can't read or() part ${part}`);
      if (op === 'is') return `${ident(col)} is ${val}`;
      const sqlOp = { eq: '=', neq: '<>', lt: '<', gt: '>', ilike: 'ilike' }[op]!;
      return `${ident(col)}${op === 'ilike' ? '::text' : ''} ${sqlOp} ${this.p(op === 'ilike' ? val.replace(/\*/g, '%') : val === 'true' ? true : val === 'false' ? false : val)}`;
    }).join(` ${joiner} `);
  }
  order(c: string, o: { ascending?: boolean; nullsFirst?: boolean } = {}) {
    this.orders.push(`${ident(c)} ${o.ascending === false ? 'desc' : 'asc'}${o.nullsFirst === false ? ' nulls last' : o.nullsFirst ? ' nulls first' : ''}`);
    return this.url(`order=${c}`);
  }
  range(a: number, b: number) { this.off = a; this.lim = b - a + 1; return this; }
  limit(n: number) { this.lim = n; return this.url(`limit=${n}`); }
  maybeSingle() { this.one = 'maybe'; return this; }
  single() { this.one = 'single'; return this; }

  private colsSql(c: string) {
    if (c === '*' || !c) return '*';
    if (/[()]/.test(c)) throw new Error(`fake supabase: embedded selects aren't supported (${c})`);
    return c.split(',').map((x) => ident(x.trim())).join(', ');
  }

  async run() {
    const run = <T>(work: (q: PGlite | import('@electric-sql/pglite').Transaction) => Promise<T>) =>
      this.opts.role ? as(this.db, this.opts.role, work, this.opts.user) : work(this.db);
    const { table, fn, args } = this.target;
    const W = this.where.length ? ` where ${this.where.join(' and ')}` : '';
    const ret = this.wantRows ? this.colsSql(this.wantRows) : '*';
    let sql: string;
    let scalar = false;

    if (fn) {
      const argSql = Object.entries(args ?? {}).map(([k, v]) => `${k} => ${this.p(v)}`).join(', ');
      const { rows: [info] } = await this.db.query<{ proretset: boolean; typtype: string; typname: string }>(
        `select p.proretset, t.typtype, t.typname from pg_proc p join pg_type t on t.oid = p.prorettype
         join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = $1 limit 1`, [fn]);
      if (!info) return { data: null, error: { message: `Could not find the function public.${fn}`, code: 'PGRST202' } };
      this.log.push({ url: `/rpc/${fn}?${this.urlParts.join('&')}`, body: args });
      scalar = !info.proretset && info.typtype !== 'c';
      const src = `public.${ident(fn)}(${argSql})`;
      sql = scalar
        ? `select ${src} as v`
        : `select ${this.colsSql(this.cols)} from ${src} as r${W}${this.orders.length ? ` order by ${this.orders.join(', ')}` : ''}${this.lim != null ? ` limit ${this.lim}` : ''}${this.off ? ` offset ${this.off}` : ''}`;
      if (this.head && !scalar) sql = `select count(*)::int as n from ${src} as r${W}`;
    } else {
      this.log.push({ url: `/${table}?${this.urlParts.join('&')}`, body: this.op === 'insert' ? this.rows : this.op === 'update' ? this.patch : null });
      const T = `public.${ident(table!)}`;
      if (this.op === 'select') {
        sql = this.head
          ? `select count(*)::int as n from ${T}${W}`
          : `select ${this.colsSql(this.cols)} from ${T}${W}${this.orders.length ? ` order by ${this.orders.join(', ')}` : ''}${this.lim != null ? ` limit ${this.lim}` : ''}${this.off ? ` offset ${this.off}` : ''}`;
      } else if (this.op === 'insert') {
        const keys = [...new Set(this.rows.flatMap((r) => Object.keys(r)))];
        // Like PostgREST: in a bulk insert the columns are every key of every row, and a row without one of
        // them gets NULL there, not the column's default (supabase-js sends ?columns=…). One row: defaults.
        const missing = this.rows.length > 1 ? 'null' : 'default';
        const vals = this.rows.map((r) => `(${keys.map((k) => (r[k] === undefined ? missing : this.p(r[k]))).join(', ')})`).join(', ');
        const conflict = this.conflict ? ` on conflict (${this.conflict.onConflict}) do nothing` : '';
        sql = `insert into ${T} (${keys.map(ident).join(', ')}) values ${vals}${conflict} returning ${ret}`;
      } else if (this.op === 'update') {
        const sets = Object.entries(this.patch).map(([k, v]) => `${ident(k)} = ${this.p(v)}`).join(', ');
        sql = `update ${T} set ${sets}${W} returning ${ret}`;
      } else {
        sql = `delete from ${T}${W} returning ${ret}`;
      }
    }

    try {
      const r = await run((q) => q.query<Record<string, any>>(sql, this.params));
      if (scalar) return { data: r.rows[0]?.v ?? null, error: null };
      if (this.head) return { data: null, count: r.rows[0].n, error: null };
      const rows = r.rows;
      const data = this.op !== 'select' && !this.wantRows ? null : rows;
      if (this.one) {
        if (rows.length > 1 || (this.one === 'single' && !rows.length)) return { data: null, error: { message: 'not exactly one row', code: 'PGRST116' } };
        return { data: rows[0] ?? null, error: null };
      }
      return { data, error: null, count: this.count ? rows.length : null };
    } catch (e) {
      const err = e as Error & { code?: string };
      return { data: null, error: { message: err.message, code: err.code } };
    }
  }

  then<A, B>(res: (v: any) => A, rej?: (e: unknown) => B) {
    return this.run().then(res, rej);
  }
}
