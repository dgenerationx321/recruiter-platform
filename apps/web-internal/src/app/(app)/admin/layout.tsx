'use client';

import { AdminShell } from '@recruit/admin-ui';
import { useCan } from '@recruit/auth-client/react';
import {
  Building2,
  Database,
  KeyRound,
  MessageSquareText,
  ScrollText,
  UsersRound,
  UserCog,
} from 'lucide-react';
import type { ReactNode } from 'react';

export default function AdminLayout({ children }: { children: ReactNode }) {
  const canReadOrgs = useCan('organizations.org.read');
  const canReadUsers = useCan('iam.user.read', 'all');
  const canReadTeams = useCan('organizations.team.read');
  const canManageSettings = useCan('settings.setting.manage', 'all');
  const canManageMasters = useCan('masters.master.manage', 'all');
  const canReadAudit = useCan('audit.log.read', 'all');
  const canManageTemplates = useCan('communications.template.manage');
  return (
    <AdminShell
      nav={[
        { href: '/admin/orgs', label: 'Clients', icon: <Building2 />, visible: canReadOrgs },
        { href: '/admin/users', label: 'Users', icon: <UserCog />, visible: canReadUsers },
        { href: '/admin/teams', label: 'Teams', icon: <UsersRound />, visible: canReadTeams },
        {
          href: '/admin/masters',
          label: 'Master data',
          icon: <Database />,
          visible: canManageMasters,
        },
        {
          href: '/admin/templates',
          label: 'Message templates',
          icon: <MessageSquareText />,
          visible: canManageTemplates,
        },
        {
          href: '/admin/audit-logs',
          label: 'Audit log',
          icon: <ScrollText />,
          visible: canReadAudit,
        },
        {
          href: '/admin/settings/sign-in',
          label: 'Sign-in methods',
          icon: <KeyRound />,
          visible: canManageSettings,
        },
      ]}
    >
      {children}
    </AdminShell>
  );
}
