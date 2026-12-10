'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, PageHeading } from '@recruit/auth-ui';
import {
  type AiSettings,
  AiSettingsSchema,
  FEATURE_FLAGS,
  type FeatureFlag,
  type FeatureFlags,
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
  Skeleton,
  Switch,
  toast,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

const usd = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 2,
});

/** FR-ADM-08: AI mode, score thresholds, monthly spend cap and this month's usage. */
export function AiSettingsPage() {
  const api = useApiClient();
  const settings = useQuery({
    queryKey: ['admin', 'ai-settings'],
    queryFn: () => api.admin.aiSettings(),
  });
  const usage = useQuery({ queryKey: ['admin', 'ai-usage'], queryFn: () => api.admin.aiUsage() });
  return (
    <div className="grid max-w-3xl gap-6">
      <PageHeading
        title="AI settings"
        description="How screening uses AI, where its score lines sit, and what it may cost each month."
      />
      {settings.isPending ? (
        <Skeleton className="h-64" />
      ) : settings.isError ? (
        <Alert tone="error" title="Settings could not be loaded">
          {describeError(settings.error)}
        </Alert>
      ) : (
        <AiForm key={JSON.stringify(settings.data)} initial={settings.data} />
      )}
      <Card>
        <CardHeader>
          <CardTitle>This month</CardTitle>
          <CardDescription>Every model call is logged with its cost.</CardDescription>
        </CardHeader>
        <CardContent>
          {usage.isPending ? (
            <Skeleton className="h-24" />
          ) : usage.isError ? (
            <p className="text-sm text-destructive">{describeError(usage.error)}</p>
          ) : (
            <div className="grid gap-3">
              <p className="text-2xl font-semibold tabular-nums">
                {usd.format(usage.data.costUsd)}{' '}
                <span className="text-sm font-normal text-muted-foreground">
                  {usage.data.runs} runs
                </span>
              </p>
              {usage.data.byFeature.length > 0 ? (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-muted-foreground">
                      <th className="py-1 font-medium">Feature</th>
                      <th className="py-1 text-right font-medium">Runs</th>
                      <th className="py-1 text-right font-medium">Cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {usage.data.byFeature.map((f) => (
                      <tr key={f.feature} className="border-t">
                        <td className="py-1.5">{f.feature.replace(/_/g, ' ')}</td>
                        <td className="py-1.5 text-right tabular-nums">{f.runs}</td>
                        <td className="py-1.5 text-right tabular-nums">{usd.format(f.costUsd)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : null}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function AiForm({ initial }: { initial: AiSettings }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState(initial.mode);
  const [strong, setStrong] = useState(String(initial.strongThreshold));
  const [possible, setPossible] = useState(String(initial.possibleThreshold));
  const [cap, setCap] = useState(
    initial.monthlySpendCapUsd === null ? '' : String(initial.monthlySpendCapUsd),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function save() {
    const parsed = AiSettingsSchema.safeParse({
      mode,
      strongThreshold: Number(strong),
      possibleThreshold: Number(possible),
      monthlySpendCapUsd: cap.trim() === '' ? null : Number(cap),
    });
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      queryClient.setQueryData(
        ['admin', 'ai-settings'],
        await api.admin.updateAiSettings(parsed.data),
      );
      toast.success('AI settings saved');
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardContent className="grid gap-5 pt-6">
        <Field>
          <FieldLabel htmlFor="ai-mode">Mode</FieldLabel>
          <Select
            id="ai-mode"
            value={mode}
            onChange={(e) => setMode(e.target.value as AiSettings['mode'])}
          >
            <option value="auto">Use the AI model</option>
            <option value="rules">Rules only (no model calls)</option>
          </Select>
          <FieldDescription>
            Rules only scores candidates and drafts with built-in logic: no cost, less nuance.
          </FieldDescription>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="ai-strong">Strong fit from</FieldLabel>
            <Input
              id="ai-strong"
              inputMode="numeric"
              value={strong}
              onChange={(e) => setStrong(e.target.value)}
            />
            <FieldError>{errors.strongThreshold}</FieldError>
          </Field>
          <Field>
            <FieldLabel htmlFor="ai-possible">Possible fit from</FieldLabel>
            <Input
              id="ai-possible"
              inputMode="numeric"
              value={possible}
              onChange={(e) => setPossible(e.target.value)}
            />
            <FieldError>{errors.possibleThreshold}</FieldError>
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor="ai-cap">Monthly spend cap (USD)</FieldLabel>
          <Input
            id="ai-cap"
            inputMode="decimal"
            placeholder="No cap"
            value={cap}
            onChange={(e) => setCap(e.target.value)}
          />
          <FieldDescription>
            Once reached, the rules stand in until the month ends.
          </FieldDescription>
          <FieldError>{errors.monthlySpendCapUsd}</FieldError>
        </Field>
        <Button className="justify-self-start" loading={busy} onClick={() => void save()}>
          Save
        </Button>
      </CardContent>
    </Card>
  );
}

/** FR-ADM-12: switch features off platform-wide. */
export function FeatureFlagsPage() {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const flags = useQuery({ queryKey: ['admin', 'features'], queryFn: () => api.admin.features() });

  async function toggle(key: FeatureFlag, value: boolean) {
    if (!flags.data) return;
    const next: FeatureFlags = { ...flags.data, [key]: value };
    queryClient.setQueryData(['admin', 'features'], next);
    try {
      queryClient.setQueryData(['admin', 'features'], await api.admin.updateFeatures(next));
      void queryClient.invalidateQueries({ queryKey: ['features'] });
      toast.success(value ? 'Turned on' : 'Turned off');
    } catch (e) {
      queryClient.setQueryData(['admin', 'features'], flags.data);
      toast.error(describeError(e));
    }
  }

  return (
    <div className="grid max-w-3xl gap-6">
      <PageHeading
        title="Features"
        description="Turn features off for everyone, for example while a provider is being set up."
      />
      <Card>
        <CardContent className="grid gap-1 pt-4">
          {flags.isPending ? (
            <Skeleton className="h-48" />
          ) : flags.isError ? (
            <p className="text-sm text-destructive">{describeError(flags.error)}</p>
          ) : (
            (Object.keys(FEATURE_FLAGS) as FeatureFlag[]).map((key) => (
              <label
                key={key}
                htmlFor={`flag-${key}`}
                className="flex cursor-pointer items-center justify-between gap-4 py-3"
              >
                <span className="text-sm font-medium">{FEATURE_FLAGS[key]}</span>
                <Switch
                  id={`flag-${key}`}
                  checked={flags.data[key]}
                  onCheckedChange={(v) => void toggle(key, v)}
                />
              </label>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
