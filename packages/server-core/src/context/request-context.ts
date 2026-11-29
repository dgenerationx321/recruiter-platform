import { AsyncLocalStorage } from 'node:async_hooks';
import type { PermissionMap, UserType } from '@recruit/contracts';

/** The signed-in user for the current request, set by the API's auth guard. */
export interface RequestActor {
  userId: string;
  userType: UserType;
  /** Null for candidates. */
  orgId: string | null;
  sessionId: string;
  /** Permission code → widest scope held; loaded lazily by the permission guard. */
  permissions?: PermissionMap;
}

/**
 * Per-request values available anywhere in the call stack without passing them around.
 * Repositories read `actor.orgId` from here to scope every query (docs/hld.md §9.2).
 */
export interface RequestContextStore {
  requestId: string;
  ip?: string;
  userAgent?: string;
  actor?: RequestActor;
}

const storage = new AsyncLocalStorage<RequestContextStore>();

export const RequestContext = {
  run<T>(store: RequestContextStore, fn: () => T): T {
    return storage.run(store, fn);
  },

  /** The current store, or undefined outside a request (e.g. bootstrap, cron). */
  current(): RequestContextStore | undefined {
    return storage.getStore();
  },

  requestId(): string | undefined {
    return storage.getStore()?.requestId;
  },

  actor(): RequestActor | undefined {
    return storage.getStore()?.actor;
  },

  /** The signed-in actor; throws if called on a route that does not require sign-in. */
  requireActor(): RequestActor {
    const actor = storage.getStore()?.actor;
    if (!actor) throw new Error('No authenticated actor in request context');
    return actor;
  },

  setActor(actor: RequestActor): void {
    const store = storage.getStore();
    if (!store) throw new Error('setActor called outside a request context');
    store.actor = actor;
  },
};
