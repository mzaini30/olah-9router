#!/usr/bin/env node
const { DatabaseSync } = require('node:sqlite');
const http = require('node:http');
const path = require('node:path');
const os = require('node:os');

const DATA_DIR = process.env.APPDATA
  ? path.join(process.env.APPDATA, '9router')
  : path.join(os.homedir(), '.9router');
const DB_PATH = process.env.NINE_ROUTER_DB || path.join(DATA_DIR, 'db', 'data.sqlite');
const API_URL = process.env.NINE_ROUTER_URL || 'http://localhost:20128/v1/models';

function getModels(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        if (res.statusCode !== 200) return reject(new Error(`9router membalas HTTP ${res.statusCode}`));
        try { resolve(JSON.parse(body).data || []); } catch { reject(new Error('Respons /v1/models bukan JSON valid')); }
      });
    }).on('error', () => reject(new Error(`Tidak dapat terhubung ke 9router: ${url}`)));
  });
}

async function main() {
  const models = await getModels(API_URL);
  const free = [...new Set(models.map(({ id }) => id).filter((id) => /:free$/i.test(id)))].sort();
  if (!free.length) throw new Error('Tidak ada model gratis aktif dari /v1/models; combo tidak diubah.');

  const db = new DatabaseSync(DB_PATH);
  const now = new Date().toISOString();
  const combo = db.prepare('SELECT id FROM combos WHERE name = ?').get('Aktif');
  if (combo) {
    db.prepare('UPDATE combos SET models = ?, updatedAt = ? WHERE id = ?').run(JSON.stringify(free), now, combo.id);
  } else {
    db.prepare('INSERT INTO combos (id, name, kind, models, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)')
      .run(crypto.randomUUID(), 'Aktif', null, JSON.stringify(free), now, now);
  }
  db.close();
  console.log(`Combo Aktif diperbarui: ${free.length} model gratis.`);
  console.log(free.join('\n'));
}

main().catch((error) => {
  console.error(`Gagal: ${error.message}`);
  process.exitCode = 1;
});
