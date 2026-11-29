'use client';

import { useMe } from '@recruit/auth-client/react';
import { AccountSecurity, PageHeading, PortalGuard } from '@recruit/auth-ui';
import { Card, CardContent, Skeleton } from '@recruit/ui';

export default function AccountPage() {
  const me = useMe();
  const user = me.data?.user;
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <PortalGuard allow={['candidate']} signInHref="/login">
        <div className="grid gap-6">
          <PageHeading
            title="Your account"
            description="Your profile, applications and saved jobs will live here as the job board opens."
          />
          <Card>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              {me.isPending ? (
                <>
                  <Skeleton className="h-12" />
                  <Skeleton className="h-12" />
                </>
              ) : (
                <>
                  <div>
                    <p className="text-sm text-muted-foreground">Mobile</p>
                    <p className="font-semibold">{user?.phone ?? 'Not added yet'}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Email</p>
                    <p className="font-semibold break-all">{user?.email ?? 'Not added yet'}</p>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
          <AccountSecurity signInHref="/login" />
        </div>
      </PortalGuard>
    </div>
  );
}
