'use client';

import { AdminShell } from '@recruit/admin-ui';
import { useCan } from '@recruit/auth-client/react';
import {
  Bot,
  Building2,
  ShieldCheck,
  ToggleRight,
  Database,
  Globe,
  KeyRound,
  MessageSquareText,
  Plug,
  ReceiptIndianRupee,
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
  const canReadRoles = useCan('iam.role.read', 'all');
  const canReadInvoices = useCan('billing.invoice.read', 'all');
  const canManageCms = useCan('cms.content.manage', 'all');
  return (
    <AdminShell
      nav={[
        { href: '/admin/orgs', label: 'Clients', icon: <Building2 />, visible: canReadOrgs },
        {
          href: '/admin/invoices',
          label: 'Invoices',
          icon: <ReceiptIndianRupee />,
          visible: canReadInvoices,
        },
        { href: '/admin/users', label: 'Users', icon: <UserCog />, visible: canReadUsers },
        { href: '/admin/teams', label: 'Teams', icon: <UsersRound />, visible: canReadTeams },
        {
          href: '/admin/masters',
          label: 'Master data',
          icon: <Database />,
          visible: canManageMasters,
        },
        {
          href: '/admin/site',
          label: 'Job board content',
          icon: <Globe />,
          visible: canManageCms,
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
        { href: '/admin/roles', label: 'Roles', icon: <ShieldCheck />, visible: canReadRoles },
        {
          href: '/admin/settings/ai',
          label: 'AI settings',
          icon: <Bot />,
          visible: canManageSettings,
        },
        {
          href: '/admin/settings/features',
          label: 'Features',
          icon: <ToggleRight />,
          visible: canManageSettings,
        },
        {
          href: '/admin/integrations',
          label: 'Integrations',
          icon: <Plug />,
          visible: canManageSettings,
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
