import { Injectable } from '@nestjs/common';
import {
  type ExecutiveDashboard,
  istToday,
  lastMonths,
  placementFeePaise,
} from '@recruit/contracts';
import { RequestContext } from '@recruit/server-core';
import { ContractDirectory } from '../../billing';
import { ClientDirectory } from '../../organizations';
import { ExecutiveRepository } from '../infra/executive.repository';
import { pct } from './period';

const monthOf = (d: Date | null) => (d ? d.toISOString().slice(0, 7) : '');

/**
 * The executive dashboard (docs/prd.md §7.1): revenue, hires, active clients, fill rate, AI
 * spend, a six-month trend and the joining forecast (report 16).
 */
@Injectable()
export class ExecutiveUseCase {
  constructor(
    private readonly repository: ExecutiveRepository,
    private readonly contracts: ContractDirectory,
    private readonly clients: ClientDirectory,
  ) {}

  async dashboard(): Promise<ExecutiveDashboard> {
    const { orgId } = RequestContext.requireActor();
    const org = orgId ?? (await this.clients.platformOrgId());
    const today = istToday();
    const months12 = lastMonths(today, 12);
    const months6 = months12.slice(-6);
    const from12 = `${months12[0]?.month ?? today.slice(0, 7)}-01`;
    const thisMonth = today.slice(0, 7);
    const yearAgo = new Date(`${from12}T00:00:00+05:30`);
    const monthStart = new Date(`${thisMonth}-01T00:00:00+05:30`);

    const [hires, open, closed, invoices, payments, outstanding, pending, ai] = await Promise.all([
      this.repository.hires(org, from12),
      this.repository.openJobs(org),
      this.repository.closedJobs(org, yearAgo),
      this.repository.invoices(org, from12),
      this.repository.payments(org, from12),
      this.repository.outstanding(org),
      this.repository.pendingOffers(org),
      this.repository.aiThisMonth(monthStart),
    ]);

    // Forecast: each pending offer priced by the contract in force today.
    let feePaise = 0;
    let withoutContract = 0;
    const contractCache = new Map<string, Awaited<ReturnType<ContractDirectory['activeOn']>>>();
    for (const o of pending) {
      if (!contractCache.has(o.clientOrgId)) {
        contractCache.set(o.clientOrgId, await this.contracts.activeOn(o.clientOrgId, today));
      }
      const c = contractCache.get(o.clientOrgId);
      if (!c) withoutContract += 1;
      else feePaise += placementFeePaise(c, Number(o.offeredCtcPaise));
    }

    const byClient = new Map<string, { hires: number; invoiced: number }>();
    const bump = (id: string, h: number, inv: number) => {
      const c = byClient.get(id) ?? { hires: 0, invoiced: 0 };
      c.hires += h;
      c.invoiced += inv;
      byClient.set(id, c);
    };
    hires.forEach((h) => bump(h.clientOrgId, 1, 0));
    invoices.forEach((i) => bump(i.clientOrgId, 0, Number(i.totalPaise)));
    const top = [...byClient.entries()]
      .sort((a, b) => b[1].invoiced - a[1].invoiced || b[1].hires - a[1].hires)
      .slice(0, 5);
    const names = await this.clients.findMany(top.map(([id]) => id));

    return {
      asOf: today,
      hiresThisMonth: hires.filter((h) => monthOf(h.joinedOn) === thisMonth).length,
      hiresLast12Months: hires.length,
      activeClients: open.clients,
      openJobs: open.jobs,
      openPositions: open.positions,
      fillRate: pct(closed.filled, closed.filled + closed.cancelled),
      invoicedLast12MonthsPaise: invoices.reduce((n, i) => n + Number(i.totalPaise), 0),
      collectedLast12MonthsPaise: payments.reduce((n, p) => n + Number(p.amountPaise), 0),
      outstandingPaise: outstanding,
      forecast: { offers: pending.length, feePaise, withoutContract },
      ai: { runsThisMonth: ai.runs, costUsdThisMonth: Math.round(ai.costMicroUsd / 10_000) / 100 },
      months: months6.map(({ month, label }) => ({
        month,
        label,
        hires: hires.filter((h) => monthOf(h.joinedOn) === month).length,
        invoicedPaise: invoices
          .filter((i) => monthOf(i.issueDate) === month)
          .reduce((n, i) => n + Number(i.totalPaise), 0),
        collectedPaise: payments
          .filter((p) => monthOf(p.receivedOn) === month)
          .reduce((n, p) => n + Number(p.amountPaise), 0),
      })),
      topClients: top.map(([id, c]) => ({
        id,
        name: names.get(id)?.name ?? 'Client',
        hires: c.hires,
        invoicedPaise: c.invoiced,
      })),
    };
  }
}
