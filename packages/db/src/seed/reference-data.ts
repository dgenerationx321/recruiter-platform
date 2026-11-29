import {
  DEFAULT_CANDIDATE_LOGIN_SETTINGS,
  newId,
  PERMISSION_CODES,
  type PermissionCode,
  PERMISSIONS,
  permissionModule,
  SETTING_KEYS,
  SYSTEM_ROLES,
} from '@recruit/contracts';
import type { PrismaClient } from '../generated/prisma/client';
import { seedMasters } from './masters';

export const PLATFORM_ORG_NAME = 'TalentBridge';

export interface ReferenceDataResult {
  platformOrgId: string;
  permissions: number;
  roles: number;
}

/**
 * Idempotent: creates or updates the platform organization, the permission catalogue, the
 * system roles with their grants (docs/prd.md §3.3), default settings and the starter master
 * data (insert-only). Safe to run on every deploy. Grants of system roles are reset to the catalogue; custom roles are not touched.
 */
export async function seedReferenceData(prisma: PrismaClient): Promise<ReferenceDataResult> {
  return prisma.$transaction(
    async (tx) => {
      let platform = await tx.organization.findFirst({ where: { type: 'platform' } });
      platform ??= await tx.organization.create({
        data: { id: newId(), type: 'platform', name: PLATFORM_ORG_NAME },
      });

      // Bulk insert what is new, then update only rows whose text changed (keeps re-runs fast).
      await tx.permission.createMany({
        data: PERMISSION_CODES.map((code) => ({
          code,
          module: permissionModule(code),
          description: PERMISSIONS[code],
        })),
        skipDuplicates: true,
      });
      const stored = await tx.permission.findMany();
      for (const permission of stored) {
        const code = permission.code as PermissionCode;
        if (!(code in PERMISSIONS)) continue;
        if (
          permission.description !== PERMISSIONS[code] ||
          permission.module !== permissionModule(code)
        ) {
          await tx.permission.update({
            where: { id: permission.id },
            data: { module: permissionModule(code), description: PERMISSIONS[code] },
          });
        }
      }
      const permissionIds = new Map(stored.map((p) => [p.code, p.id]));

      for (const definition of SYSTEM_ROLES) {
        const existing = await tx.role.findFirst({ where: { orgId: null, key: definition.key } });
        const fields = {
          name: definition.name,
          description: definition.description,
          userType: definition.userType,
          isSystem: true,
        };
        const role = existing
          ? await tx.role.update({ where: { id: existing.id }, data: fields })
          : await tx.role.create({ data: { id: newId(), key: definition.key, ...fields } });

        await tx.rolePermission.deleteMany({ where: { roleId: role.id } });
        await tx.rolePermission.createMany({
          data: Object.entries(definition.grants).map(([code, scope]) => {
            const permissionId = permissionIds.get(code);
            if (permissionId === undefined) throw new Error(`Unknown permission ${code}`);
            return { roleId: role.id, permissionId, scope };
          }),
        });
      }

      const settingExists = await tx.setting.findUnique({
        where: { scope_key: { scope: 'platform', key: SETTING_KEYS.candidateLogin } },
      });
      if (!settingExists) {
        await tx.setting.create({
          data: {
            scope: 'platform',
            key: SETTING_KEYS.candidateLogin,
            value: { ...DEFAULT_CANDIDATE_LOGIN_SETTINGS },
          },
        });
      }

      await seedMasters(tx);

      return {
        platformOrgId: platform.id,
        permissions: PERMISSION_CODES.length,
        roles: SYSTEM_ROLES.length,
      };
    },
    { timeout: 30_000 },
  );
}
