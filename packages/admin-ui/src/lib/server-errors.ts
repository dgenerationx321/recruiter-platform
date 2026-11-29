import { ApiError } from '@recruit/auth-client';

export interface FieldIssue {
  path: string;
  message: string;
}

/** Field-level problems from a 400/409 response (`details.issues`), to show next to inputs. */
export function fieldIssues(error: unknown): FieldIssue[] {
  if (!(error instanceof ApiError)) return [];
  const issues = error.details?.issues;
  if (!Array.isArray(issues)) return [];
  return issues.filter(
    (issue): issue is FieldIssue =>
      typeof issue === 'object' &&
      issue !== null &&
      typeof (issue as FieldIssue).path === 'string' &&
      typeof (issue as FieldIssue).message === 'string',
  );
}
