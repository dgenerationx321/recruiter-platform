'use client';

import { useApiClient, useCan, useMe } from '@recruit/auth-client/react';
import { describeError, formatIstDateTime } from '@recruit/auth-ui';
import {
  LEAD_SOURCE_LABEL,
  LEAD_STAGE_LABEL,
  type LeadDetail,
  type LeadStage,
  OPEN_LEAD_STAGES,
} from '@recruit/contracts';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  Field,
  FieldError,
  FieldLabel,
  Input,
  Select,
  Skeleton,
  Textarea,
  toast,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Building2, Mail, Phone, Trophy } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { LEAD_TONE } from './lead-format';

/** One lead: contact, stage, owner, follow-up date, notes, and converting it into a client. */
export function LeadDetailView({ id, backHref = '/leads' }: { id: string; backHref?: string }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const me = useMe();
  const scopeAll = useCan('leads.lead.manage', 'all');
  const canManage = useCan('leads.lead.manage');
  const canConvert = useCan('organizations.org.manage', 'all');
  const key = ['leads', 'detail', id];
  const query = useQuery({ queryKey: key, queryFn: () => api.internal.leads.get(id) });
  const owners = useQuery({
    queryKey: ['leads', 'owners'],
    queryFn: () => api.internal.leads.owners(),
    enabled: scopeAll,
  });
  const [losing, setLosing] = useState(false);
  const [converting, setConverting] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  if (query.isPending) return <Skeleton className="h-96" />;
  if (query.isError) {
    return (
      <Alert tone="error" title="This lead could not be loaded">
        {describeError(query.error)}
      </Alert>
    );
  }
  const lead = query.data;
  const userId = me.data?.user.id ?? null;
  const mayEdit = canManage && (scopeAll || lead.owner === null || lead.owner.id === userId);
  const closed = lead.stage === 'won';
  const saved = (next: LeadDetail) => {
    queryClient.setQueryData(key, next);
    void queryClient.invalidateQueries({ queryKey: ['leads'], exact: false });
  };

  async function patch(body: Parameters<typeof api.internal.leads.update>[1], done: string) {
    setBusy(true);
    try {
      saved(await api.internal.leads.update(lead.id, body));
      toast.success(done);
      return true;
    } catch (e) {
      toast.error(describeError(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function addNote() {
    if (!note.trim()) return;
    setBusy(true);
    try {
      saved(await api.internal.leads.note(lead.id, { body: note }));
      setNote('');
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-6">
      <Link
        href={backHref}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> Leads
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="text-2xl font-semibold tracking-[-0.02em]">{lead.companyName}</h1>
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Badge tone={LEAD_TONE[lead.stage]}>{LEAD_STAGE_LABEL[lead.stage]}</Badge>
            {LEAD_SOURCE_LABEL[lead.source]} · added {formatIstDateTime(lead.createdAt)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {mayEdit && !closed && lead.owner === null && userId ? (
            <Button
              variant="outline"
              loading={busy}
              onClick={() =>
                void patch({ version: lead.version, ownerId: userId }, 'Lead is yours')
              }
            >
              Take this lead
            </Button>
          ) : null}
          {mayEdit && canConvert && !closed ? (
            <Button onClick={() => setConverting(true)}>
              <Trophy aria-hidden /> Won: make a client
            </Button>
          ) : null}
          {closed && lead.convertedOrgId ? (
            <Button asChild variant="outline">
              <Link href={`/admin/orgs/${lead.convertedOrgId}`}>
                <Building2 aria-hidden /> Open the client
              </Link>
            </Button>
          ) : null}
        </div>
      </div>

      {lead.stage === 'lost' && lead.lostReason ? (
        <Alert tone="warning" title="Lost">
          {lead.lostReason}
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Card>
          <CardHeader>
            <CardTitle>Notes</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            {lead.hiringNeeds ? (
              <div className="rounded-lg bg-muted/60 p-3 text-sm whitespace-pre-line">
                <p className="mb-1 font-medium">Hiring needs</p>
                {lead.hiringNeeds}
              </div>
            ) : null}
            {mayEdit ? (
              <div className="grid gap-2">
                <label htmlFor="lead-note" className="text-sm font-medium">
                  Add a note
                </label>
                <Textarea
                  id="lead-note"
                  rows={3}
                  maxLength={2000}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
                <Button
                  size="sm"
                  className="justify-self-end"
                  loading={busy}
                  disabled={!note.trim()}
                  onClick={() => void addNote()}
                >
                  Save note
                </Button>
              </div>
            ) : null}
            {lead.notes.length === 0 ? (
              <p className="text-sm text-muted-foreground">No notes yet.</p>
            ) : (
              <ol className="grid gap-3">
                {lead.notes.map((n) => (
                  <li key={n.id} className="grid gap-1 border-t pt-3 text-sm">
                    <span className="text-muted-foreground">
                      {n.author?.name ?? 'Website form'} · {formatIstDateTime(n.createdAt)}
                    </span>
                    <span className="whitespace-pre-line">{n.body}</span>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>

        <div className="grid content-start gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Contact</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2 text-sm">
              <p className="font-medium">{lead.contactName}</p>
              <a
                href={`mailto:${lead.email}`}
                className="inline-flex items-center gap-2 hover:underline"
              >
                <Mail className="size-4" aria-hidden /> {lead.email}
              </a>
              {lead.phone ? (
                <a
                  href={`tel:${lead.phone}`}
                  className="inline-flex items-center gap-2 hover:underline"
                >
                  <Phone className="size-4" aria-hidden /> {lead.phone}
                </a>
              ) : null}
              {lead.city ? <p className="text-muted-foreground">{lead.city}</p> : null}
              {lead.openings ? (
                <p className="text-muted-foreground">{lead.openings} openings</p>
              ) : null}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Pipeline</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              <Field>
                <FieldLabel htmlFor="lead-stage">Stage</FieldLabel>
                <Select
                  id="lead-stage"
                  value={lead.stage}
                  disabled={!mayEdit || closed || busy}
                  onChange={(e) => {
                    const to = e.target.value as Exclude<LeadStage, 'won'>;
                    if (to === 'lost') setLosing(true);
                    else
                      void patch(
                        { version: lead.version, stage: to },
                        `Moved to ${LEAD_STAGE_LABEL[to]}`,
                      );
                  }}
                >
                  {closed ? <option value="won">Won</option> : null}
                  {OPEN_LEAD_STAGES.map((s) => (
                    <option key={s} value={s}>
                      {LEAD_STAGE_LABEL[s]}
                    </option>
                  ))}
                  <option value="lost">Lost</option>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="lead-owner">Owner</FieldLabel>
                {scopeAll && !closed ? (
                  <Select
                    id="lead-owner"
                    value={lead.owner?.id ?? ''}
                    disabled={busy}
                    onChange={(e) =>
                      void patch(
                        { version: lead.version, ownerId: e.target.value || null },
                        'Owner changed',
                      )
                    }
                  >
                    <option value="">Unassigned</option>
                    {(owners.data ?? []).map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.fullName ?? o.email}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <p id="lead-owner" className="text-sm">
                    {lead.owner?.name ?? 'Unassigned'}
                  </p>
                )}
              </Field>
              <Field>
                <FieldLabel htmlFor="lead-follow">Next follow-up</FieldLabel>
                <Input
                  id="lead-follow"
                  type="date"
                  value={lead.nextFollowUpOn ?? ''}
                  disabled={!mayEdit || closed || busy}
                  onChange={(e) =>
                    void patch(
                      { version: lead.version, nextFollowUpOn: e.target.value || null },
                      'Follow-up date saved',
                    )
                  }
                />
              </Field>
            </CardContent>
          </Card>
        </div>
      </div>

      {losing ? (
        <LostDialog
          busy={busy}
          onClose={() => setLosing(false)}
          onConfirm={async (reason) => {
            if (
              await patch(
                { version: lead.version, stage: 'lost', lostReason: reason },
                'Marked as lost',
              )
            )
              setLosing(false);
          }}
        />
      ) : null}
      {converting ? (
        <ConvertDialog lead={lead} onClose={() => setConverting(false)} onSaved={saved} />
      ) : null}
    </div>
  );
}

function LostDialog({
  busy,
  onClose,
  onConfirm,
}: {
  busy: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog open onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent>
        <DialogHeader title="Mark as lost?" description="You can reopen it later." />
        <DialogBody>
          <Field>
            <FieldLabel htmlFor="lost-reason">Why was it lost?</FieldLabel>
            <Input
              id="lost-reason"
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <FieldError>{error}</FieldError>
          </Field>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            loading={busy}
            onClick={() => {
              if (reason.trim().length < 3) {
                setError('Say why it was lost');
                return;
              }
              void onConfirm(reason.trim());
            }}
          >
            Mark as lost
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ConvertDialog({
  lead,
  onClose,
  onSaved,
}: {
  lead: LeadDetail;
  onClose: () => void;
  onSaved: (lead: LeadDetail) => void;
}) {
  const api = useApiClient();
  const [name, setName] = useState(lead.companyName);
  const [legalName, setLegalName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function convert() {
    if (name.trim().length < 2) {
      setError('Enter the client name');
      return;
    }
    setBusy(true);
    try {
      onSaved(
        await api.internal.leads.convert(lead.id, {
          version: lead.version,
          name: name.trim(),
          ...(legalName.trim() ? { legalName: legalName.trim() } : {}),
        }),
      );
      toast.success(`${name.trim()} is now a client`);
      onClose();
    } catch (e) {
      setError(describeError(e));
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent>
        <DialogHeader
          title="Make this lead a client"
          description="Creates the client company. Add its GSTIN, billing address, contract and users on the client's page next."
        />
        <DialogBody className="grid gap-4">
          <Field>
            <FieldLabel htmlFor="cv-name">Client name</FieldLabel>
            <Input id="cv-name" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="cv-legal">Registered name (optional)</FieldLabel>
            <Input id="cv-legal" value={legalName} onChange={(e) => setLegalName(e.target.value)} />
          </Field>
          <FieldError>{error}</FieldError>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => void convert()}>
            Create client
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
