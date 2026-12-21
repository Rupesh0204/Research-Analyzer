// Local PostgreSQL checks. No URLs or account credentials.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { PGlite } = require('@electric-sql/pglite')

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8')
const migration = read('supabase/workspace.sql')
const check = read('supabase/workspace_check.sql')
const fixture = read('test-documents/workspace.sql')
const schema = read('supabase/SUPABASE_SETUP.sql')

async function rehearse() {
  // Billing and workspace fixtures each create their own roles and base tables.
  const billing = new PGlite()
  try {
    const sql = read('test-documents/monthly-billing.sql')
    await billing.exec(sql.replace(/^\\ir \.\.\/supabase\/(\w+\.sql)\r?$/gm, (_, name) => read('supabase/' + name)))
    console.log('Passed subscription, credit rollover, permissions and legacy payment checks.')
  } finally {
    await billing.close()
  }

  const db = new PGlite()
  try {
    await db.exec(fixture.replace(/^\\ir \.\.\/supabase\/workspace\.sql\r?$/gm, () => migration))
    console.log('Passed existing import, permissions, limits, retries and deletion checks.')
  } finally {
    await db.close()
  }

  // A second empty database uses the actual three table definitions from setup.
  const copy = new PGlite()
  const state = async () => (await copy.query(check)).rows[0]
  const snapshot = async () => (await copy.query(
    "select (select jsonb_agg(to_jsonb(p) order by id) from profiles p) as accounts, " +
    "(select jsonb_agg(to_jsonb(d) - 'chat_id' order by id) from documents d) as files, " +
    "(select jsonb_agg(to_jsonb(q) - 'chat_id' order by id) from research_queries q) as answers"
  )).rows[0]
  async function expectStop(sql, reason) {
    await copy.exec(sql)
    assert.equal((await state()).workspace_state, 'review_required')
    await assert.rejects(copy.exec(migration), reason)
    await copy.exec('rollback')
    assert.equal((await state()).workspace_state, 'review_required')
  }
  try {
    await copy.exec(fixture.slice(0, fixture.indexOf('create table profiles')))
    await copy.exec('create table auth.users(id uuid primary key)')
    for (const table of ['profiles', 'documents', 'research_queries']) {
      const start = schema.indexOf('CREATE TABLE IF NOT EXISTS public.' + table + ' (')
      assert.ok(start >= 0, table)
      await copy.exec(schema.slice(start, schema.indexOf(';', start) + 1))
    }
    await copy.exec([
      "insert into auth.users values(auth.uid()),(gen_random_uuid())",
      "insert into profiles(id,email) select id, 'local@example.invalid' from auth.users",
      "insert into documents(user_id,title,original_filename,file_type,status,raw_text) " +
        "select id,repeat('Paper',30),'study.pdf','pdf','ready','Original contents' from profiles",
      "insert into research_queries(user_id,document_id,query,status,result) " +
        "select user_id,id,'Question','completed',jsonb_build_object('summary','Saved answer') from documents",
      "insert into research_queries(user_id,query,status) values(auth.uid(),'Earlier question','error')",
    ].join(';'))
    const before = await state()
    assert.equal(before.workspace_state, 'not_installed')
    const original = await snapshot()
    await expectStop('create table projects(id uuid)', /Workspace schema conflict/)
    await copy.exec('drop table projects')
    await expectStop('alter table documents add column chat_id uuid', /Workspace schema conflict/)
    await copy.exec('alter table documents drop column chat_id')
    await copy.exec("insert into research_queries(user_id,document_id,query) " +
      "select auth.uid(),id,'Mismatch' from documents where user_id <> auth.uid()")
    assert.equal((await state()).ownership_mismatches, 1)
    await assert.rejects(copy.exec(migration), /ownership before importing/)
    await copy.exec("rollback; delete from research_queries where query='Mismatch'")
    for (let attempt = 0; attempt < 2; attempt++) {
      await copy.exec(migration)
      assert.deepEqual(await state(), { ...before, workspace_state: 'installed' })
      assert.deepEqual(await snapshot(), original)
      await copy.exec("do $$ begin assert (select count(*)=3 from chats); " +
        "assert not exists (select 1 from research_queries where chat_id is null); end; $$")
    }
    await copy.exec('alter table chats disable row level security')
    assert.equal((await state()).workspace_state, 'review_required')
    console.log('Passed schema conflicts, owner mismatch, original row preservation, rerun and read-only checks.')
  } finally {
    await copy.close()
  }
}

rehearse().catch(error => {
  console.error(error.message, error.where || '')
  process.exitCode = 1
})
