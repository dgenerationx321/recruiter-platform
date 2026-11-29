import type { AssignmentRole } from '@recruit/contracts';

/** Which system roles may take each job role. Super admins may take any. */
export const ASSIGNABLE_ROLES: Record<AssignmentRole, string[]> = {
  recruiter: ['recruiter', 'team_lead'],
  screener: ['screener', 'team_lead'],
  lead: ['team_lead', 'account_manager'],
};

/** Everyone who can work a job in some role; the workload view lists them. */
export const WORKLOAD_ROLES = ['recruiter', 'screener', 'team_lead'];

export function canTakeRole(role: AssignmentRole, heldRoleKeys: string[]): boolean {
  return (
    heldRoleKeys.includes('super_admin') ||
    heldRoleKeys.some((key) => ASSIGNABLE_ROLES[role].includes(key))
  );
}
