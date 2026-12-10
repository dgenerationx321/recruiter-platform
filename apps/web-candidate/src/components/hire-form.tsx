'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import { PublicLeadRequestSchema } from '@recruit/contracts';
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Field,
  FieldError,
  FieldLabel,
  Input,
  Textarea,
} from '@recruit/ui';
import { CheckCircle2 } from 'lucide-react';
import { useState } from 'react';

const EMPTY = {
  companyName: '',
  contactName: '',
  email: '',
  phone: '',
  city: '',
  openings: '',
  hiringNeeds: '',
  website: '',
};

/** FR-BD-01: the "Hire with us" form. The hidden `website` field catches bots. */
export function HireForm() {
  const api = useApiClient();
  const [v, setV] = useState(EMPTY);
  const [issues, setIssues] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) =>
    setV((cur) => ({ ...cur, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = PublicLeadRequestSchema.safeParse({
      ...v,
      openings: v.openings.trim() ? Number(v.openings) : null,
    });
    if (!parsed.success) {
      setIssues(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setIssues({});
    setError(null);
    setBusy(true);
    try {
      await api.public.submitLead(parsed.data);
      setSent(true);
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <Card className="self-start">
        <CardContent className="grid justify-items-start gap-3 pt-6">
          <CheckCircle2 className="size-8 text-success" aria-hidden />
          <h2 className="text-xl font-semibold">Thanks, we have your details</h2>
          <p className="text-muted-foreground">
            Someone from our team will call or email you within one working day.
          </p>
        </CardContent>
      </Card>
    );
  }

  const field = (
    k: keyof typeof EMPTY,
    label: string,
    props: React.ComponentProps<typeof Input> = {},
  ) => (
    <Field>
      <FieldLabel htmlFor={`hire-${k}`}>{label}</FieldLabel>
      <Input
        id={`hire-${k}`}
        value={v[k]}
        onChange={set(k)}
        aria-invalid={issues[k] ? true : undefined}
        {...props}
      />
      <FieldError>{issues[k]}</FieldError>
    </Field>
  );

  return (
    <Card className="self-start">
      <CardHeader>
        <CardTitle>Tell us about your hiring</CardTitle>
        <CardDescription>
          No commitment. We only use these details to get back to you.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={(e) => void submit(e)} className="grid gap-4">
          {error ? <Alert tone="error">{error}</Alert> : null}
          {field('companyName', 'Company', { autoComplete: 'organization' })}
          {field('contactName', 'Your name', { autoComplete: 'name' })}
          {field('email', 'Work email', { type: 'email', autoComplete: 'email' })}
          <div className="grid gap-4 sm:grid-cols-2">
            {field('phone', 'Phone (optional)', { type: 'tel', autoComplete: 'tel' })}
            {field('city', 'City (optional)', { autoComplete: 'address-level2' })}
          </div>
          {field('openings', 'How many people? (optional)', { inputMode: 'numeric' })}
          <Field>
            <FieldLabel htmlFor="hire-hiringNeeds">Roles you are hiring for (optional)</FieldLabel>
            <Textarea
              id="hire-hiringNeeds"
              rows={4}
              maxLength={2000}
              value={v.hiringNeeds}
              onChange={set('hiringNeeds')}
            />
          </Field>
          <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
            <label htmlFor="hire-website">Website</label>
            <input
              id="hire-website"
              tabIndex={-1}
              autoComplete="off"
              value={v.website}
              onChange={set('website')}
            />
          </div>
          <Button type="submit" loading={busy}>
            Send
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
