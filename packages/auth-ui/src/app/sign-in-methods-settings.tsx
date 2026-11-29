'use client';

import { useApiClient } from '@recruit/auth-client/react';
import type { CandidateLoginSettings } from '@recruit/contracts';
import {
  Alert,
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
  Switch,
  toast,
} from '@recruit/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Mail, Smartphone } from 'lucide-react';
import type { ReactNode } from 'react';
import { describeError } from '../lib/errors';

const KEY = ['admin', 'settings', 'candidate-login'] as const;

/**
 * Admin control over how candidates sign in. SMS is optional: it stays off until the business
 * decides to use an SMS provider. At least one method must remain on.
 */
export function SignInMethodsSettings() {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const settings = useQuery({ queryKey: KEY, queryFn: () => api.admin.candidateLogin() });

  const update = useMutation({
    mutationFn: (next: CandidateLoginSettings) => api.admin.updateCandidateLogin(next),
    onMutate: async (next) => {
      await queryClient.cancelQueries({ queryKey: KEY });
      const previous = queryClient.getQueryData<CandidateLoginSettings>(KEY);
      queryClient.setQueryData(KEY, next);
      return { previous };
    },
    onError: (error, _next, context) => {
      if (context?.previous) queryClient.setQueryData(KEY, context.previous);
      toast.error(describeError(error));
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(KEY, saved);
      toast.success('Candidate sign-in methods saved');
    },
  });

  const value = settings.data;
  const onlyOne = value ? Number(value.smsOtp) + Number(value.emailOtp) === 1 : false;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Candidate sign-in</CardTitle>
        <CardDescription>
          Choose how candidates receive their one-time sign-in code. Changes apply immediately,
          including to codes already sent.
        </CardDescription>
      </CardHeader>
      <CardContent className="pt-3">
        {settings.isPending ? (
          <div className="grid gap-3">
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
          </div>
        ) : settings.isError || !value ? (
          <Alert tone="error">{describeError(settings.error)}</Alert>
        ) : (
          <div className="grid gap-3">
            <MethodRow
              id="email-otp"
              icon={<Mail />}
              title="Email code"
              description="Candidates get a 6-digit code by email. Works without any extra provider."
              checked={value.emailOtp}
              disabled={update.isPending || (onlyOne && value.emailOtp)}
              onChange={(emailOtp) => update.mutate({ ...value, emailOtp })}
            />
            <MethodRow
              id="sms-otp"
              icon={<Smartphone />}
              title="SMS code"
              badge={<Badge tone="accent">Provider not configured</Badge>}
              description="Candidates get the code by text message to an Indian mobile number. Until an SMS provider is connected, messages appear only in the worker log."
              checked={value.smsOtp}
              disabled={update.isPending || (onlyOne && value.smsOtp)}
              onChange={(smsOtp) => update.mutate({ ...value, smsOtp })}
            />
            {onlyOne ? (
              <p className="px-1 text-sm text-muted-foreground" id="methods-hint">
                At least one method must stay on, so the last enabled switch is locked.
              </p>
            ) : null}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function MethodRow({
  id,
  icon,
  title,
  badge,
  description,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  icon: ReactNode;
  title: string;
  badge?: ReactNode;
  description: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label
      htmlFor={id}
      className="flex cursor-pointer items-start gap-4 rounded-lg border p-4 transition-colors hover:bg-subtle has-disabled:cursor-default"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary [&_svg]:size-5">
        {icon}
      </span>
      <span className="grid min-w-0 flex-1 gap-1">
        <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">
          {title}
          {badge}
        </span>
        <span className="text-sm text-muted-foreground">{description}</span>
      </span>
      <Switch
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
        className="mt-2"
      />
    </label>
  );
}
