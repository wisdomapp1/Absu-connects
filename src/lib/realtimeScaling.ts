/**
 * Phase 1 Scalability Utilities:
 * - Pure helpers for Realtime event filtering, batch chunking, cooldown throttling, and feed buffering
 * - Express `/api/*` static-host guard & session circuit breaker to eliminate wasted 404 roundtrips
 */

export interface ExpressApiCheckInput {
  envFlag?: string | null;
  hostname?: string | null;
  protocol?: string | null;
  isNative?: boolean;
}

/**
 * Determines whether client code should attempt optional `/api/*` Express endpoints.
 * Returns false on explicit opt-out, Capacitor native runtimes, or static hosts like `*.vercel.app`.
 */
export function shouldUseExpressApi(input: ExpressApiCheckInput): boolean {
  const flag = String(input.envFlag ?? '').trim().toLowerCase();
  if (flag === 'false' || flag === '0' || flag === 'off' || flag === 'no') {
    return false;
  }

  if (input.isNative) {
    return false;
  }

  const proto = String(input.protocol ?? '').trim().toLowerCase();
  if (proto === 'capacitor:' || proto === 'file:' || proto === 'ionic:') {
    return false;
  }

  if (flag === 'true' || flag === '1' || flag === 'on' || flag === 'yes') {
    return true;
  }

  const host = String(input.hostname ?? '').trim().toLowerCase();
  if (!host) {
    return false;
  }

  if (host.endsWith('.vercel.app')) {
    return false;
  }

  return true;
}

let expressCircuitTripped = false;

export function resetExpressApiCircuitBreakerForTests(): void {
  expressCircuitTripped = false;
}

export function markExpressApiUnavailable(): void {
  expressCircuitTripped = true;
}

function readRuntimeExpressEnv(): {
  envFlag?: string;
  hostname?: string;
  protocol?: string;
  isNative: boolean;
} {
  let envFlag: string | undefined;
  try {
    envFlag = (import.meta as any)?.env?.VITE_ENABLE_EXPRESS_API;
  } catch {
    envFlag = undefined;
  }

  if (typeof window === 'undefined') {
    return { envFlag, isNative: false };
  }

  const cap = (window as any).Capacitor;
  const isNative = Boolean(
    cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()
  );

  return {
    envFlag,
    hostname: window.location?.hostname,
    protocol: window.location?.protocol,
    isNative,
  };
}

/**
 * Runtime check combining environment/host rules and the session circuit breaker.
 */
export function isExpressApiEnabled(): boolean {
  if (expressCircuitTripped) {
    return false;
  }
  return shouldUseExpressApi(readRuntimeExpressEnv());
}

function isExplicitExpressForced(envFlag?: string | null): boolean {
  const flag = String(envFlag ?? '').trim().toLowerCase();
  return flag === 'true' || flag === '1' || flag === 'on' || flag === 'yes';
}

/**
 * Fetches an optional `/api/*` Express route if mounted.
 * - Immediately returns `null` when Express is disabled/unavailable or circuit-broken.
 * - Automatically trips the session circuit breaker if a non-explicit host returns an HTML 404
 *   (typical static SPA rewrite fallback on Vercel/CDN deployments).
 */
export async function fetchOptionalApi(
  url: string,
  init?: RequestInit
): Promise<Response | null> {
  if (expressCircuitTripped) {
    return null;
  }

  const runtime = readRuntimeExpressEnv();
  if (!shouldUseExpressApi(runtime)) {
    return null;
  }

  try {
    const res = await fetch(url, init);
    const contentType = (res.headers.get('content-type') || '').toLowerCase();

    if (
      res.status === 404 &&
      !contentType.includes('application/json') &&
      !isExplicitExpressForced(runtime.envFlag)
    ) {
      expressCircuitTripped = true;
      return null;
    }

    return res;
  } catch {
    return null;
  }
}

/**
 * Splits large ID lists into bounded query chunks to prevent URL/PostgREST `.in(...)` bloat.
 */
export function chunkIds<T>(items: readonly T[], size = 80): T[][] {
  const safeSize = Math.max(1, Math.floor(size));
  if (!items || items.length === 0) return [];
  const unique = Array.from(new Set(items));
  const chunks: T[][] = [];
  for (let i = 0; i < unique.length; i += safeSize) {
    chunks.push(unique.slice(i, i + safeSize));
  }
  return chunks;
}

/**
 * Pure cooldown check used for presence writes, focus syncs, and bounded refreshes.
 */
export function shouldTriggerTimedSync(
  lastSyncAt: number,
  now: number,
  cooldownMs: number
): boolean {
  if (cooldownMs <= 0) return true;
  if (!lastSyncAt || lastSyncAt <= 0) return true;
  return now - lastSyncAt >= cooldownMs;
}

/**
 * Accumulates incoming Realtime post IDs into a buffered pending queue
 * instead of forcing an immediate 100-row feed reload for all connected users.
 */
export function collectNewPendingPostIds(params: {
  currentPostIds: ReadonlySet<string> | readonly string[];
  pendingIds: ReadonlySet<string>;
  incomingPostId?: string | null;
  incomingAuthorId?: string | null;
  currentUserId?: string | null;
  visibility?: string | null;
  maxTracked?: number;
}): { nextPendingIds: Set<string>; added: boolean } {
  const postId = String(params.incomingPostId || '').trim();
  if (!postId) {
    return { nextPendingIds: params.pendingIds as Set<string>, added: false };
  }

  const vis = String(params.visibility || 'public').trim().toLowerCase();
  if (vis === 'hidden') {
    return { nextPendingIds: params.pendingIds as Set<string>, added: false };
  }

  if (params.incomingAuthorId && params.currentUserId && params.incomingAuthorId === params.currentUserId) {
    return { nextPendingIds: params.pendingIds as Set<string>, added: false };
  }

  const currentSet =
    params.currentPostIds instanceof Set
      ? params.currentPostIds
      : new Set(params.currentPostIds);

  if (currentSet.has(postId) || params.pendingIds.has(postId)) {
    return { nextPendingIds: params.pendingIds as Set<string>, added: false };
  }

  const next = new Set(params.pendingIds);
  next.add(postId);

  const maxTracked = Math.max(10, params.maxTracked ?? 200);
  if (next.size > maxTracked) {
    const oldest = next.values().next().value;
    if (oldest) next.delete(oldest);
  }

  return { nextPendingIds: next, added: true };
}

export interface PageRealtimeFilterInput {
  table: string;
  recordPageId?: string | null;
  oldRecordPageId?: string | null;
  recordUserId?: string | null;
  oldRecordUserId?: string | null;
  managedPageIds: ReadonlySet<string> | readonly string[];
  currentUserId: string;
  activeView?: string | null;
  selectedPageId?: string | null;
}

/**
 * Scopes global `pages` / `page_managers` / `page_followers` / `page_conversation_reads`
 * Realtime events so users only reload managed pages or refresh active Page UI when relevant.
 */
export function shouldHandlePageRealtimeUpdate(
  input: PageRealtimeFilterInput
): { reloadManagedPages: boolean; dispatchUiEvent: boolean } {
  const managedSet =
    input.managedPageIds instanceof Set
      ? input.managedPageIds
      : new Set(input.managedPageIds);

  const affectedPageId = input.recordPageId || input.oldRecordPageId || null;
  const affectedUserId = input.recordUserId || input.oldRecordUserId || null;

  const isManagedPage = Boolean(affectedPageId && managedSet.has(affectedPageId));
  const isViewingSelectedPage = Boolean(
    affectedPageId &&
      input.selectedPageId &&
      affectedPageId === input.selectedPageId &&
      input.activeView?.startsWith('page-')
  );
  const isOnPagesDirectory = input.activeView === 'pages';

  switch (input.table) {
    case 'page_managers': {
      const isForCurrentUser = !affectedUserId || affectedUserId === input.currentUserId;
      return {
        reloadManagedPages: isForCurrentUser || isManagedPage,
        dispatchUiEvent: isForCurrentUser || isManagedPage || isViewingSelectedPage,
      };
    }
    case 'page_followers': {
      const isForCurrentUser = !affectedUserId || affectedUserId === input.currentUserId;
      return {
        reloadManagedPages: false,
        dispatchUiEvent: isForCurrentUser || isViewingSelectedPage || isOnPagesDirectory,
      };
    }
    case 'page_conversation_reads': {
      return {
        reloadManagedPages: isManagedPage,
        dispatchUiEvent: isManagedPage || isViewingSelectedPage,
      };
    }
    case 'pages': {
      return {
        reloadManagedPages: isManagedPage,
        dispatchUiEvent: isManagedPage || isViewingSelectedPage || isOnPagesDirectory,
      };
    }
    default:
      return {
        reloadManagedPages: false,
        dispatchUiEvent: isManagedPage || isViewingSelectedPage,
      };
  }
}
