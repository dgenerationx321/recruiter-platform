'use client';

import { fieldIssues } from '@recruit/admin-ui';
import { useApiClient } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import { CANDIDATE_LIMITS, WORK_MODE_LABEL, WORK_MODES } from '@recruit/contracts';
import { SearchCombobox } from '@recruit/jobs-ui';
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  cn,
  Field,
  FieldError,
  FieldLabel,
  Input,
  Textarea,
} from '@recruit/ui';
import { Plus, Trash2, X } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { type FieldPath, useFieldArray, useForm, useWatch } from 'react-hook-form';
import {
  type ContactMode,
  EMPTY_EDUCATION,
  EMPTY_EXPERIENCE,
  profileDefaults,
  profileField,
  type ProfileFormValues,
  toContactPayload,
  toProfilePayload,
  validateProfile,
} from './profile-form-model';

export type ProfilePayload = ReturnType<typeof toProfilePayload> &
  ReturnType<typeof toContactPayload>;

/**
 * The candidate profile editor (FR-REC-07 for our team, reused by the candidate portal). Values
 * are checked with the API's schema before sending; server-side problems land next to the field.
 */
export function ProfileForm({
  initial,
  contactMode,
  maskedContact,
  submitLabel,
  onSubmit,
  onCancel,
  renderError,
  audience = 'team',
}: {
  initial?: Parameters<typeof profileDefaults>[0];
  contactMode: ContactMode;
  /** For "replace": what is on file now, masked. */
  maskedContact?: { email: string | null; phone: string | null };
  submitLabel: string;
  onSubmit: (payload: ProfilePayload) => Promise<void>;
  onCancel: () => void;
  /** A richer message for errors the page knows about (e.g. a duplicate, with a link). */
  renderError?: (error: unknown) => ReactNode | null;
  /** team: our recruiters editing someone's profile. self: the candidate editing their own. */
  audience?: 'team' | 'self';
}) {
  const self = audience === 'self';
  const api = useApiClient();
  const form = useForm<ProfileFormValues>({ defaultValues: profileDefaults(initial) });
  const { register, control, setValue } = form;
  const values = useWatch({ control }) as ProfileFormValues;
  const [errors, setErrors] = useState<Map<string, string>>(new Map());
  const [formError, setFormError] = useState<ReactNode>(null);
  const [busy, setBusy] = useState(false);
  const skills = useFieldArray({ control, name: 'skills', keyName: 'key' });
  const experiences = useFieldArray({ control, name: 'experiences', keyName: 'key' });
  const educations = useFieldArray({ control, name: 'educations', keyName: 'key' });

  const err = (field: string) => errors.get(field);
  const field = (name: FieldPath<ProfileFormValues>, label: string, opts: FieldOpts = {}) => (
    <TextField
      id={`profile-${name}`}
      label={label}
      error={err(name)}
      hint={opts.hint}
      className={opts.className}
      input={
        <Input
          id={`profile-${name}`}
          type={opts.type ?? 'text'}
          inputMode={opts.inputMode}
          step={opts.step}
          min={opts.min}
          placeholder={opts.placeholder}
          autoComplete={opts.autoComplete ?? 'off'}
          aria-invalid={err(name) ? true : undefined}
          aria-describedby={describedBy(`profile-${name}`, Boolean(opts.hint), Boolean(err(name)))}
          {...register(name)}
        />
      }
    />
  );

  async function submit() {
    const current = form.getValues();
    const found = validateProfile(current, contactMode);
    setErrors(found);
    setFormError(null);
    if (found.size > 0) {
      setFormError('Some details need attention. They are marked below.');
      focusFirst(found);
      return;
    }
    setBusy(true);
    try {
      await onSubmit({ ...toProfilePayload(current), ...toContactPayload(current, contactMode) });
    } catch (error) {
      const issues = fieldIssues(error);
      if (issues.length > 0) {
        const mapped = new Map(issues.map((i) => [profileField(i.path), i.message]));
        setErrors(mapped);
        focusFirst(mapped);
      }
      setFormError(renderError?.(error) ?? describeError(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="grid gap-6"
    >
      {formError ? (
        <Alert tone="error" title="Not saved">
          {formError}
        </Alert>
      ) : null}

      <Section title="Basics">
        <div className="grid gap-4 sm:grid-cols-2">
          {field('fullName', 'Full name', { className: 'sm:col-span-2', autoComplete: 'name' })}
          {contactMode !== 'none' ? (
            <>
              {field('email', contactMode === 'replace' ? 'New email' : 'Email', {
                type: 'email',
                hint:
                  contactMode === 'replace'
                    ? `On file: ${maskedContact?.email ?? 'none'}. Leave blank to keep it.`
                    : 'An email or a mobile number is needed.',
              })}
              {field('phone', contactMode === 'replace' ? 'New mobile number' : 'Mobile number', {
                type: 'tel',
                inputMode: 'tel',
                placeholder: '98765 43210',
                hint:
                  contactMode === 'replace'
                    ? `On file: ${maskedContact?.phone ?? 'none'}. Leave blank to keep it.`
                    : undefined,
              })}
            </>
          ) : null}
          {field('headline', 'Headline', {
            className: 'sm:col-span-2',
            placeholder: 'e.g. Java backend engineer, payments',
          })}
          {field('dob', 'Date of birth', {
            type: 'date',
            hint: self ? 'Optional. Not shown to employers.' : 'Helps spot duplicate profiles.',
          })}
        </div>
      </Section>

      <Section title="Current role and pay">
        <div className="grid gap-4 sm:grid-cols-2">
          {field('currentTitle', 'Current title')}
          {field('currentCompany', 'Current company')}
          {field('totalExpYears', 'Total experience (years)', {
            type: 'number',
            inputMode: 'decimal',
            step: '0.5',
            min: '0',
          })}
          {field('noticeDays', 'Notice period (days)', {
            type: 'number',
            inputMode: 'numeric',
            min: '0',
            hint: '0 for an immediate joiner.',
          })}
          {field('currentCtcLakhs', 'Current CTC (lakhs per year)', {
            type: 'number',
            inputMode: 'decimal',
            step: '0.1',
            min: '0',
          })}
          {field('expectedCtcLakhs', 'Expected CTC (lakhs per year)', {
            type: 'number',
            inputMode: 'decimal',
            step: '0.1',
            min: '0',
          })}
        </div>
      </Section>

      <Section title="Location and work mode">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="profile-current-location">Current city</FieldLabel>
            {values.currentLocation ? (
              <PickedRow
                label={values.currentLocation.name}
                onRemove={() => setValue('currentLocation', null)}
              />
            ) : (
              <SearchCombobox
                id="profile-current-location"
                queryKey={['masters', 'locations', 'city']}
                search={(q) => api.masters.lookup('locations', { q, kind: 'city', limit: 10 })}
                onSelect={(o) => setValue('currentLocation', { id: o.id, name: o.name })}
                placeholder="Search a city"
              />
            )}
            <FieldError>{err('currentLocation')}</FieldError>
          </Field>
          <Field>
            <FieldLabel htmlFor="profile-preferred">Preferred locations</FieldLabel>
            <SearchCombobox
              id="profile-preferred"
              queryKey={['masters', 'locations']}
              search={(q) => api.masters.lookup('locations', { q, limit: 10 })}
              excludeIds={values.preferredLocations.map((l) => l.id)}
              onSelect={(o) =>
                setValue('preferredLocations', [
                  ...values.preferredLocations,
                  { id: o.id, name: o.name },
                ])
              }
              disabled={values.preferredLocations.length >= CANDIDATE_LIMITS.preferredLocations}
              placeholder="Add a city or state"
            />
            <FieldError>{err('preferredLocations')}</FieldError>
            <TagList
              items={values.preferredLocations}
              onRemove={(id) =>
                setValue(
                  'preferredLocations',
                  values.preferredLocations.filter((l) => l.id !== id),
                )
              }
            />
          </Field>
          <fieldset className="grid gap-2 sm:col-span-2">
            <legend className="mb-2 text-sm font-semibold">Open to</legend>
            <div className="flex flex-wrap gap-4">
              {WORK_MODES.map((mode) => (
                <label key={mode} className="flex cursor-pointer items-center gap-2 text-sm">
                  <Checkbox
                    checked={values.workModes.includes(mode)}
                    onCheckedChange={(on) =>
                      setValue(
                        'workModes',
                        on === true
                          ? [...values.workModes, mode]
                          : values.workModes.filter((m) => m !== mode),
                      )
                    }
                  />
                  {WORK_MODE_LABEL[mode]}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      </Section>

      <Section title="Skills" description="Years with each skill are optional.">
        <SearchCombobox
          id="profile-skills"
          queryKey={['masters', 'skills']}
          search={(q) => api.masters.lookup('skills', { q, limit: 10 })}
          excludeIds={skills.fields.map((s) => s.id)}
          onSelect={(o) => skills.append({ id: o.id, name: o.name, years: '' })}
          disabled={skills.fields.length >= CANDIDATE_LIMITS.skills}
          placeholder="Search skills, e.g. Java, Tally, AutoCAD"
          ariaLabel="Add a skill"
          emptyText={
            self
              ? 'No matching skill. Try a shorter or more common name.'
              : 'No matching skill. Ask an admin to add it to master data.'
          }
        />
        <FieldError>{err('skills')}</FieldError>
        {skills.fields.length > 0 ? (
          <ul className="grid gap-2 sm:grid-cols-2" aria-label="Skills">
            {skills.fields.map((s, i) => (
              <li
                key={s.key}
                className="flex items-center gap-2 rounded-lg border bg-card py-1.5 pr-1.5 pl-3"
              >
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{s.name}</span>
                <label htmlFor={`profile-skill-${i}`} className="sr-only">
                  Years with {s.name}
                </label>
                <Input
                  id={`profile-skill-${i}`}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  placeholder="yrs"
                  className="h-9 w-20 text-sm"
                  aria-invalid={err(`skills.${i}.years`) ? true : undefined}
                  {...register(`skills.${i}.years`)}
                />
                <IconButton label={`Remove ${s.name}`} onClick={() => skills.remove(i)}>
                  <X aria-hidden />
                </IconButton>
              </li>
            ))}
          </ul>
        ) : null}
      </Section>

      <Section
        title="Work history"
        description="Most recent first."
        action={
          experiences.fields.length < CANDIDATE_LIMITS.experiences ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => experiences.prepend({ ...EMPTY_EXPERIENCE })}
            >
              <Plus aria-hidden /> Add job
            </Button>
          ) : null
        }
      >
        {experiences.fields.length === 0 ? (
          <p className="text-sm text-muted-foreground">No jobs added.</p>
        ) : (
          <ol className="grid gap-3">
            {experiences.fields.map((e, i) => {
              const current = values.experiences[i]?.isCurrent ?? false;
              return (
                <li key={e.key} className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2">
                  <div className="flex items-center justify-between sm:col-span-2">
                    <p className="text-sm font-semibold text-muted-foreground">Job {i + 1}</p>
                    <IconButton label={`Remove job ${i + 1}`} onClick={() => experiences.remove(i)}>
                      <Trash2 aria-hidden />
                    </IconButton>
                  </div>
                  {field(`experiences.${i}.title`, 'Title')}
                  {field(`experiences.${i}.company`, 'Company')}
                  {field(`experiences.${i}.startMonth`, 'From', { type: 'month' })}
                  {current ? (
                    <div className="grid content-start gap-2">
                      <p className="text-sm font-semibold">To</p>
                      <p className="flex h-11 items-center text-sm text-muted-foreground">
                        Present
                      </p>
                    </div>
                  ) : (
                    field(`experiences.${i}.endMonth`, 'To', { type: 'month' })
                  )}
                  <label className="flex cursor-pointer items-center gap-2 text-sm sm:col-span-2">
                    <Checkbox
                      checked={current}
                      onCheckedChange={(on) => {
                        setValue(`experiences.${i}.isCurrent`, on === true);
                        if (on === true) setValue(`experiences.${i}.endMonth`, '');
                      }}
                    />
                    Works here now
                  </label>
                  <TextField
                    id={`profile-experiences.${i}.description`}
                    label={self ? 'What you did' : 'What they did'}
                    error={err(`experiences.${i}.description`)}
                    className="sm:col-span-2"
                    input={
                      <Textarea
                        id={`profile-experiences.${i}.description`}
                        rows={3}
                        {...register(`experiences.${i}.description`)}
                      />
                    }
                  />
                </li>
              );
            })}
          </ol>
        )}
      </Section>

      <Section
        title="Education"
        action={
          educations.fields.length < CANDIDATE_LIMITS.educations ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => educations.append({ ...EMPTY_EDUCATION })}
            >
              <Plus aria-hidden /> Add education
            </Button>
          ) : null
        }
      >
        {educations.fields.length === 0 ? (
          <p className="text-sm text-muted-foreground">No education added.</p>
        ) : (
          <ol className="grid gap-3">
            {educations.fields.map((e, i) => (
              <li key={e.key} className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2">
                <div className="flex items-center justify-between sm:col-span-2">
                  <p className="text-sm font-semibold text-muted-foreground">Entry {i + 1}</p>
                  <IconButton label={`Remove entry ${i + 1}`} onClick={() => educations.remove(i)}>
                    <Trash2 aria-hidden />
                  </IconButton>
                </div>
                {field(`educations.${i}.degree`, 'Degree or course', {
                  placeholder: 'e.g. B.Tech',
                })}
                {field(`educations.${i}.specialization`, 'Specialisation')}
                {field(`educations.${i}.institution`, 'Institution', {
                  className: 'sm:col-span-2',
                })}
                <div className="grid grid-cols-2 gap-3">
                  {field(`educations.${i}.startYear`, 'From (year)', {
                    type: 'number',
                    inputMode: 'numeric',
                  })}
                  {field(`educations.${i}.endYear`, 'To (year)', {
                    type: 'number',
                    inputMode: 'numeric',
                  })}
                </div>
                {field(`educations.${i}.grade`, 'Grade', { placeholder: 'e.g. 8.2 CGPA' })}
              </li>
            ))}
          </ol>
        )}
      </Section>

      <Section title="Summary">
        <TextField
          id="profile-summary"
          label="Profile summary"
          error={err('summary')}
          hint={`Up to ${CANDIDATE_LIMITS.summaryChars.toLocaleString('en-IN')} characters.`}
          input={
            <Textarea
              id="profile-summary"
              rows={5}
              maxLength={CANDIDATE_LIMITS.summaryChars}
              aria-describedby="profile-summary-hint"
              {...register('summary')}
            />
          }
        />
      </Section>

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-col-reverse gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur sm:mx-0 sm:flex-row sm:justify-end sm:rounded-xl sm:border sm:px-4">
        <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" loading={busy}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

interface FieldOpts {
  type?: string;
  inputMode?: 'text' | 'decimal' | 'numeric' | 'tel' | 'email';
  step?: string;
  min?: string;
  placeholder?: string;
  hint?: string | undefined;
  className?: string;
  autoComplete?: string;
}

function describedBy(id: string, hint: boolean, error: boolean): string | undefined {
  return (
    [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined
  );
}

function TextField({
  id,
  label,
  input,
  error,
  hint,
  className,
}: {
  id: string;
  label: string;
  input: ReactNode;
  error: string | undefined;
  hint?: string | undefined;
  className?: string | undefined;
}) {
  return (
    <Field className={className}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {input}
      {hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </Field>
  );
}

function Section({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div className="grid gap-1">
          <CardTitle className="text-base">{title}</CardTitle>
          {description ? <CardDescription>{description}</CardDescription> : null}
        </div>
        {action}
      </CardHeader>
      <CardContent className="grid gap-3">{children}</CardContent>
    </Card>
  );
}

function PickedRow({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <div className="flex h-11 items-center justify-between rounded-md border bg-subtle pr-1 pl-3 text-sm font-medium">
      {label}
      <IconButton label={`Remove ${label}`} onClick={onRemove}>
        <X aria-hidden />
      </IconButton>
    </div>
  );
}

function TagList({
  items,
  onRemove,
}: {
  items: { id: string; name: string }[];
  onRemove: (id: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <li
          key={item.id}
          className="inline-flex h-8 items-center gap-1 rounded-full border bg-subtle pr-1 pl-3 text-sm"
        >
          {item.name}
          <button
            type="button"
            onClick={() => onRemove(item.id)}
            aria-label={`Remove ${item.name}`}
            className="inline-flex size-6 cursor-pointer items-center justify-center rounded-full hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
          >
            <X className="size-3.5" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}

function IconButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={cn(
        'inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring [&_svg]:size-4',
      )}
    >
      {children}
    </button>
  );
}

/** Moves focus to the first field with a problem, in page order. */
function focusFirst(errors: Map<string, string>) {
  const ids = [...errors.keys()].map((f) => `profile-${f}`);
  const first = [...document.querySelectorAll<HTMLElement>('[id^="profile-"]')].find((el) =>
    ids.includes(el.id),
  );
  first?.focus();
}
