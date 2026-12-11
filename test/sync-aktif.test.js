const test = require('node:test');
const assert = require('node:assert/strict');

test('hanya ID berakhiran :free masuk combo Aktif', () => {
  const models = [{ id: 'kc/model:free' }, { id: 'nvidia/model' }, { id: 'kc/model:free' }];
  const free = [...new Set(models.map(({ id }) => id).filter((id) => /:free$/i.test(id)))].sort();
  assert.deepEqual(free, ['kc/model:free']);
});
