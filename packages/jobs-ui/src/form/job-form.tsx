'use client';

import { fieldIssues } from '@recruit/admin-ui';
import { useApiClient } from '@recruit/auth-client/react';
import { describeError, useFeature } from '@recruit/auth-ui';
import {
  EMPLOYMENT_TYPE_LABEL,
  EMPLOYMENT_TYPES,
  JOB_LIMITS,
  JOB_PRIORITIES,
  JOB_PRIORITY_LABEL,
  WORK_MODE_LABEL,
  WORK_MODES,
} from '@recruit/contracts';
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  cn,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input,
  Select,
  toast,
} from '@recruit/ui';
import {
  Building2,
  Check,
  Circle,
  Eye,
  EyeOff,
  Globe2,
  Lock,
  MapPin,
  Sparkles,
  X,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { RichTextEditor } from '../components/rich-text-editor';
import { SearchCombobox } from '../components/search-combobox';
import {
  type AnyJobDetail,
  formDefaults,
  formField,
  type JobFormMode,
  type JobFormValues,
  toPayload,
  validate,
} from './job-form-model';
import { QuestionsField } from './questions-field';
import { JdDraftDialog } from './jd-draft-dialog';
import { SkillsField } from './skills-field';

export type JobFormIntent = 'draft' | 'submit' | 'publish' | 'save';
export type JobPayload = ReturnType<typeof toPayload>;

export interface JobFormAction {
  intent: JobFormIntent;
  label: string;
  primary?: boolean;
}

/**
 * Create or edit a requisition (FR-CLI-03, FR-REC-02). The same form serves both portals;
 * `mode="internal"` adds the client picker, priority, SLA and the "internal only" visibility.
 * Errors from the shared schema and from the API land next to the field they belong to.
 */
export function JobForm({
  mode,
  job,
  actions,
  onSubmit,
  onCancel,
}: {
  mode: JobFormMode;
  job?: AnyJobDetail;
  actions: JobFormAction[];
  onSubmit: (payload: JobPayload, intent: JobFormIntent) => Promise<void>;
  onCancel: () => void;
}) {
  const api = useApiClient();
  const form = useForm<JobFormValues>({ defaultValues: formDefaults(job) });
  const [errors, setErrors] = useState<Map<string, string>>(new Map());
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState<JobFormIntent | null>(null);
  const [drafting, setDrafting] = useState(false);
  const draftsOn = useFeature('jdDrafts');
  const values = useWatch({ control: form.control }) as JobFormValues;
  const locations = useFieldArray({ control: form.control, name: 'locations', keyName: 'key' });

  const err = (field: string) => errors.get(field);
  const describe = (field: string, hint?: boolean) =>
    [hint ? `job-${field}-hint` : '', err(field) ? `job-${field}-error` : '']
      .filter(Boolean)
      .join(' ') || undefined;

  async function run(intent: JobFormIntent) {
    const current = form.getValues();
    const found = validate(current, mode);
    setErrors(found);
    setFormError(null);
    if (found.size > 0) {
      setFormError('Some details need attention. They are marked below.');
      focusFirst(found);
      return;
    }
    setBusy(intent);
    try {
      await onSubmit(toPayload(current, mode), intent);
    } catch (error) {
      const issues = fieldIssues(error);
      if (issues.length > 0) {
        const mapped = new Map(issues.map((issue) => [formField(issue.path), issue.message]));
        setErrors(mapped);
        focusFirst(mapped);
      }
      setFormError(describeError(error));
    } finally {
      setBusy(null);
    }
  }

  const checklist: { label: string; done: boolean }[] = [
    ...(mode === 'internal' ? [{ label: 'Client', done: Boolean(values.client) }] : []),
    { label: 'Job title', done: values.title.trim().length >= 3 },
    { label: 'Description', done: values.description.replace(/<[^>]*>/g, '').trim().length >= 50 },
    { label: 'Experience range', done: Boolean(values.minExpYears && values.maxExpYears) },
    { label: 'Skills', done: values.skills.length > 0 },
    {
      label: values.workMode === 'remote' ? 'Location (optional)' : 'Location',
      done: values.workMode === 'remote' || values.locations.length > 0,
    },
    { label: 'Salary range (optional)', done: Boolean(values.minCtcLakhs || values.maxCtcLakhs) },
  ];

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void run(actions.find((a) => a.primary)?.intent ?? actions[0]?.intent ?? 'save');
      }}
      className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start"
    >
      <div className="grid min-w-0 gap-6">
        {formError ? <Alert tone="error">{formError}</Alert> : null}

        <Section title="Role" description="The basics candidates see first.">
          <div className="grid gap-5 sm:grid-cols-2">
            {mode === 'internal' ? (
              <Field className="sm:col-span-2">
                <FieldLabel htmlFor="job-client">Client</FieldLabel>
                {values.client ? (
                  <div className="flex h-11 items-center gap-3 rounded-md border bg-subtle px-3">
                    <Building2 className="size-4 text-muted-foreground" aria-hidden />
                    <span className="flex-1 truncate font-medium">{values.client.name}</span>
                    {!job ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => form.setValue('client', null)}
                      >
                        Change
                      </Button>
                    ) : null}
                  </div>
                ) : (
                  <SearchCombobox
                    id="job-client"
                    queryKey={['jobs', 'clients']}
                    search={(q) => api.internal.jobs.clients({ q, limit: 10 })}
                    onSelect={(option) =>
                      form.setValue('client', { id: option.id, name: option.name })
                    }
                    placeholder="Search clients"
                    invalid={Boolean(err('client'))}
                    describedBy={describe('client')}
                  />
                )}
                <FieldError id="job-client-error">{err('client')}</FieldError>
              </Field>
            ) : null}

            <Field className="sm:col-span-2">
              <FieldLabel htmlFor="job-title">Job title</FieldLabel>
              <Input
                id="job-title"
                placeholder="Senior Java Developer"
                aria-invalid={err('title') ? true : undefined}
                aria-describedby={describe('title')}
                {...form.register('title')}
              />
              <FieldError id="job-title-error">{err('title')}</FieldError>
            </Field>

            <Field>
              <FieldLabel htmlFor="job-employmentType">Employment type</FieldLabel>
              <Select id="job-employmentType" {...form.register('employmentType')}>
                {EMPLOYMENT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {EMPLOYMENT_TYPE_LABEL[type]}
                  </option>
                ))}
              </Select>
            </Field>

            <Field>
              <FieldLabel htmlFor="job-openings">Openings</FieldLabel>
              <Input
                id="job-openings"
                inputMode="numeric"
                aria-invalid={err('openings') ? true : undefined}
                aria-describedby={describe('openings')}
                {...form.register('openings')}
              />
              <FieldError id="job-openings-error">{err('openings')}</FieldError>
            </Field>

            <fieldset className="grid gap-1.5 sm:col-span-2">
              <legend className="mb-1.5 text-sm font-semibold">Work mode</legend>
              <Controller
                control={form.control}
                name="workMode"
                render={({ field }) => (
                  <div role="radiogroup" aria-label="Work mode" className="grid grid-cols-3 gap-2">
                    {WORK_MODES.map((mode) => (
                      <label
                        key={mode}
                        className={cn(
                          'flex h-11 cursor-pointer items-center justify-center rounded-md border text-sm font-semibold transition-colors has-focus-visible:outline-2 has-focus-visible:outline-ring',
                          field.value === mode
                            ? 'border-primary bg-primary-soft text-primary-soft-foreground'
                            : 'border-input bg-card hover:bg-subtle',
                        )}
                      >
                        <input
                          type="radio"
                          className="sr-only"
                          name="workMode"
                          value={mode}
                          checked={field.value === mode}
                          onChange={() => field.onChange(mode)}
                        />
                        {WORK_MODE_LABEL[mode]}
                      </label>
                    ))}
                  </div>
                )}
              />
            </fieldset>

            <Field>
              <FieldLabel htmlFor="job-closesOn">Application deadline</FieldLabel>
              <Input
                id="job-closesOn"
                type="date"
                aria-invalid={err('closesOn') ? true : undefined}
                aria-describedby={describe('closesOn', true)}
                {...form.register('closesOn')}
              />
              {err('closesOn') ? (
                <FieldError id="job-closesOn-error">{err('closesOn')}</FieldError>
              ) : (
                <FieldDescription id="job-closesOn-hint">Optional.</FieldDescription>
              )}
            </Field>
          </div>
        </Section>

        <Section
          title="Job description"
          description="Responsibilities, team, and what a great first year looks like."
        >
          {draftsOn ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="justify-self-start"
              onClick={() => setDrafting(true)}
            >
              <Sparkles aria-hidden /> Draft with AI
            </Button>
          ) : null}
          <JdDraftDialog
            open={drafting}
            onOpenChange={setDrafting}
            mode={mode}
            initial={{
              title: values.title,
              minExpYears: values.minExpYears,
              maxExpYears: values.maxExpYears,
              workMode: values.workMode,
            }}
            onUse={async (draft) => {
              form.setValue('description', draft.html, { shouldDirty: true });
              // Suggested skills that exist in master data join the list.
              const have = new Set(form.getValues('skills').map((s) => s.name.toLowerCase()));
              const added: JobFormValues['skills'] = [];
              for (const s of draft.skills) {
                if (have.has(s.name.toLowerCase())) continue;
                const options = await api.masters
                  .lookup('skills', { q: s.name, limit: 5 })
                  .catch(() => []);
                const hit = options.find((o) => o.name.toLowerCase() === s.name.toLowerCase());
                if (hit) {
                  added.push({ id: hit.id, name: hit.name, isMustHave: s.mustHave, weight: 3 });
                  have.add(hit.name.toLowerCase());
                }
              }
              if (added.length > 0) {
                form.setValue(
                  'skills',
                  [...form.getValues('skills'), ...added].slice(0, JOB_LIMITS.skills),
                  { shouldDirty: true },
                );
              }
              toast.success(
                added.length > 0
                  ? `Draft added with ${added.length} suggested skill${added.length === 1 ? '' : 's'}`
                  : 'Draft added. Review and edit it before saving.',
              );
            }}
          />
          <Field>
            <span id="job-description-label" className="sr-only">
              Job description
            </span>
            <Controller
              control={form.control}
              name="description"
              render={({ field }) => (
                <RichTextEditor
                  id="job-description"
                  value={field.value}
                  onChange={field.onChange}
                  labelledBy="job-description-label"
                  describedBy={describe('description')}
                  invalid={Boolean(err('description'))}
                />
              )}
            />
            <FieldError id="job-description-error">{err('description')}</FieldError>
          </Field>
        </Section>

        <Section title="Requirements" description="Who you are looking for and what you will pay.">
          <div className="grid gap-5 sm:grid-cols-2">
            <RangeField
              label="Experience"
              unit="years"
              min={{
                id: 'job-minExpYears',
                props: form.register('minExpYears'),
                error: err('minExpYears'),
              }}
              max={{
                id: 'job-maxExpYears',
                props: form.register('maxExpYears'),
                error: err('maxExpYears'),
              }}
            />
            <RangeField
              label="Annual CTC"
              unit="LPA"
              prefix="₹"
              hint="Optional. In lakhs per annum, e.g. 18 to 28."
              min={{
                id: 'job-minCtcLakhs',
                props: form.register('minCtcLakhs'),
                error: err('minCtcLakhs'),
              }}
              max={{
                id: 'job-maxCtcLakhs',
                props: form.register('maxCtcLakhs'),
                error: err('maxCtcLakhs'),
              }}
            />
          </div>
          <Field className="mt-5">
            <FieldLabel htmlFor="job-skills">Skills</FieldLabel>
            <SkillsField control={form.control} error={err('skills')} />
          </Field>
        </Section>

        <Section
          title="Location"
          description={
            values.workMode === 'remote'
              ? 'Remote job: add a location only if candidates must live there.'
              : 'Cities where the person will work.'
          }
        >
          <Field>
            <FieldLabel htmlFor="job-locations">Cities</FieldLabel>
            <SearchCombobox
              id="job-locations"
              queryKey={['masters', 'locations']}
              search={(q) => api.masters.lookup('locations', { q, limit: 10 })}
              excludeIds={locations.fields.map((l) => l.id)}
              onSelect={(option) => locations.append(option)}
              disabled={locations.fields.length >= 10}
              placeholder="Search a city or state"
              invalid={Boolean(err('locations'))}
              describedBy={describe('locations')}
            />
            <FieldError id="job-locations-error">{err('locations')}</FieldError>
            {locations.fields.length > 0 ? (
              <ul className="mt-1 flex flex-wrap gap-2" aria-label="Selected locations">
                {locations.fields.map((place, index) => (
                  <li
                    key={place.key}
                    className="inline-flex items-center gap-1.5 rounded-full border bg-card py-1 pr-1 pl-3 text-sm"
                  >
                    <MapPin className="size-3.5 text-muted-foreground" aria-hidden />
                    <span className="font-medium">{place.name}</span>
                    {place.hint ? (
                      <span className="text-muted-foreground">{place.hint}</span>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => locations.remove(index)}
                      aria-label={`Remove ${place.name}`}
                      className="flex size-7 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <X className="size-3.5" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </Field>
        </Section>

        <Section
          title="Screening questions"
          description="Optional. Candidates answer these when they apply."
        >
          <QuestionsField control={form.control} errors={errors} />
        </Section>

        <Section title="Visibility" description="Who can see this job on the job board.">
          <Controller
            control={form.control}
            name="visibility"
            render={({ field }) => (
              <div role="radiogroup" aria-label="Visibility" className="grid gap-2 sm:grid-cols-3">
                <VisibilityOption
                  value="public"
                  current={field.value}
                  onPick={field.onChange}
                  icon={<Globe2 />}
                  title="Public"
                  description="Listed with your company name."
                />
                <VisibilityOption
                  value="confidential"
                  current={field.value}
                  onPick={field.onChange}
                  icon={<EyeOff />}
                  title="Confidential"
                  description={
                    mode === 'client'
                      ? 'Listed without your company name.'
                      : 'Listed without the client’s name.'
                  }
                />
                {mode === 'internal' ? (
                  <VisibilityOption
                    value="internal"
                    current={field.value}
                    onPick={field.onChange}
                    icon={<Lock />}
                    title="Internal only"
                    description="Not on the job board; sourced by our team."
                  />
                ) : null}
              </div>
            )}
          />
          {mode === 'internal' ? (
            <div className="mt-5 grid gap-5 border-t pt-5 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="job-priority">Priority</FieldLabel>
                <Select id="job-priority" {...form.register('priority')}>
                  {JOB_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {JOB_PRIORITY_LABEL[p]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="job-slaHours">First submission within</FieldLabel>
                <div className="relative">
                  <Input
                    id="job-slaHours"
                    inputMode="numeric"
                    placeholder="48"
                    className="pr-16"
                    aria-invalid={err('slaHours') ? true : undefined}
                    aria-describedby={describe('slaHours', true)}
                    {...form.register('slaHours')}
                  />
                  <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">
                    hours
                  </span>
                </div>
                {err('slaHours') ? (
                  <FieldError id="job-slaHours-error">{err('slaHours')}</FieldError>
                ) : (
                  <FieldDescription id="job-slaHours-hint">
                    Internal SLA. Optional.
                  </FieldDescription>
                )}
              </Field>
            </div>
          ) : null}
        </Section>

        {/* Phones and tablets: actions stay in reach at the bottom of the screen. */}
        <div className="sticky bottom-0 z-10 -mx-4 flex flex-col-reverse gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:flex-row sm:justify-end sm:px-6 lg:hidden">
          <Actions actions={actions} busy={busy} onRun={run} onCancel={onCancel} />
        </div>
      </div>

      <aside className="hidden lg:sticky lg:top-6 lg:grid lg:gap-4" aria-label="Form progress">
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-base">Before you submit</CardTitle>
          </CardHeader>
          <CardContent className="pt-3">
            <ul className="grid gap-2.5 text-sm">
              {checklist.map((item) => (
                <li key={item.label} className="flex items-center gap-2.5">
                  {item.done ? (
                    <span className="flex size-5 items-center justify-center rounded-full bg-success text-white">
                      <Check className="size-3" strokeWidth={3} aria-hidden />
                    </span>
                  ) : (
                    <Circle className="size-5 text-input" aria-hidden />
                  )}
                  <span className={item.done ? 'text-foreground' : 'text-muted-foreground'}>
                    {item.label}
                  </span>
                  <span className="sr-only">{item.done ? 'done' : 'to do'}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <div className="grid gap-2">
          <Actions actions={actions} busy={busy} onRun={run} onCancel={onCancel} stacked />
        </div>
        {mode === 'client' ? (
          <p className="flex gap-2 text-xs leading-relaxed text-muted-foreground">
            <Eye className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            Our team reviews every job before it goes live, usually within one working day.
          </p>
        ) : null}
      </aside>
    </form>
  );
}

function focusFirst(errors: Map<string, string>) {
  const first = [...errors.keys()][0];
  if (!first) return;
  const id = `job-${first.split('.')[0]}`;
  const el =
    document.getElementById(
      first.startsWith('questions.') ? `job-q${first.split('.')[1]}-prompt` : id,
    ) ?? document.getElementById(id);
  el?.focus();
  el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

function Actions({
  actions,
  busy,
  onRun,
  onCancel,
  stacked = false,
}: {
  actions: JobFormAction[];
  busy: JobFormIntent | null;
  onRun: (intent: JobFormIntent) => Promise<void>;
  onCancel: () => void;
  stacked?: boolean;
}) {
  const ordered = stacked
    ? [...actions].sort((a, b) => Number(Boolean(b.primary)) - Number(Boolean(a.primary)))
    : actions;
  return (
    <>
      {!stacked ? (
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      ) : null}
      {ordered.map((action) => (
        <Button
          key={action.intent}
          type="button"
          variant={action.primary ? 'default' : 'outline'}
          loading={busy === action.intent}
          disabled={busy !== null && busy !== action.intent}
          onClick={() => void onRun(action.intent)}
        >
          {action.label}
        </Button>
      ))}
      {stacked ? (
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      ) : null}
    </>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

interface RangeEnd {
  id: string;
  props: ReturnType<ReturnType<typeof useForm<JobFormValues>>['register']>;
  error: string | undefined;
}

function RangeField({
  label,
  unit,
  prefix,
  hint,
  min,
  max,
}: {
  label: string;
  unit: string;
  prefix?: string;
  hint?: string;
  min: RangeEnd;
  max: RangeEnd;
}) {
  const end = (which: 'Minimum' | 'Maximum', e: RangeEnd) => (
    <div className="relative min-w-0 flex-1">
      <label htmlFor={e.id} className="sr-only">
        {which} {label.toLowerCase()}
      </label>
      {prefix ? (
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground">
          {prefix}
        </span>
      ) : null}
      <Input
        id={e.id}
        inputMode="decimal"
        placeholder={which === 'Minimum' ? 'Min' : 'Max'}
        className={cn('pr-12', prefix && 'pl-7')}
        aria-invalid={e.error ? true : undefined}
        aria-describedby={e.error ? `${e.id}-error` : hint ? `${e.id}-hint` : undefined}
        {...e.props}
      />
      <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">
        {unit}
      </span>
    </div>
  );
  return (
    <fieldset className="grid content-start gap-1.5">
      <legend className="mb-1.5 text-sm font-semibold">{label}</legend>
      <div className="flex items-center gap-2">
        {end('Minimum', min)}
        <span className="text-muted-foreground" aria-hidden>
          to
        </span>
        {end('Maximum', max)}
      </div>
      {hint && !min.error && !max.error ? (
        <FieldDescription id={`${min.id}-hint`}>{hint}</FieldDescription>
      ) : null}
      <FieldError id={`${min.id}-error`}>{min.error}</FieldError>
      <FieldError id={`${max.id}-error`}>{max.error}</FieldError>
    </fieldset>
  );
}

function VisibilityOption({
  value,
  current,
  onPick,
  icon,
  title,
  description,
}: {
  value: string;
  current: string;
  onPick: (value: never) => void;
  icon: ReactNode;
  title: string;
  description: string;
}) {
  const checked = value === current;
  return (
    <label
      className={cn(
        'flex cursor-pointer gap-3 rounded-lg border p-3.5 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-ring',
        checked ? 'border-primary bg-primary-soft/50' : 'hover:bg-subtle',
      )}
    >
      <input
        type="radio"
        name="visibility"
        value={value}
        checked={checked}
        onChange={() => onPick(value as never)}
        className="sr-only"
      />
      <span
        className={cn('mt-0.5 [&_svg]:size-4', checked ? 'text-primary' : 'text-muted-foreground')}
        aria-hidden
      >
        {icon}
      </span>
      <span className="grid gap-0.5">
        <span className="text-sm font-semibold">{title}</span>
        <span className="text-sm text-muted-foreground">{description}</span>
      </span>
    </label>
  );
}
