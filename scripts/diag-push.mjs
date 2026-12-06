import fs from "node:fs";
import pg from "pg";
const env = {};
for (const line of fs.readFileSync(".env", "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)\s*=\s*(.*)$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const c = new pg.Client({ connectionString: env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
await c.connect();
const q = async (label, sql) => {
  try {
    const r = await c.query(sql);
    console.log("\n== " + label);
    console.table(r.rows);
  } catch (e) {
    console.log("\n== " + label + " ERRO: " + e.message);
  }
};
await q("tokens por plataforma", `select platform, is_active, count(*), max(created_at) as ultimo, max(updated_at) as ultimo_upd from public.native_push_tokens group by 1,2 order by 1,2`);
await q("notificacoes por dia (14d)", `select date_trunc('day', created_at)::date d, count(*) from public.notifications where created_at > now()-interval '14 days' group by 1 order by 1`);
await q("respostas http (pg_net) por dia/status", `select date_trunc('day', created)::date d, status_code, count(*) from net._http_response where created > now()-interval '14 days' group by 1,2 order by 1,2`);
await q("ultimos erros http", `select created, status_code, left(coalesce(content,''),200) content, error_msg from net._http_response where created > now()-interval '5 days' and (status_code is null or status_code <> 200) order by created desc limit 8`);
await q("trigger dispatch existe", `select tgname, tgenabled from pg_trigger where tgrelid='public.notifications'::regclass and not tgisinternal`);
await q("fn_send_native_push src", `select left(prosrc, 1500) from pg_proc where proname='fn_send_native_push'`);
await c.end();
