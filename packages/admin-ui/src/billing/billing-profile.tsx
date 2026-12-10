'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, PageHeading } from '@recruit/auth-ui';
import { type BillingProfile, BillingProfileSchema, INDIAN_STATES } from '@recruit/contracts';
import {
  Alert,
  Button,
  Card,
  CardContent,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input,
  Select,
  Skeleton,
  Textarea,
  toast,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

/** FR-ADM-09: our legal name, GSTIN, address and invoice prefix, printed on every invoice. */
export function BillingProfilePage({ backHref }: { backHref: string }) {
  const api = useApiClient();
  const query = useQuery({
    queryKey: ['admin', 'billing-profile'],
    queryFn: () => api.admin.billingProfile.get(),
  });
  return (
    <div className="grid max-w-3xl gap-6">
      <Link
        href={backHref}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> Invoices
      </Link>
      <PageHeading
        title="Our billing details"
        description="Printed on every invoice. Our state decides between CGST + SGST and IGST."
      />
      {query.isPending ? (
        <Skeleton className="h-96" />
      ) : query.isError ? (
        <Alert tone="error">{describeError(query.error)}</Alert>
      ) : (
        <ProfileForm initial={query.data} />
      )}
    </div>
  );
}

function ProfileForm({ initial }: { initial: BillingProfile | null }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [v, setV] = useState({
    legalName: initial?.legalName ?? '',
    gstin: initial?.gstin ?? '',
    pan: initial?.pan ?? '',
    line1: initial?.address.line1 ?? '',
    line2: initial?.address.line2 ?? '',
    city: initial?.address.city ?? '',
    state: initial?.address.state ?? '',
    pincode: initial?.address.pincode ?? '',
    invoicePrefix: initial?.invoicePrefix ?? 'INV',
    bankDetails: initial?.bankDetails ?? '',
  });
  const [issues, setIssues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) =>
    setV((cur) => ({ ...cur, [k]: e.target.value }));

  async function save() {
    const parsed = BillingProfileSchema.safeParse({
      legalName: v.legalName,
      gstin: v.gstin,
      pan: v.pan.trim() || null,
      address: {
        line1: v.line1,
        ...(v.line2.trim() ? { line2: v.line2 } : {}),
        city: v.city,
        state: v.state,
        pincode: v.pincode,
      },
      invoicePrefix: v.invoicePrefix,
      bankDetails: v.bankDetails.trim() || null,
    });
    if (!parsed.success) {
      setIssues(
        Object.fromEntries(parsed.error.issues.map((i) => [String(i.path.at(-1)), i.message])),
      );
      return;
    }
    setIssues({});
    setBusy(true);
    try {
      queryClient.setQueryData(
        ['admin', 'billing-profile'],
        await api.admin.billingProfile.update(parsed.data),
      );
      toast.success('Billing details saved');
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const field = (
    k: keyof typeof v,
    label: string,
    extra?: { hint?: string; placeholder?: string },
  ) => (
    <Field>
      <FieldLabel htmlFor={`bp-${k}`}>{label}</FieldLabel>
      <Input
        id={`bp-${k}`}
        value={v[k]}
        onChange={set(k)}
        placeholder={extra?.placeholder}
        aria-invalid={issues[k] ? true : undefined}
      />
      {extra?.hint ? <FieldDescription>{extra.hint}</FieldDescription> : null}
      <FieldError>{issues[k]}</FieldError>
    </Field>
  );

  return (
    <Card>
      <CardContent className="grid gap-4 pt-6 sm:grid-cols-2">
        <div className="sm:col-span-2">{field('legalName', 'Registered name')}</div>
        {field('gstin', 'GSTIN', { placeholder: '27AAPFU0939F1ZV' })}
        {field('pan', 'PAN (optional)')}
        <div className="sm:col-span-2">{field('line1', 'Address')}</div>
        <div className="sm:col-span-2">{field('line2', 'Address line 2 (optional)')}</div>
        {field('city', 'City')}
        <Field>
          <FieldLabel htmlFor="bp-state">State</FieldLabel>
          <Select id="bp-state" value={v.state} onChange={set('state')}>
            <option value="">Choose a state</option>
            {INDIAN_STATES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
          <FieldError>{issues.state}</FieldError>
        </Field>
        {field('pincode', 'PIN code')}
        {field('invoicePrefix', 'Invoice prefix', { hint: 'Numbers look like INV/2026-27/0001.' })}
        <Field className="sm:col-span-2">
          <FieldLabel htmlFor="bp-bank">Bank details for payment (optional)</FieldLabel>
          <Textarea
            id="bp-bank"
            rows={3}
            maxLength={500}
            value={v.bankDetails}
            onChange={set('bankDetails')}
          />
        </Field>
        <Button className="justify-self-start" loading={busy} onClick={() => void save()}>
          Save details
        </Button>
      </CardContent>
    </Card>
  );
}
