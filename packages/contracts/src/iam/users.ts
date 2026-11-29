import { z } from 'zod';
import { EmailSchema } from '../auth/auth';

export const USER_STATUSES = ['invited', 'active', 'disabled'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const InviteUserRequestSchema = z.object({
  email: EmailSchema,
  fullName: z.string().trim().min(1).max(150),
  roleKeys: z.array(z.string().min(1).max(60)).min(1).max(10),
});
export type InviteUserRequest = z.infer<typeof InviteUserRequestSchema>;

export const UpdateUserRequestSchema = z
  .object({
    /** Optimistic lock: the version the client last read (docs/lld-api.md §12.1). */
    version: z.number().int().positive(),
    fullName: z.string().trim().min(1).max(150).optional(),
    status: z.enum(['active', 'disabled']).optional(),
    roleKeys: z.array(z.string().min(1).max(60)).min(1).max(10).optional(),
  })
  .refine((v) => v.fullName !== undefined || v.status !== undefined || v.roleKeys !== undefined, {
    message: 'Nothing to update',
  });
export type UpdateUserRequest = z.infer<typeof UpdateUserRequestSchema>;

export const ListUsersQuerySchema = z.object({
  status: z.enum(USER_STATUSES).optional(),
  q: z.string().trim().max(100).optional(),
  /** Only users holding this role, e.g. account_manager for an assignee picker. */
  roleKey: z.string().min(1).max(60).optional(),
  cursor: z.string().length(26).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export type ListUsersQuery = z.infer<typeof ListUsersQuerySchema>;

export interface UserListItem {
  id: string;
  fullName: string | null;
  email: string | null;
  status: UserStatus;
  roles: { key: string; name: string }[];
  mfaEnabled: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  version: number;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface RoleListItem {
  id: string;
  key: string;
  name: string;
  description: string | null;
  userType: string;
  isSystem: boolean;
  permissions: { code: string; scope: string }[];
}
