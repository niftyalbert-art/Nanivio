import { getServerSupabase } from './supabaseServer.ts';

/** Active Super Admin accounts test every paid feature without charges.
 * Read from the user record on the server; fails closed on any lookup error. */
const TTL_MS = 30_000;
const cache = new Map<string, { value: boolean; until: number }>();

export async function hasComplimentaryAccess(userId: unknown, database = getServerSupabase): Promise<boolean> {
  if (typeof userId !== 'string' || !userId || userId.length > 200) return false;
  const hit = cache.get(userId);
  if (hit && hit.until > Date.now()) return hit.value;
  let value = false;
  try {
    const db = database();
    if (db) {
      const { data, error } = await db.from('nanivio_users').select('role,admin_sub_role,status').eq('id', userId).maybeSingle();
      value = !error && data?.role === 'ADMIN' && data.admin_sub_role === 'SUPER_ADMIN' && data.status === 'ACTIVE';
    }
  } catch { value = false; }
  cache.set(userId, { value, until: Date.now() + TTL_MS });
  return value;
}

export function clearComplimentaryAccessCache() { cache.clear(); }

export const COMPLIMENTARY_SOURCE = 'complimentary';
export const COMPLIMENTARY_SECONDS = 1_000_000 * 60;
const YEAR_MS = 365 * 86_400_000;

export function complimentaryPeriod(now = Date.now()) {
  return { start: now - 60_000, end: now + YEAR_MS };
}
