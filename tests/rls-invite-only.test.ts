/**
 * Database-level access test (CLAUDE.md: data access is enforced in the
 * database, and an anonymous or uninvited request must see nothing).
 *
 * Builds a throwaway database on the local dev Postgres, adds the few pieces
 * Supabase normally provides (roles, auth.jwt(), auth.users, the realtime
 * publication), applies every migration in order, then queries as each role.
 *
 * Needs the local Postgres from the WhatsApp project (127.0.0.1:5433). Set
 * RLS_TEST_DATABASE_URL to use another server. Skipped when none is reachable.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ADMIN_URL =
  process.env.RLS_TEST_DATABASE_URL ?? "postgresql://crm:crm_dev_only@127.0.0.1:5433/postgres";
const DB = "intake_rls_test";
const TABLES = ["enquiries", "contacts", "companies", "claude_calls", "claude_usage", "whatsapp_status"];
const INVITED = "owner@invited.example";
const OUTSIDER = "stranger@uninvited.example";

const STUBS = `
  do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
    if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
  end $$;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text);
  create function auth.jwt() returns jsonb language sql stable as
    $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on all functions in schema auth to anon, authenticated;
  create publication supabase_realtime;
  insert into auth.users (email) values ('${INVITED}');
`;

// Supabase grants table access to these roles by default; RLS is the lock.
const GRANTS = `
  grant usage on schema public to anon, authenticated, service_role;
  grant all on all tables in schema public to anon, authenticated, service_role;
`;

let reachable = false;
let db: pg.Client;

async function asRole(role: "anon" | "authenticated" | "wa_ingest", email: string | null, sql: string) {
  await db.query("begin");
  try {
    await db.query(`set local role ${role}`);
    const claims = email ? JSON.stringify({ role, email }) : "";
    await db.query("select set_config('request.jwt.claims', $1, true)", [claims]);
    return await db.query(sql);
  } finally {
    await db.query("rollback");
  }
}

beforeAll(async () => {
  const admin = new pg.Client({ connectionString: ADMIN_URL, connectionTimeoutMillis: 2000 });
  try {
    await admin.connect();
  } catch {
    return; // no local Postgres: tests below skip
  }
  reachable = true;
  await admin.query(`drop database if exists ${DB}`);
  await admin.query(`create database ${DB}`);
  await admin.end();

  const url = new URL(ADMIN_URL);
  url.pathname = `/${DB}`;
  db = new pg.Client({ connectionString: url.toString() });
  await db.connect();
  await db.query(STUBS);

  const dir = path.join(__dirname, "..", "supabase", "migrations");
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    if (file.startsWith("0015")) await db.query(GRANTS);
    await db.query(readFileSync(path.join(dir, file), "utf8"));
  }
  await db.query(GRANTS);

  // One row in every table, written as the owner (bypasses RLS).
  await db.query(`
    insert into public.companies (domain) values ('acme.example');
    insert into public.contacts (email, name) values ('lead@acme.example', 'Lead');
    insert into public.enquiries (sender_email, subject, body_plain) values ('lead@acme.example', 'Hi', 'Hello');
    insert into public.claude_calls (purpose, model, input_tokens, output_tokens, cost_usd)
      values ('test', 'test', 1, 1, 0);
    insert into public.claude_usage (day, calls) values (current_date, 1);
  `);
}, 60_000);

afterAll(async () => {
  if (!reachable) return;
  await db.end();
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`drop database if exists ${DB}`);
  await admin.end();
});

describe("WhatsApp ingest login (wa_ingest)", () => {
  it("can add and update leads and messages", async ({ skip }) => {
    if (!reachable) skip();
    const res = await asRole("wa_ingest", null, `
      with c as (insert into public.contacts (phone, name) values ('+6590000001', 'New') returning id)
      insert into public.enquiries (contact_id, channel, sender_phone, body_plain, message_id)
      select id, 'whatsapp', '+6590000001', 'hi', 'whatsapp:test-1' from c returning id`);
    expect(res.rowCount).toBe(1);
    const upd = await asRole("wa_ingest", null, "update public.whatsapp_status set status = 'connected' returning id");
    expect(upd.rowCount).toBe(1);
  });

  it("cannot delete anything", async ({ skip }) => {
    if (!reachable) skip();
    for (const t of ["contacts", "enquiries", "whatsapp_status"]) {
      await expect(asRole("wa_ingest", null, `delete from public.${t}`)).rejects.toThrow(/permission denied/);
    }
  });

  it("cannot read companies, AI logs or the invite list", async ({ skip }) => {
    if (!reachable) skip();
    for (const t of ["companies", "claude_calls", "claude_usage", "app_users"]) {
      await expect(asRole("wa_ingest", null, `select * from public.${t}`)).rejects.toThrow(/permission denied/);
    }
  });

  it("browser roles cannot reach the wa schema", async ({ skip }) => {
    if (!reachable) skip();
    await db.query("create table if not exists wa.probe (x int); insert into wa.probe values (1)");
    for (const role of ["anon", "authenticated"] as const) {
      await expect(asRole(role, INVITED, "select * from wa.probe")).rejects.toThrow(/permission denied/);
    }
  });
});

describe("invite-only database access", () => {
  it("existing accounts were invited by the migration", async ({ skip }) => {
    if (!reachable) skip();
    const { rows } = await db.query("select email from public.app_users");
    expect(rows.map((r) => r.email)).toEqual([INVITED]);
  });

  for (const table of TABLES) {
    it(`${table}: anonymous sees nothing`, async ({ skip }) => {
      if (!reachable) skip();
      const { rows } = await asRole("anon", null, `select * from public.${table}`);
      expect(rows).toHaveLength(0);
    });

    it(`${table}: logged in but not invited sees nothing`, async ({ skip }) => {
      if (!reachable) skip();
      const { rows } = await asRole("authenticated", OUTSIDER, `select * from public.${table}`);
      expect(rows).toHaveLength(0);
    });

    it(`${table}: invited user sees rows`, async ({ skip }) => {
      if (!reachable) skip();
      const { rows } = await asRole("authenticated", INVITED, `select * from public.${table}`);
      expect(rows.length).toBeGreaterThan(0);
    });
  }

  it("uninvited user cannot change a lead", async ({ skip }) => {
    if (!reachable) skip();
    const res = await asRole(
      "authenticated",
      OUTSIDER,
      "update public.contacts set remarks = 'hacked' returning id",
    );
    expect(res.rowCount).toBe(0);
  });

  it("the invite list itself is hidden, even from invited users", async ({ skip }) => {
    if (!reachable) skip();
    const anon = await asRole("anon", null, "select * from public.app_users");
    const invited = await asRole("authenticated", INVITED, "select * from public.app_users");
    expect(anon.rows).toHaveLength(0);
    expect(invited.rows).toHaveLength(0);
  });

  it("is_invited() answers per user", async ({ skip }) => {
    if (!reachable) skip();
    const yes = await asRole("authenticated", INVITED.toUpperCase(), "select public.is_invited() v");
    const no = await asRole("authenticated", OUTSIDER, "select public.is_invited() v");
    const anon = await asRole("anon", null, "select public.is_invited() v");
    expect([yes.rows[0].v, no.rows[0].v, anon.rows[0].v]).toEqual([true, false, false]);
  });

  it("browser roles can no longer call the spend-cap functions", async ({ skip }) => {
    if (!reachable) skip();
    await expect(
      asRole("authenticated", INVITED, "select public.claim_claude_call(25)"),
    ).rejects.toThrow(/permission denied/);
    await expect(asRole("anon", null, "select public.claim_claude_call(25)")).rejects.toThrow(
      /permission denied/,
    );
  });
});
