'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, ExportButton, PageHeading } from '@recruit/auth-ui';
import {
  formatPaise,
  INVOICE_STATUS_LABEL,
  INVOICE_STATUSES,
  type InvoiceListParams,
  type InvoiceStatus,
  type InvoiceSummary,
} from '@recruit/contracts';
import {
  Alert,
  Badge,
  BarList,
  Panel,
  StatTile,
  Button,
  type Column,
  DataTable,
  EmptyState,
  Select,
  Skeleton,
  Switch,
} from '@recruit/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, ReceiptIndianRupee, Settings2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { formatDay, INVOICE_TONE, invoiceTitle, shortRupees } from './format';

const PAGE_SIZE = 25;

/**
 * FR-ADM-09 / FR-CLI-13: the invoice list. Finance also sees the revenue summary (report 15)
 * and can filter by status or overdue; clients see their own issued invoices.
 */
export function InvoicesPage({ mode, basePath }: { mode: 'admin' | 'client'; basePath: string }) {
  const api = useApiClient();
  const [status, setStatus] = useState<InvoiceStatus | ''>('');
  const [overdue, setOverdue] = useState(false);
  const [page, setPage] = useState(1);
  const params: InvoiceListParams = {
    ...(status ? { status } : {}),
    ...(overdue ? { overdue: 'true' as const } : {}),
    page,
    pageSize: PAGE_SIZE,
  };
  const list = useQuery({
    queryKey: ['invoices', mode, params],
    queryFn: () =>
      mode === 'admin' ? api.admin.invoices.list(params) : api.client.invoices.list(params),
    placeholderData: keepPreviousData,
  });

  const columns: Column<InvoiceSummary>[] = [
    {
      key: 'no',
      header: 'Invoice',
      cell: (i) => (
        <Link href={`${basePath}/${i.id}`} className="font-medium hover:underline">
          {invoiceTitle(i)}
        </Link>
      ),
    },
    ...(mode === 'admin'
      ? [{ key: 'client', header: 'Client', cell: (i: InvoiceSummary) => i.client.name }]
      : []),
    {
      key: 'status',
      header: 'Status',
      cell: (i) => (
        <span className="flex flex-wrap gap-1">
          <Badge tone={INVOICE_TONE[i.status]}>{INVOICE_STATUS_LABEL[i.status]}</Badge>
          {i.overdue ? <Badge tone="danger">Overdue</Badge> : null}
        </span>
      ),
    },
    { key: 'issued', header: 'Issued', cell: (i) => formatDay(i.issueDate), hideOnMobile: true },
    { key: 'due', header: 'Due', cell: (i) => formatDay(i.dueDate) },
    {
      key: 'total',
      header: 'Total',
      align: 'right',
      cell: (i) => <span className="tabular-nums">{formatPaise(i.totalPaise)}</span>,
    },
    {
      key: 'balance',
      header: 'Balance',
      align: 'right',
      cell: (i) => <span className="tabular-nums">{formatPaise(i.balancePaise)}</span>,
    },
  ];

  const statuses =
    mode === 'admin' ? INVOICE_STATUSES : INVOICE_STATUSES.filter((s) => s !== 'draft');
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / PAGE_SIZE)) : 1;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeading
          title="Invoices"
          description={
            mode === 'admin'
              ? 'Placement invoices are drafted when a candidate joins. Check, issue and track payment here.'
              : 'Invoices for our placements, with what is still due.'
          }
        />
        {mode === 'admin' ? (
          <div className="flex flex-wrap gap-2">
            {/* The register for the accountant; the status filter carries over. */}
            <ExportButton
              key={status}
              start={() => api.admin.invoices.export({ status: status || null })}
            />
            <Button asChild variant="outline" size="sm">
              <Link href={`${basePath}/billing-details`}>
                <Settings2 aria-hidden /> Our billing details
              </Link>
            </Button>
          </div>
        ) : null}
      </div>

      {mode === 'admin' ? <RevenueSummaryView /> : null}

      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Status</span>
          <Select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as InvoiceStatus | '');
              setPage(1);
            }}
            className="w-40"
          >
            <option value="">All</option>
            {statuses.map((s) => (
              <option key={s} value={s}>
                {INVOICE_STATUS_LABEL[s]}
              </option>
            ))}
          </Select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <Switch
            checked={overdue}
            onCheckedChange={(v) => {
              setOverdue(v);
              setPage(1);
            }}
          />
          Overdue only
        </label>
      </div>

      {list.isError ? (
        <Alert tone="error" title="Invoices could not be loaded">
          {describeError(list.error)}
        </Alert>
      ) : (
        <DataTable
          caption="Invoices"
          columns={columns}
          rows={list.data?.items ?? []}
          rowKey={(i) => i.id}
          loading={list.isPending}
          empty={
            <EmptyState
              icon={<ReceiptIndianRupee />}
              title="No invoices"
              description={
                status || overdue
                  ? 'Nothing matches these filters.'
                  : mode === 'admin'
                    ? 'Invoices appear here as candidates join, or raise one from a client’s page.'
                    : 'Invoices appear here once they are issued.'
              }
            />
          }
        />
      )}
      {pages > 1 ? (
        <nav aria-label="Pages" className="flex items-center justify-end gap-2 text-sm">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            <ChevronLeft aria-hidden /> Previous
          </Button>
          <span className="tabular-nums text-muted-foreground">
            Page {page} of {pages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next <ChevronRight aria-hidden />
          </Button>
        </nav>
      ) : null}
    </div>
  );
}

/** Report 15: invoiced, collected, outstanding, ageing and who owes most. */
function RevenueSummaryView() {
  const api = useApiClient();
  const revenue = useQuery({
    queryKey: ['invoices', 'revenue'],
    queryFn: () => api.admin.invoices.revenue(),
  });
  if (revenue.isPending) return <Skeleton className="h-48" />;
  if (revenue.isError) {
    return <Alert tone="error">{describeError(revenue.error)}</Alert>;
  }
  const r = revenue.data;
  const late = r.ageing.filter((a) => a.bucket !== 'current').reduce((n, a) => n + a.paise, 0);
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Invoiced"
          value={shortRupees(r.invoicedPaise)}
          hint={formatPaise(r.invoicedPaise)}
        />
        <StatTile
          label="Collected"
          value={shortRupees(r.collectedPaise)}
          hint={formatPaise(r.collectedPaise)}
        />
        <StatTile
          label="Outstanding"
          value={shortRupees(r.outstandingPaise)}
          hint={
            r.creditedPaise > 0
              ? `After ${formatPaise(r.creditedPaise)} in credit notes`
              : formatPaise(r.outstandingPaise)
          }
        />
        <StatTile
          label="Overdue"
          value={shortRupees(late)}
          tone={late > 0 ? 'alert' : 'default'}
          hint={formatPaise(late)}
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Outstanding by age">
          <BarList
            label="Outstanding amount by days past due"
            valueLabel="Amount"
            format={shortRupees}
            empty="Nothing outstanding."
            data={r.ageing.map((a) => ({
              label: a.label,
              value: a.paise,
              note: formatPaise(a.paise),
            }))}
          />
        </Panel>
        <Panel title="Outstanding by client">
          <BarList
            label="Outstanding amount by client"
            valueLabel="Amount"
            format={shortRupees}
            empty="Nothing outstanding."
            data={r.byClient
              .filter((c) => c.outstandingPaise > 0)
              .slice(0, 8)
              .map((c) => ({
                label: c.name,
                value: c.outstandingPaise,
                note: `Invoiced ${formatPaise(c.invoicedPaise)}`,
              }))}
          />
        </Panel>
      </div>
    </div>
  );
}
