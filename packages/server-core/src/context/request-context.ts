import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Per-request values available anywhere in the call stack without passing them around.
 * Auth fills orgId/userId/permissions in a later phase; repositories will read orgId from here.
 */
export interface RequestContextStore {
  requestId: string;
  orgId?: string;
  userId?: string;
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
};
