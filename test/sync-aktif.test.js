const test = require('node:test');
const assert = require('node:assert/strict');
const { candidatesOf, isOk, isTransient, mapLimit, statusOf } = require('../scripts/sync-aktif.js');

test('kandidat = semua model provider, combo sendiri dilewati', () => {
  const models = [
    { id: 'Aktif', owned_by: 'combo' },
    { id: 'oc/big-pickle', owned_by: 'oc', pricing: { input: 0.5 } },
    { id: 'nvidia/model', owned_by: 'nvidia' },
    { id: 'nvidia/model', owned_by: 'nvidia' },
  ];
  assert.deepEqual(candidatesOf(models), ['nvidia/model', 'oc/big-pickle']);
});

test('mapLimit menjaga urutan hasil dan batas paralel', async () => {
  let running = 0;
  let peak = 0;
  const results = await mapLimit([1, 2, 3, 4], 2, async (n) => {
    running += 1;
    peak = Math.max(peak, running);
    await new Promise((resolve) => setTimeout(resolve, 5));
    running -= 1;
    return n * 2;
  });
  assert.deepEqual(results, [2, 4, 6, 8]);
  assert.equal(peak, 2);
});

test('lulus hanya untuk HTTP 2xx; kegagalan sementara diulang', () => {
  assert.equal(isOk(200), true);
  assert.equal(isOk(204), true);
  assert.equal(isOk(401), false);
  assert.equal(isOk(0), false);
  assert.equal(isTransient(0), true);
  assert.equal(isTransient(429), true);
  assert.equal(isTransient(502), true);
  assert.equal(isTransient(404), false);
});

test('model yang tidak bisa dihubungi menghasilkan status 0', async () => {
  assert.equal(await statusOf('apa/saja', undefined, 'http://127.0.0.1:1/chat/completions'), 0);
});
