import { supabase } from './supabase.ts';
import { chunkIds, shouldTriggerTimedSync } from './realtimeScaling.ts';

export interface UserPresenceRecord {
  user_id: string;
  last_seen_at: string;
  updated_at: string;
}

const TWO_MINUTES_MS = 2 * 60 * 1000;
const MIN_HEARTBEAT_COOLDOWN_MS = 60_000;
const PRESENCE_BATCH_SIZE = 80;

let lastErrorTimestamp = 0;
const ERROR_COOLDOWN_MS = 60000; // 1-minute backoff if database permissions are unavailable
const lastHeartbeatByUser = new Map<string, number>();

export function resetPresenceCooldownForTests(): void {
  lastHeartbeatByUser.clear();
  lastErrorTimestamp = 0;
}

/**
 * Checks whether a last_seen_at timestamp indicates a user is currently online (within 2 minutes).
 */
export function isOnlineTimestamp(lastSeenAt?: string | null): boolean {
  if (!lastSeenAt) return false;
  const time = new Date(lastSeenAt).getTime();
  if (isNaN(time)) return false;
  const diff = Date.now() - time;
  return diff >= 0 && diff <= TWO_MINUTES_MS;
}

/**
 * Upsert the authenticated user's presence heartbeat into public.user_presence.
 * Enforces a 60s minimum write cooldown per user to prevent focus/visibility event churn.
 */
export async function updateMyPresence(
  userId: string,
  options?: { force?: boolean }
): Promise<boolean> {
  if (!userId) return false;

  const nowMs = Date.now();
  const prevWriteAt = lastHeartbeatByUser.get(userId) || 0;
  if (!options?.force && !shouldTriggerTimedSync(prevWriteAt, nowMs, MIN_HEARTBEAT_COOLDOWN_MS)) {
    return false;
  }

  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.user || session.user.id !== userId) {
      return false;
    }

    lastHeartbeatByUser.set(userId, Date.now());

    const now = new Date().toISOString();
    const { error } = await supabase.from('user_presence').upsert(
      {
        user_id: userId,
        last_seen_at: now,
        updated_at: now,
      },
      { onConflict: 'user_id' }
    );

    if (error) {
      if (error.code !== '42501' && error.code !== 'PGRST301') {
        console.warn('Supabase updateMyPresence notice:', error.message);
      }
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Fetch presence records for a list of user IDs in bounded batches (80 UUIDs per request).
 * Strictly requires an active authenticated session; never executes under anon role.
 */
export async function fetchPresences(
  userIds: string[]
): Promise<Record<string, string>> {
  if (!userIds || userIds.length === 0) return {};

  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.user) {
      return {};
    }
  } catch {
    return {};
  }

  if (Date.now() - lastErrorTimestamp < ERROR_COOLDOWN_MS) {
    return {};
  }

  const batches = chunkIds(
    userIds.filter((id) => typeof id === 'string' && id.trim().length > 0),
    PRESENCE_BATCH_SIZE
  );
  if (batches.length === 0) return {};

  try {
    const results = await Promise.all(
      batches.map((batch) =>
        supabase
          .from('user_presence')
          .select('user_id, last_seen_at')
          .in('user_id', batch)
      )
    );

    const presenceMap: Record<string, string> = {};
    let hadError = false;

    for (const { data, error } of results) {
      if (error) {
        hadError = true;
        if (error.code === '42501' || error.message?.includes('permission denied')) {
          lastErrorTimestamp = Date.now();
        }
        console.warn('Supabase fetchPresences note:', error.message);
        continue;
      }
      for (const row of data || []) {
        if (row.user_id && row.last_seen_at) {
          presenceMap[row.user_id] = row.last_seen_at;
        }
      }
    }

    if (!hadError) {
      lastErrorTimestamp = 0;
    }

    return presenceMap;
  } catch {
    return {};
  }
}
