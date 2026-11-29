/**
 * Port for "may users of this organization sign in?". Implemented by the organizations module
 * (archived clients cannot), injected optionally here so auth never depends on organizations.
 */
export const ORG_ACCESS_POLICY = Symbol('ORG_ACCESS_POLICY');

export interface OrgAccessPolicy {
  canSignIn(orgId: string): Promise<boolean>;
}
