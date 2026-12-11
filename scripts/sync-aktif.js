#!/usr/bin/env node
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const os = require('node:os');

const DATA_DIR = process.env.APPDATA
  ? path.join(process.env.APPDATA, '9router')
  : path.join(os.homedir(), '.9router');
const DB_PATH = process.env.NINE_ROUTER_DB || path.join(DATA_DIR, 'db', 'data.sqlite');
const API_URL = process.env.NINE_ROUTER_URL || 'http://127.0.0.1:20128/v1/models';
const CHAT_URL = process.env.NINE_ROUTER_CHAT_URL || API_URL.replace(/\/models$/, '/chat/completions');
const TIMEOUT_MS = Number(process.env.NINE_ROUTER_TIMEOUT_MS) || 15000;
const CONCURRENCY = Number(process.env.NINE_ROUTER_CONCURRENCY) || 8;
const MAX_CANDIDATES = Number(process.env.NINE_ROUTER_MAX) || 0;

// Semua model provider dites satu-satu; combo sendiri (owned_by "combo") dilewati agar tidak menguji diri sendiri.
function candidatesOf(models) {
  return [...new Set(models.filter(({ owned_by }) => owned_by !== 'combo').map(({ id }) => id))].sort();
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

function findApiKey(db) {
  try { return db.prepare('SELECT key FROM apiKeys WHERE isActive = 1 LIMIT 1').get()?.key; } catch { return undefined; }
}

function authHeaders(key) {
  return key ? { Authorization: `Bearer ${key}` } : {};
}

async function getModels(url, key) {
  let res;
  try {
    res = await fetch(url, { headers: authHeaders(key), signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new Error(`Tidak dapat terhubung ke 9router: ${url}`);
  }
  if (!res.ok) throw new Error(`9router membalas HTTP ${res.status}`);
  try { return (await res.json()).data || []; } catch { throw new Error('Respons /v1/models bukan JSON valid'); }
}

// Tes satu model dengan satu permintaan chat kecil. Mengembalikan kode HTTP (0 = tak terhubung).
async function statusOf(id, key, url = CHAT_URL) {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...authHeaders(key) },
      body: JSON.stringify({ model: id, messages: [{ role: 'user', content: 'ping' }], max_tokens: 16, stream: false }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return res.status;
  } catch {
    return 0;
  }
}

const isOk = (status) => status >= 200 && status < 300;
// Hanya kegagalan sementara yang diulang; 4xx lain (model tak cocok chat) sudah final.
const isTransient = (status) => status === 0 || status === 429 || status >= 500;

async function runTests(ids, key) {
  const statuses = new Map();
  let done = 0;
  let passedCount = 0;
  await mapLimit(ids, CONCURRENCY, async (id) => {
    const status = await statusOf(id, key);
    statuses.set(id, status);
    done += 1;
    if (isOk(status)) passedCount += 1;
    if (done % 50 === 0 || done === ids.length) console.log(`tes ${done}/${ids.length} — ${passedCount} lulus`);
  });
  return statuses;
}

async function main() {
  const db = new DatabaseSync(DB_PATH);
  const key = process.env.NINE_ROUTER_KEY || findApiKey(db);
  const models = await getModels(API_URL, key);
  const all = candidatesOf(models);
  const candidates = MAX_CANDIDATES ? all.slice(0, MAX_CANDIDATES) : all;
  if (!candidates.length) throw new Error('Tidak ada model dari /v1/models; combo tidak diubah.');

  const statuses = await runTests(candidates, key);
  const retryIds = candidates.filter((id) => !isOk(statuses.get(id)) && isTransient(statuses.get(id)));
  if (retryIds.length) {
    console.log(`Ulangi ${retryIds.length} model yang gagal sementara...`);
    for (const [id, status] of await runTests(retryIds, key)) statuses.set(id, status);
  }
  const passed = candidates.filter((id) => isOk(statuses.get(id)));
  if (!passed.length) throw new Error(`Tidak ada model yang lulus tes dari ${candidates.length} kandidat; combo tidak diubah.`);

  const now = new Date().toISOString();
  const combo = db.prepare('SELECT id, models FROM combos WHERE name = ?').get('Aktif');
  if (combo) {
    db.prepare('UPDATE combos SET models = ?, updatedAt = ? WHERE id = ?').run(JSON.stringify(passed), now, combo.id);
    const dropped = (JSON.parse(combo.models || '[]')).filter((id) => !passed.includes(id));
    if (dropped.length) console.log(`Dibuang dari combo: ${dropped.join(', ')}`);
  } else {
    db.prepare('INSERT INTO combos (id, name, kind, models, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)')
      .run(crypto.randomUUID(), 'Aktif', null, JSON.stringify(passed), now, now);
  }
  db.close();
  console.log(`Combo Aktif diperbarui: ${passed.length}/${candidates.length} model lulus tes.`);
  console.log(`Tes combo Aktif: HTTP ${await statusOf('Aktif', key)}`);
  console.log(passed.join('\n'));
}

module.exports = { candidatesOf, isOk, isTransient, statusOf, mapLimit };

if (require.main === module) {
  main().catch((error) => {
    console.error(`Gagal: ${error.message}`);
    process.exitCode = 1;
  });
}
