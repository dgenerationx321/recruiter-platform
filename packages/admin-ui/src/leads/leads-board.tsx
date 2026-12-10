'use client';

import { useApiClient, useCan } from '@recruit/auth-client/react';
import { describeError, PageHeading, relativeTime } from '@recruit/auth-ui';
import {
  CreateLeadRequestSchema,
  LEAD_SOURCE_LABEL,
  LEAD_SOURCES,
  LEAD_STAGE_LABEL,
  LEAD_STAGES,
  type LeadItem,
  type LeadListParams,
  type LeadSource,
  type LeadStage,
} from '@recruit/contracts';
import {
  Alert,
  Badge,
  Button,
  cn,
  type Column,
  DataTable,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  EmptyState,
  Field,
  FieldError,
  FieldLabel,
  Input,
  Select,
  Switch,
  Textarea,
  toast,
} from '@recruit/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Handshake, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useDeferredValue, useState } from 'react';
import { LEAD_TONE } from './lead-format';

/** FR-BD-02: the lead pipeline, filtered by stage, owner and text. */
export function LeadsBoard({ basePath = '/leads' }: { basePath?: string }) {
  const api = useApiClient();
  const canManage = useCan('leads.lead.manage');
  const [stage, setStage] = useState<LeadStage | null>(null);
  const [mine, setMine] = useState(false);
  const [q, setQ] = useState('');
  const query = useDeferredValue(q.trim());
  const [creating, setCreating] = useState(false);
  const params: LeadListParams = {
    ...(stage ? { stage } : {}),
    ...(mine ? { mine: 'true' as const } : {}),
    ...(query ? { q: query } : {}),
  };
  const board = useQuery({
    queryKey: ['leads', params],
    queryFn: () => api.internal.leads.board(params),
    placeholderData: keepPreviousData,
  });

  const columns: Column<LeadItem>[] = [
    {
      key: 'company',
      header: 'Company',
      cell: (l) => (
        <Link href={`${basePath}/${l.id}`} className="grid gap-0.5 hover:underline">
          <span className="font-medium">{l.companyName}</span>
          <span className="text-sm text-muted-foreground">{l.contactName}</span>
        </Link>
      ),
    },
    {
      key: 'stage',
      header: 'Stage',
      cell: (l) => <Badge tone={LEAD_TONE[l.stage]}>{LEAD_STAGE_LABEL[l.stage]}</Badge>,
    },
    {
      key: 'owner',
      header: 'Owner',
      cell: (l) => l.owner?.name ?? <span className="text-muted-foreground">Unassigned</span>,
    },
    {
      key: 'source',
      header: 'Source',
      cell: (l) => LEAD_SOURCE_LABEL[l.source],
      hideOnMobile: true,
    },
    {
      key: 'follow',
      header: 'Follow up',
      cell: (l) => l.nextFollowUpOn ?? '—',
      hideOnMobile: true,
    },
    {
      key: 'updated',
      header: 'Updated',
      align: 'right',
      cell: (l) => relativeTime(l.updatedAt),
      hideOnMobile: true,
    },
  ];

  const counts = board.data?.counts;
  const total = counts ? LEAD_STAGES.reduce((n, s) => n + counts[s], 0) : null;
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeading
          title="Leads"
          description="Employers who asked us to hire for them, from the website or our own outreach."
        />
        {canManage ? (
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden /> New lead
          </Button>
        ) : null}
      </div>

      <div role="group" aria-label="Stage" className="flex flex-wrap gap-2">
        {[null, ...LEAD_STAGES].map((s) => {
          const active = stage === s;
          const n = s === null ? total : (counts?.[s] ?? null);
          return (
            <button
              key={s ?? 'all'}
              type="button"
              aria-pressed={active}
              onClick={() => setStage(s)}
              className={cn(
                'inline-flex h-9 items-center gap-2 rounded-full border px-3 text-sm font-medium transition-colors',
                active
                  ? 'border-primary bg-primary-soft text-primary-soft-foreground'
                  : 'hover:bg-muted',
              )}
            >
              {s ? LEAD_STAGE_LABEL[s] : 'All'}
              {n !== null ? <span className="tabular-nums text-muted-foreground">{n}</span> : null}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <div className="relative w-full max-w-xs">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            aria-label="Search leads"
            placeholder="Company, contact or email"
            className="pl-9"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={mine} onCheckedChange={setMine} />
          Only mine
        </label>
      </div>

      {board.isError ? (
        <Alert tone="error" title="Leads could not be loaded">
          {describeError(board.error)}
        </Alert>
      ) : (
        <DataTable
          caption="Leads"
          columns={columns}
          rows={board.data?.items ?? []}
          rowKey={(l) => l.id}
          loading={board.isPending}
          empty={
            <EmptyState
              icon={<Handshake />}
              title="No leads here"
              description={
                stage || mine || query
                  ? 'Nothing matches these filters.'
                  : 'Leads from the "Hire with us" form appear here.'
              }
            />
          }
        />
      )}
      {creating ? <NewLeadDialog basePath={basePath} onClose={() => setCreating(false)} /> : null}
    </div>
  );
}

function NewLeadDialog({ basePath, onClose }: { basePath: string; onClose: () => void }) {
  const api = useApiClient();
  const router = useRouter();
  const [v, setV] = useState({
    companyName: '',
    contactName: '',
    email: '',
    phone: '',
    city: '',
    hiringNeeds: '',
  });
  const [source, setSource] = useState<LeadSource>('outbound');
  const [issues, setIssues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) =>
    setV((cur) => ({ ...cur, [k]: e.target.value }));

  async function save() {
    const parsed = CreateLeadRequestSchema.safeParse({ ...v, source });
    if (!parsed.success) {
      setIssues(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setBusy(true);
    try {
      const lead = await api.internal.leads.create(parsed.data);
      toast.success('Lead added');
      router.push(`${basePath}/${lead.id}`);
    } catch (e) {
      toast.error(describeError(e));
      setBusy(false);
    }
  }

  const field = (k: keyof typeof v, label: string, type = 'text') => (
    <Field>
      <FieldLabel htmlFor={`nl-${k}`}>{label}</FieldLabel>
      <Input
        id={`nl-${k}`}
        type={type}
        value={v[k]}
        onChange={set(k)}
        aria-invalid={issues[k] ? true : undefined}
      />
      <FieldError>{issues[k]}</FieldError>
    </Field>
  );

  return (
    <Dialog open onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent>
        <DialogHeader title="New lead" description="It is assigned to you." />
        <DialogBody className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">{field('companyName', 'Company')}</div>
          {field('contactName', 'Contact name')}
          {field('email', 'Email', 'email')}
          {field('phone', 'Phone (optional)', 'tel')}
          {field('city', 'City (optional)')}
          <Field className="sm:col-span-2">
            <FieldLabel htmlFor="nl-source">Source</FieldLabel>
            <Select
              id="nl-source"
              value={source}
              onChange={(e) => setSource(e.target.value as LeadSource)}
            >
              {LEAD_SOURCES.map((s) => (
                <option key={s} value={s}>
                  {LEAD_SOURCE_LABEL[s]}
                </option>
              ))}
            </Select>
          </Field>
          <Field className="sm:col-span-2">
            <FieldLabel htmlFor="nl-needs">Hiring needs (optional)</FieldLabel>
            <Textarea
              id="nl-needs"
              rows={3}
              maxLength={2000}
              value={v.hiringNeeds}
              onChange={set('hiringNeeds')}
            />
          </Field>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => void save()}>
            Add lead
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
