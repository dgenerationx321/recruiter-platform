'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useApiClient } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import {
  BillingAddressSchema,
  checkGstin,
  GstinSchema,
  INDIAN_STATES,
  type OrgDetail,
} from '@recruit/contracts';
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input,
  Select,
} from '@recruit/ui';
import { useQuery } from '@tanstack/react-query';
import { CircleCheck } from 'lucide-react';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';

/** Form shape: every input is a string; empty means "not provided". */
const formSchema = z
  .object({
    name: z.string().trim().min(2, 'Enter the company name').max(200),
    legalName: z.string().trim().max(200),
    gstin: z.string(),
    website: z.string().trim().max(255),
    accountManagerId: z.string(),
    line1: z.string().trim().max(200),
    line2: z.string().trim().max(200),
    city: z.string().trim().max(100),
    state: z.string(),
    pincode: z.string().trim(),
  })
  .superRefine((v, ctx) => {
    if (v.gstin.trim()) {
      const parsed = GstinSchema.safeParse(v.gstin);
      if (!parsed.success) {
        ctx.addIssue({
          code: 'custom',
          path: ['gstin'],
          message: parsed.error.issues[0]?.message ?? 'Invalid GSTIN',
        });
      }
    }
    const anyAddress = Boolean(v.line1 || v.line2 || v.city || v.state || v.pincode);
    if (anyAddress) {
      const parsed = BillingAddressSchema.safeParse({
        line1: v.line1,
        line2: v.line2 || undefined,
        city: v.city,
        state: v.state,
        pincode: v.pincode,
      });
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          ctx.addIssue({ code: 'custom', path: issue.path, message: issue.message });
        }
      }
    }
  });
export type OrgFormValues = z.infer<typeof formSchema>;

export interface OrgPayload {
  name: string;
  legalName: string | null;
  gstin: string | null;
  website: string | null;
  accountManagerId: string | null;
  billingAddress: z.infer<typeof BillingAddressSchema> | null;
}

function toPayload(v: OrgFormValues): OrgPayload {
  const hasAddress = Boolean(v.line1 || v.city || v.state || v.pincode);
  return {
    name: v.name.trim(),
    legalName: v.legalName.trim() || null,
    gstin: v.gstin.trim() ? v.gstin.replace(/\s/g, '').toUpperCase() : null,
    website: v.website.trim() || null,
    accountManagerId: v.accountManagerId || null,
    billingAddress: hasAddress
      ? {
          line1: v.line1,
          ...(v.line2 ? { line2: v.line2 } : {}),
          city: v.city,
          state: v.state,
          pincode: v.pincode,
        }
      : null,
  };
}

function defaults(org?: OrgDetail): OrgFormValues {
  return {
    name: org?.name ?? '',
    legalName: org?.legalName ?? '',
    gstin: org?.gstin ?? '',
    website: org?.website ?? '',
    accountManagerId: org?.accountManager?.id ?? '',
    line1: org?.billingAddress?.line1 ?? '',
    line2: org?.billingAddress?.line2 ?? '',
    city: org?.billingAddress?.city ?? '',
    state: org?.billingAddress?.state ?? '',
    pincode: org?.billingAddress?.pincode ?? '',
  };
}

/** Create or edit a client's profile. GSTIN is checked as you type (format + checksum). */
export function OrgForm({
  org,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  org?: OrgDetail;
  submitLabel: string;
  onSubmit: (payload: OrgPayload) => Promise<void>;
  onCancel: () => void;
}) {
  const api = useApiClient();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<OrgFormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: defaults(org),
    mode: 'onTouched',
  });
  const { errors, isSubmitting } = form.formState;
  const gstin = useWatch({ control: form.control, name: 'gstin' }).replace(/\s/g, '').toUpperCase();
  const gstinOk = gstin.length === 15 && checkGstin(gstin) === null;

  const managers = useQuery({
    queryKey: ['admin', 'users', 'account-managers'],
    queryFn: () =>
      api.admin.users.list({ roleKey: 'account_manager', status: 'active', limit: 100 }),
  });

  const submit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await onSubmit(toPayload(values));
    } catch (e) {
      setError(describeError(e));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });

  const text = (
    name: keyof OrgFormValues,
    label: string,
    props: Record<string, unknown> = {},
    hint?: string,
  ) => (
    <Field>
      <FieldLabel htmlFor={`org-${name}`}>{label}</FieldLabel>
      <Input
        id={`org-${name}`}
        aria-invalid={errors[name] ? true : undefined}
        aria-describedby={
          [hint ? `org-${name}-hint` : '', errors[name] ? `org-${name}-error` : '']
            .join(' ')
            .trim() || undefined
        }
        {...props}
        {...form.register(name)}
      />
      {hint ? <FieldDescription id={`org-${name}-hint`}>{hint}</FieldDescription> : null}
      <FieldError id={`org-${name}-error`}>{errors[name]?.message}</FieldError>
    </Field>
  );

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="grid gap-6">
      {error ? <Alert tone="error">{error}</Alert> : null}

      <Card>
        <CardHeader>
          <CardTitle>Company</CardTitle>
          <CardDescription>How the client appears to your team and on invoices.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 sm:grid-cols-2">
          {text('name', 'Display name', { autoComplete: 'organization' })}
          {text('legalName', 'Registered name', {}, 'As on the GST certificate, for invoices.')}
          <Field>
            <FieldLabel htmlFor="org-gstin">GSTIN</FieldLabel>
            <div className="relative">
              <Input
                id="org-gstin"
                className="pr-10 font-mono tracking-wide uppercase"
                maxLength={18}
                autoCapitalize="characters"
                spellCheck={false}
                aria-invalid={errors.gstin ? true : undefined}
                aria-describedby={errors.gstin ? 'org-gstin-error' : 'org-gstin-hint'}
                {...form.register('gstin')}
              />
              {gstinOk ? (
                <CircleCheck
                  className="absolute top-1/2 right-3 size-4 -translate-y-1/2 text-success"
                  aria-label="Valid GSTIN"
                />
              ) : null}
            </div>
            {errors.gstin ? (
              <FieldError id="org-gstin-error">{errors.gstin.message}</FieldError>
            ) : (
              <FieldDescription id="org-gstin-hint">
                Optional. 15 characters, checked as you type.
              </FieldDescription>
            )}
          </Field>
          {text('website', 'Website', {
            inputMode: 'url',
            autoCapitalize: 'none',
            placeholder: 'acme.in',
          })}
          <Field className="sm:col-span-2">
            <FieldLabel htmlFor="org-accountManagerId">Account manager</FieldLabel>
            <Select
              id="org-accountManagerId"
              disabled={managers.isPending}
              aria-describedby="org-am-hint"
              {...form.register('accountManagerId')}
            >
              <option value="">Unassigned</option>
              {managers.data?.items.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.fullName ?? user.email}
                </option>
              ))}
            </Select>
            <FieldDescription id="org-am-hint">
              Owns the relationship and approves this client&apos;s job descriptions.
            </FieldDescription>
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Billing address</CardTitle>
          <CardDescription>Optional now; needed before the first invoice.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            {text('line1', 'Address line 1', { autoComplete: 'address-line1' })}
          </div>
          <div className="sm:col-span-2">
            {text('line2', 'Address line 2 (optional)', { autoComplete: 'address-line2' })}
          </div>
          {text('city', 'City', { autoComplete: 'address-level2' })}
          <Field>
            <FieldLabel htmlFor="org-state">State or UT</FieldLabel>
            <Select
              id="org-state"
              aria-invalid={errors.state ? true : undefined}
              aria-describedby={errors.state ? 'org-state-error' : undefined}
              {...form.register('state')}
            >
              <option value="">Choose…</option>
              {INDIAN_STATES.map((state) => (
                <option key={state} value={state}>
                  {state}
                </option>
              ))}
            </Select>
            <FieldError id="org-state-error">{errors.state?.message}</FieldError>
          </Field>
          {text('pincode', 'PIN code', {
            inputMode: 'numeric',
            autoComplete: 'postal-code',
            maxLength: 6,
          })}
        </CardContent>
      </Card>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" loading={isSubmitting}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
