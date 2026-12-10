// ── Executive dashboard (docs/prd.md §7.1; reports 15 and 16) ──

export interface ExecutiveMonth {
  /** YYYY-MM */
  month: string;
  /** "Dec 2026" */
  label: string;
  hires: number;
  invoicedPaise: number;
  collectedPaise: number;
}

export interface ExecutiveClient {
  id: string;
  name: string;
  hires: number;
  invoicedPaise: number;
}

/** Founders' view: money, hires, clients, fill rate and AI cost, with a 6-month trend. */
export interface ExecutiveDashboard {
  asOf: string;
  hiresThisMonth: number;
  hiresLast12Months: number;
  activeClients: number;
  openJobs: number;
  openPositions: number;
  /** Of jobs closed in the last 12 months, the % filled (rather than cancelled). */
  fillRate: number | null;
  invoicedLast12MonthsPaise: number;
  collectedLast12MonthsPaise: number;
  outstandingPaise: number;
  /** Report 16: accepted offers not yet joined × the fee under the client's contract. */
  forecast: { offers: number; feePaise: number; withoutContract: number };
  ai: { runsThisMonth: number; costUsdThisMonth: number };
  months: ExecutiveMonth[];
  topClients: ExecutiveClient[];
}

const MONTH_LABEL = new Intl.DateTimeFormat('en-IN', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** The last `n` months ending with the month of `isoDay`, oldest first. */
export function lastMonths(isoDay: string, n: number): Array<{ month: string; label: string }> {
  const y = Number(isoDay.slice(0, 4));
  const m = Number(isoDay.slice(5, 7)) - 1;
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m - (n - 1 - i), 1));
    return { month: d.toISOString().slice(0, 7), label: MONTH_LABEL.format(d) };
  });
}
