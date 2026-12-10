'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, PageHeading } from '@recruit/auth-ui';
import { formatPaise } from '@recruit/contracts';
import { Alert, BarList, Panel, Skeleton, StatTile } from '@recruit/ui';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';

/** ₹1.4L, ₹2.3Cr, ₹45,000: short money for tiles and bars; exact amounts sit in hints. */
function short(paise: number): string {
  const r = paise / 100;
  const trim = (n: number) => n.toFixed(2).replace(/\.?0+$/, '');
  if (r >= 1_00_00_000) return `₹${trim(r / 1_00_00_000)}Cr`;
  if (r >= 1_00_000) return `₹${trim(r / 1_00_000)}L`;
  return `₹${Math.round(r).toLocaleString('en-IN')}`;
}

const usd = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'USD' });

/** Founders' view (docs/prd.md §7.1): money, hires, clients, fill rate and AI cost. */
export function ExecutiveDashboardView({ backHref = '/reports' }: { backHref?: string }) {
  const api = useApiClient();
  const query = useQuery({
    queryKey: ['reports', 'executive'],
    queryFn: () => api.internal.reports.executive(),
  });

  return (
    <div className="grid gap-6">
      <Link
        href={backHref}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> Reports
      </Link>
      <PageHeading
        title="Business overview"
        description="Revenue, hires and clients across the whole business. Money is with GST, in the last 12 months unless it says otherwise."
      />
      {query.isPending ? (
        <Skeleton className="h-96" />
      ) : query.isError ? (
        <Alert tone="error" title="The overview could not be loaded">
          {describeError(query.error)}
        </Alert>
      ) : (
        <Body data={query.data} />
      )}
    </div>
  );
}

function Body({
  data: d,
}: {
  data: Awaited<ReturnType<ReturnType<typeof useApiClient>['internal']['reports']['executive']>>;
}) {
  return (
    <>
      <section aria-label="Money" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Invoiced"
          value={short(d.invoicedLast12MonthsPaise)}
          hint={formatPaise(d.invoicedLast12MonthsPaise)}
        />
        <StatTile
          label="Collected"
          value={short(d.collectedLast12MonthsPaise)}
          hint={formatPaise(d.collectedLast12MonthsPaise)}
        />
        <StatTile
          label="Outstanding now"
          value={short(d.outstandingPaise)}
          hint={formatPaise(d.outstandingPaise)}
        />
        <StatTile
          label="Expected from joinings"
          value={short(d.forecast.feePaise)}
          hint={
            d.forecast.withoutContract > 0
              ? `${d.forecast.offers} accepted offers; ${d.forecast.withoutContract} without a contract`
              : `${d.forecast.offers} accepted offers, fee before GST`
          }
        />
      </section>
      <section aria-label="Hiring" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Hires this month"
          value={d.hiresThisMonth}
          hint={`${d.hiresLast12Months} in 12 months`}
        />
        <StatTile label="Active clients" value={d.activeClients} hint="With a live or paused job" />
        <StatTile
          label="Open positions"
          value={d.openPositions}
          hint={`Across ${d.openJobs} jobs`}
        />
        <StatTile
          label="Fill rate"
          value={d.fillRate === null ? null : `${d.fillRate}%`}
          hint="Closed jobs that were filled"
        />
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Hires by month">
          <BarList
            label="Hires in each of the last six months"
            valueLabel="Hires"
            empty="No hires in the last six months."
            data={d.months.map((m) => ({ label: m.label, value: m.hires }))}
          />
        </Panel>
        <Panel title="Invoiced by month">
          <BarList
            label="Amount invoiced in each of the last six months"
            valueLabel="Invoiced"
            format={short}
            empty="Nothing invoiced in the last six months."
            data={d.months.map((m) => ({
              label: m.label,
              value: m.invoicedPaise,
              note: `Collected ${formatPaise(m.collectedPaise)}`,
            }))}
          />
        </Panel>
        <Panel title="Top clients" description="By amount invoiced in the last 12 months.">
          <BarList
            label="Top clients by amount invoiced"
            valueLabel="Invoiced"
            format={short}
            empty="No invoices yet."
            data={d.topClients.map((c) => ({
              label: c.name,
              value: c.invoicedPaise,
              note: `${c.hires} ${c.hires === 1 ? 'hire' : 'hires'}`,
            }))}
          />
        </Panel>
        <Panel title="AI this month">
          <div className="grid grid-cols-2 gap-3">
            <StatTile label="Runs" value={d.ai.runsThisMonth} />
            <StatTile
              label="Cost"
              value={usd.format(d.ai.costUsdThisMonth)}
              hint="See AI settings for the cap"
            />
          </div>
        </Panel>
      </div>
    </>
  );
}
