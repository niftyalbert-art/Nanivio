import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthClient } from '../src/lib/authClient';

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
    removeItem: (key: string) => { store.delete(key); },
    clear: () => { store.clear(); },
  };
}

const sampleUser: any = {
  id: 'usr_1',
  nvId: '0486123456',
  role: 'PERSONAL',
  firstName: 'Test',
  lastName: 'User',
  displayName: 'Test User',
  email: 'test@example.com',
  phoneNumber: '+233200000000',
  country: 'Ghana',
  callingCode: '+233',
  preferredLanguage: 'en',
  avatar: '',
  accountStatus: 'ACTIVE',
  verificationStatus: 'VERIFIED',
  createdAt: 1,
  updatedAt: 1,
};

test('AuthClient refreshes expired access token instead of logging out', async () => {
  const prevStorage = (globalThis as any).localStorage;
  const prevFetch = globalThis.fetch;
  (globalThis as any).localStorage = createMemoryStorage();

  try {
    const client = new AuthClient();
    client.storeSession(
      {
        token: 'expired-access-token',
        refreshToken: 'valid-refresh-token',
        user: sampleUser,
        expiresAt: Date.now() - 10_000,
      },
      sampleUser,
    );

    const calls: string[] = [];
    globalThis.fetch = (async (url: string) => {
      calls.push(url);
      if (url === '/api/auth/refresh') {
        return new Response(
          JSON.stringify({
            success: true,
            user: sampleUser,
            session: {
              token: 'fresh-access-token',
              refreshToken: 'rotated-refresh-token',
              user: sampleUser,
              expiresAt: Date.now() + 3600_000,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ success: false }), { status: 401 });
    }) as any;

    const user = await client.getSession();
    assert.equal(user?.id, sampleUser.id);
    assert.equal(client.getToken(), 'fresh-access-token');
    assert.equal(client.getRefreshToken(), 'rotated-refresh-token');
    assert.deepEqual(calls, ['/api/auth/refresh']);
  } finally {
    (globalThis as any).localStorage = prevStorage;
    globalThis.fetch = prevFetch;
  }
});

test('AuthClient keeps stored session intact on network error and clears on signOut', async () => {
  const prevStorage = (globalThis as any).localStorage;
  const prevFetch = globalThis.fetch;
  (globalThis as any).localStorage = createMemoryStorage();

  try {
    const client = new AuthClient();
    client.storeSession(
      {
        token: 'live-access-token',
        refreshToken: 'live-refresh-token',
        user: sampleUser,
        expiresAt: Date.now() + 3600_000,
      },
      sampleUser,
    );

    globalThis.fetch = (async () => {
      throw new Error('Network offline');
    }) as any;

    const offlineUser = await client.getSession();
    assert.equal(offlineUser?.id, sampleUser.id);
    assert.equal(client.getToken(), 'live-access-token');
    assert.equal(client.getRefreshToken(), 'live-refresh-token');

    await client.signOut();
    assert.equal(client.getToken(), null);
    assert.equal(client.getRefreshToken(), null);
    assert.equal(client.getStoredUser(), null);
  } finally {
    (globalThis as any).localStorage = prevStorage;
    globalThis.fetch = prevFetch;
  }
});
