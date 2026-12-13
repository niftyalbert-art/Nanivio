import test from 'node:test';
import assert from 'node:assert/strict';
import { clearComplimentaryAccessCache, hasComplimentaryAccess } from '../src/server/complimentaryAccess.ts';

const fakeDb = (row: any, error: any = null) => {
  let reads = 0;
  const db = () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => { reads++; return { data: row, error }; } }) }) }) }) as any;
  return { db, reads: () => reads };
};

test('only active Super Admin accounts receive complimentary access', async () => {
  const cases: Array<[any, boolean]> = [
    [{ role: 'ADMIN', admin_sub_role: 'SUPER_ADMIN', status: 'ACTIVE' }, true],
    [{ role: 'ADMIN', admin_sub_role: 'SUPPORT_ADMIN', status: 'ACTIVE' }, false],
    [{ role: 'ADMIN', admin_sub_role: 'SUPER_ADMIN', status: 'SUSPENDED' }, false],
    [{ role: 'PERSONAL', admin_sub_role: 'SUPER_ADMIN', status: 'ACTIVE' }, false],
    [null, false],
  ];
  for (const [row, expected] of cases) {
    clearComplimentaryAccessCache();
    assert.equal(await hasComplimentaryAccess('user-1', fakeDb(row).db), expected, JSON.stringify(row));
  }
});

test('lookup failures and missing ids fail closed', async () => {
  clearComplimentaryAccessCache();
  assert.equal(await hasComplimentaryAccess('user-2', fakeDb({ role: 'ADMIN', admin_sub_role: 'SUPER_ADMIN', status: 'ACTIVE' }, { message: 'down' }).db), false);
  clearComplimentaryAccessCache();
  assert.equal(await hasComplimentaryAccess('user-3', () => { throw new Error('no db'); }), false);
  assert.equal(await hasComplimentaryAccess('user-4', () => null as any), false);
  assert.equal(await hasComplimentaryAccess('', fakeDb({ role: 'ADMIN', admin_sub_role: 'SUPER_ADMIN', status: 'ACTIVE' }).db), false);
  assert.equal(await hasComplimentaryAccess(undefined), false);
});

test('results are cached briefly per user', async () => {
  clearComplimentaryAccessCache();
  const fake = fakeDb({ role: 'ADMIN', admin_sub_role: 'SUPER_ADMIN', status: 'ACTIVE' });
  await hasComplimentaryAccess('user-5', fake.db);
  await hasComplimentaryAccess('user-5', fake.db);
  assert.equal(fake.reads(), 1);
});
