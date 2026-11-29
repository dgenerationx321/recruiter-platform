'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useApiClient } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import {
  type LocationKind,
  MASTER_TYPE_INFO,
  type MasterItem,
  type MasterType,
  REASON_CATEGORIES,
  REASON_CATEGORY_LABEL,
  type ReasonCategory,
} from '@recruit/contracts';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input,
  Select,
  TagInput,
  toast,
} from '@recruit/ui';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { fieldIssues } from '../lib/server-errors';
import { useStates } from './use-states';

const schema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(120, 'Use at most 120 characters'),
  aliases: z.array(z.string()).max(20),
  sortOrder: z
    .number({ error: 'Enter a number' })
    .int('Use a whole number')
    .min(0, 'Use 0 or more')
    .max(100_000),
  kind: z.enum(['', 'state', 'city']),
  parentId: z.string(),
  stateCode: z.string().regex(/^(\d{2})?$/, 'Use the 2-digit GST state code, e.g. 27'),
  category: z.enum(['', ...REASON_CATEGORIES]),
});
type Values = z.infer<typeof schema>;
const FIELDS = new Set<string>(Object.keys(schema.shape));

/** Add or edit one master row. Type-specific fields appear only for locations and reason codes. */
export function MasterDialog({
  type,
  item,
  defaults,
  onClose,
  onSaved,
}: {
  type: MasterType;
  item: MasterItem | null;
  /** Prefill from the list filters, e.g. adding a city while filtered to one state. */
  defaults: {
    kind?: LocationKind | undefined;
    parentId?: string | undefined;
    category?: ReasonCategory | undefined;
  };
  onClose: () => void;
  onSaved: () => void;
}) {
  const api = useApiClient();
  const info = MASTER_TYPE_INFO[type];
  const states = useStates();
  const [error, setError] = useState<string | null>(null);
  const isLocations = type === 'locations';

  const form = useForm<Values>({
    resolver: zodResolver(
      schema.superRefine((values, ctx) => {
        if (isLocations && !values.kind) {
          ctx.addIssue({ code: 'custom', path: ['kind'], message: 'Choose state or city' });
        }
        if (isLocations && values.kind === 'city' && !values.parentId) {
          ctx.addIssue({ code: 'custom', path: ['parentId'], message: 'Choose the state' });
        }
        if (type === 'reason-codes' && !values.category) {
          ctx.addIssue({ code: 'custom', path: ['category'], message: 'Choose a category' });
        }
      }),
    ),
    defaultValues: {
      name: item?.name ?? '',
      aliases: item?.aliases ?? [],
      sortOrder: item?.sortOrder ?? 0,
      kind: item?.kind ?? defaults.kind ?? '',
      parentId: item?.parent?.id ?? defaults.parentId ?? '',
      stateCode: item?.stateCode ?? '',
      category: item?.category ?? defaults.category ?? '',
    },
    mode: 'onTouched',
  });
  const { errors, isSubmitting } = form.formState;
  const kind = useWatch({ control: form.control, name: 'kind' });

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      if (item) {
        const saved = await api.admin.masters.update(type, item.id, {
          version: item.version,
          name: values.name,
          aliases: values.aliases,
          sortOrder: values.sortOrder,
          ...(item.kind === 'city' && values.parentId !== item.parent?.id
            ? { parentId: values.parentId }
            : {}),
          ...(item.kind === 'state' ? { stateCode: values.stateCode || null } : {}),
        });
        toast.success(`${saved.name} was saved`);
      } else {
        const saved = await api.admin.masters.create(type, {
          name: values.name,
          aliases: values.aliases,
          sortOrder: values.sortOrder,
          ...(isLocations && values.kind ? { kind: values.kind } : {}),
          ...(values.kind === 'city' ? { parentId: values.parentId } : {}),
          ...(values.kind === 'state' && values.stateCode ? { stateCode: values.stateCode } : {}),
          ...(type === 'reason-codes' && values.category ? { category: values.category } : {}),
        });
        toast.success(`${saved.name} was added`);
      }
      onSaved();
      onClose();
    } catch (e) {
      const issues = fieldIssues(e).filter((issue) => FIELDS.has(issue.path));
      for (const issue of issues) {
        form.setError(
          issue.path as keyof Values,
          { message: issue.message },
          { shouldFocus: true },
        );
      }
      if (issues.length === 0) setError(describeError(e));
    }
  });

  const describe = (field: keyof Values, hint?: string) =>
    errors[field] ? `master-${field}-error` : hint ? `master-${field}-hint` : undefined;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form
          noValidate
          onSubmit={(event) => void onSubmit(event)}
          className="flex min-h-0 flex-col"
        >
          <DialogHeader
            title={item ? `Edit ${item.name}` : `Add ${info.singular}`}
            description={
              item
                ? 'Changes apply everywhere this entry is used.'
                : 'It becomes available in pickers straight away.'
            }
          />
          <DialogBody className="grid gap-5">
            {error ? <Alert tone="error">{error}</Alert> : null}

            {isLocations ? (
              <div className="grid gap-5 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="master-kind">Type</FieldLabel>
                  <Select
                    id="master-kind"
                    disabled={Boolean(item)}
                    aria-invalid={errors.kind ? true : undefined}
                    aria-describedby={describe('kind')}
                    {...form.register('kind')}
                  >
                    <option value="">Choose…</option>
                    <option value="state">State / UT</option>
                    <option value="city">City</option>
                  </Select>
                  <FieldError id="master-kind-error">{errors.kind?.message}</FieldError>
                </Field>
                {kind === 'city' ? (
                  <Field>
                    <FieldLabel htmlFor="master-parentId">State</FieldLabel>
                    <Select
                      id="master-parentId"
                      disabled={states.isPending}
                      aria-invalid={errors.parentId ? true : undefined}
                      aria-describedby={describe('parentId')}
                      {...form.register('parentId')}
                    >
                      <option value="">Choose…</option>
                      {states.data?.map((state) => (
                        <option key={state.id} value={state.id}>
                          {state.name}
                        </option>
                      ))}
                    </Select>
                    <FieldError id="master-parentId-error">{errors.parentId?.message}</FieldError>
                  </Field>
                ) : null}
                {kind === 'state' ? (
                  <Field>
                    <FieldLabel htmlFor="master-stateCode">GST state code (optional)</FieldLabel>
                    <Input
                      id="master-stateCode"
                      inputMode="numeric"
                      maxLength={2}
                      placeholder="27"
                      aria-invalid={errors.stateCode ? true : undefined}
                      aria-describedby={describe('stateCode')}
                      {...form.register('stateCode')}
                    />
                    <FieldError id="master-stateCode-error">{errors.stateCode?.message}</FieldError>
                  </Field>
                ) : null}
              </div>
            ) : null}

            {type === 'reason-codes' ? (
              <Field>
                <FieldLabel htmlFor="master-category">Category</FieldLabel>
                <Select
                  id="master-category"
                  disabled={Boolean(item)}
                  aria-invalid={errors.category ? true : undefined}
                  aria-describedby={describe('category')}
                  {...form.register('category')}
                >
                  <option value="">Choose…</option>
                  {REASON_CATEGORIES.map((value) => (
                    <option key={value} value={value}>
                      {REASON_CATEGORY_LABEL[value]}
                    </option>
                  ))}
                </Select>
                <FieldError id="master-category-error">{errors.category?.message}</FieldError>
              </Field>
            ) : null}

            <Field>
              <FieldLabel htmlFor="master-name">Name</FieldLabel>
              <Input
                id="master-name"
                autoComplete="off"
                aria-invalid={errors.name ? true : undefined}
                aria-describedby={describe('name')}
                {...form.register('name')}
              />
              <FieldError id="master-name-error">{errors.name?.message}</FieldError>
            </Field>

            <Field>
              <FieldLabel htmlFor="master-aliases">Aliases (optional)</FieldLabel>
              <Controller
                control={form.control}
                name="aliases"
                render={({ field }) => (
                  <TagInput
                    id="master-aliases"
                    value={field.value}
                    onChange={field.onChange}
                    placeholder="e.g. js, ecmascript"
                    describedBy="master-aliases-hint"
                  />
                )}
              />
              <FieldDescription id="master-aliases-hint">
                Other spellings people search for. Press Enter or comma after each.
              </FieldDescription>
            </Field>

            <Field>
              <FieldLabel htmlFor="master-sortOrder">Display order</FieldLabel>
              <Input
                id="master-sortOrder"
                type="number"
                inputMode="numeric"
                min={0}
                className="sm:w-32"
                aria-invalid={errors.sortOrder ? true : undefined}
                aria-describedby={describe('sortOrder', 'hint')}
                {...form.register('sortOrder', { valueAsNumber: true })}
              />
              {errors.sortOrder ? (
                <FieldError id="master-sortOrder-error">{errors.sortOrder.message}</FieldError>
              ) : (
                <FieldDescription id="master-sortOrder-hint">
                  Lower numbers come first; entries with the same number are alphabetical.
                </FieldDescription>
              )}
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={isSubmitting}>
              {item ? 'Save changes' : `Add ${info.singular}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
