'use client';

import { useApiClient, useCan } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import {
  type ContractItem,
  ContractRequestSchema,
  describeFee,
  FEE_TYPE_LABEL,
  FEE_TYPES,
  type FeeType,
  istToday,
} from '@recruit/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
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
  toast,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useId, useState } from 'react';

const day = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(`${iso}T00:00:00.000Z`));

/** FR-ADM-02: the client's contracts over time; one applies on any day. */
export function ContractsCard({ orgId }: { orgId: string }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const canManage = useCan('billing.contract.manage', 'all');
  const canRead = useCan('billing.contract.read');
  const key = ['admin', 'contracts', orgId];
  const query = useQuery({
    queryKey: key,
    queryFn: () => api.admin.contracts.list(orgId),
    enabled: canRead,
  });
  const [editing, setEditing] = useState<ContractItem | 'new' | null>(null);
  if (!canRead) return null;

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <CardTitle>Contracts</CardTitle>
          <CardDescription>
            Fee, replacement guarantee and payment terms. Joinings and invoices use the one in
            force.
          </CardDescription>
        </div>
        {canManage ? (
          <Button size="sm" onClick={() => setEditing('new')}>
            <Plus aria-hidden /> Add contract
          </Button>
        ) : null}
      </CardHeader>
      <CardContent>
        {query.isPending ? (
          <Skeleton className="h-20" />
        ) : query.isError ? (
          <p className="text-sm text-destructive">{describeError(query.error)}</p>
        ) : query.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No contract yet. Joinings use a 90-day guarantee until one is added.
          </p>
        ) : (
          <ul className="grid gap-2">
            {query.data.map((c) => (
              <li
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"
              >
                <span className="grid gap-0.5">
                  <span className="font-medium">{describeFee(c)}</span>
                  <span className="text-muted-foreground">
                    {day(c.validFrom)} – {c.validTo ? day(c.validTo) : 'open-ended'} ·{' '}
                    {c.replacementDays}-day replacement · paid in {c.paymentTermsDays} days
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  {c.active ? <Badge tone="success">In force</Badge> : null}
                  {canManage ? (
                    <Button size="sm" variant="ghost" onClick={() => setEditing(c)}>
                      Edit
                    </Button>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <ContractDialog
        key={editing === 'new' ? 'new' : (editing?.id ?? 'none')}
        orgId={orgId}
        contract={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          void queryClient.invalidateQueries({ queryKey: key });
          setEditing(null);
        }}
      />
    </Card>
  );
}

function ContractDialog({
  orgId,
  contract,
  onClose,
  onSaved,
}: {
  orgId: string;
  contract: ContractItem | 'new' | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const api = useApiClient();
  const id = useId();
  const c = contract && contract !== 'new' ? contract : null;
  const [feeType, setFeeType] = useState<FeeType>(c?.feeType ?? 'percent');
  const [percent, setPercent] = useState(c?.feePercentBp ? String(c.feePercentBp / 100) : '8.33');
  const [amount, setAmount] = useState(c?.feeAmountPaise ? String(c.feeAmountPaise / 100) : '');
  const [replacement, setReplacement] = useState(String(c?.replacementDays ?? 90));
  const [terms, setTerms] = useState(String(c?.paymentTermsDays ?? 30));
  const [from, setFrom] = useState(c?.validFrom ?? istToday());
  const [to, setTo] = useState(c?.validTo ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function save() {
    const parsed = ContractRequestSchema.safeParse({
      feeType,
      feePercent: feeType === 'percent' ? Number(percent) : null,
      feeAmountRupees: feeType === 'percent' ? null : Number(amount),
      replacementDays: Number(replacement),
      paymentTermsDays: Number(terms),
      validFrom: from,
      validTo: to || null,
    });
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await (c
        ? api.admin.contracts.update(c.id, { ...parsed.data, version: c.version })
        : api.admin.contracts.create(orgId, parsed.data));
      toast.success('Contract saved');
      onSaved();
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={contract !== null} onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent>
        <DialogHeader
          title={c ? 'Edit contract' : 'Add a contract'}
          description="Periods cannot overlap."
        />
        <DialogBody className="grid gap-4">
          <Field>
            <FieldLabel htmlFor={`${id}-type`}>Fee</FieldLabel>
            <Select
              id={`${id}-type`}
              value={feeType}
              onChange={(e) => setFeeType(e.target.value as FeeType)}
            >
              {FEE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {FEE_TYPE_LABEL[t]}
                </option>
              ))}
            </Select>
          </Field>
          {feeType === 'percent' ? (
            <Field>
              <FieldLabel htmlFor={`${id}-pct`}>Percent of annual CTC</FieldLabel>
              <Input
                id={`${id}-pct`}
                inputMode="decimal"
                value={percent}
                onChange={(e) => setPercent(e.target.value)}
              />
              <FieldError>{errors.feePercent}</FieldError>
            </Field>
          ) : (
            <Field>
              <FieldLabel htmlFor={`${id}-amt`}>
                {feeType === 'fixed' ? 'Rupees per hire' : 'Rupees per month'}
              </FieldLabel>
              <Input
                id={`${id}-amt`}
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
              <FieldError>{errors.feeAmountRupees}</FieldError>
            </Field>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor={`${id}-rep`}>Replacement guarantee (days)</FieldLabel>
              <Input
                id={`${id}-rep`}
                inputMode="numeric"
                value={replacement}
                onChange={(e) => setReplacement(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-terms`}>Payment terms (days)</FieldLabel>
              <Input
                id={`${id}-terms`}
                inputMode="numeric"
                value={terms}
                onChange={(e) => setTerms(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-from`}>Valid from</FieldLabel>
              <Input
                id={`${id}-from`}
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-to`}>Valid to (optional)</FieldLabel>
              <Input
                id={`${id}-to`}
                type="date"
                value={to}
                min={from}
                onChange={(e) => setTo(e.target.value)}
              />
              <FieldError>{errors.validTo}</FieldError>
            </Field>
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => void save()}>
            Save contract
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
