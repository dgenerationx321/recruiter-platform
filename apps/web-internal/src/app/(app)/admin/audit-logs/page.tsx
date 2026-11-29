'use client';

import { AuditLogViewer } from '@recruit/admin-ui';
import { PageHeading } from '@recruit/auth-ui';

export default function AuditLogsPage() {
  return (
    <>
      <PageHeading
        title="Audit log"
        description="Every sign-in, permission change and edit to clients and master data, newest first. Times are in IST."
      />
      <AuditLogViewer />
    </>
  );
}
