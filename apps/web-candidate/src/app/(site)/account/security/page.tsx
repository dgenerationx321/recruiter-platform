'use client';

import { useMe } from '@recruit/auth-client/react';
import {
  AccountSecurity,
  CalendarFeedCard,
  NotificationPreferencesCard,
  PageHeading,
} from '@recruit/auth-ui';
import { Card, CardContent, Skeleton } from '@recruit/ui';
import { PrivacyCard } from '../../../../components/privacy-card';

export default function SecurityPage() {
  const me = useMe();
  const user = me.data?.user;
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-6">
      <PageHeading
        title="Sign-in and security"
        description="How you sign in, the devices that are signed in, and how we reach you."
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
      <NotificationPreferencesCard />
      <CalendarFeedCard />
      <AccountSecurity signInHref="/login" />
      <PrivacyCard />
    </div>
  );
}
