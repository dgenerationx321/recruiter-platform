'use client';

import { useApiClient, useCan } from '@recruit/auth-client/react';
import { formatPaise, INVOICE_STATUS_LABEL } from '@recruit/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
} from '@recruit/ui';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { formatDay, INVOICE_TONE, invoiceTitle } from './format';
import { InvoiceLinesDialog } from './invoice-dialogs';

/** The client's latest invoices on its page, with a way to raise one by hand. */
export function ClientInvoicesCard({
  orgId,
  basePath = '/admin/invoices',
}: {
  orgId: string;
  basePath?: string;
}) {
  const api = useApiClient();
  const router = useRouter();
  const canRead = useCan('billing.invoice.read', 'all');
  const canManage = useCan('billing.invoice.manage', 'all');
  const [open, setOpen] = useState(false);
  const query = useQuery({
    queryKey: ['invoices', 'admin', { clientOrgId: orgId, pageSize: 5 }],
    queryFn: () => api.admin.invoices.list({ clientOrgId: orgId, pageSize: 5 }),
    enabled: canRead,
  });
  if (!canRead) return null;
  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <CardTitle>Invoices</CardTitle>
          <CardDescription>
            The latest five. Placement invoices are drafted when a candidate joins.
          </CardDescription>
        </div>
        {canManage ? (
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus aria-hidden /> New invoice
          </Button>
        ) : null}
      </CardHeader>
      <CardContent>
        {query.isPending ? (
          <Skeleton className="h-20" />
        ) : !query.data || query.data.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">No invoices yet.</p>
        ) : (
          <ul className="grid gap-2">
            {query.data.items.map((i) => (
              <li key={i.id}>
                <Link
                  href={`${basePath}/${i.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm hover:bg-muted/50"
                >
                  <span className="grid gap-0.5">
                    <span className="font-medium">{invoiceTitle(i)}</span>
                    <span className="text-muted-foreground">Due {formatDay(i.dueDate)}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="tabular-nums">{formatPaise(i.totalPaise)}</span>
                    <Badge tone={INVOICE_TONE[i.status]}>{INVOICE_STATUS_LABEL[i.status]}</Badge>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {query.data && query.data.total > 5 ? (
          <Link href={basePath} className="mt-3 inline-block text-sm font-medium hover:underline">
            All {query.data.total} invoices
          </Link>
        ) : null}
      </CardContent>
      {open ? (
        <InvoiceLinesDialog
          open
          onOpenChange={setOpen}
          clientOrgId={orgId}
          onSaved={(inv) => router.push(`${basePath}/${inv.id}`)}
        />
      ) : null}
    </Card>
  );
}
