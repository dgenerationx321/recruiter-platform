'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { JOB_LIMITS } from '@recruit/contracts';
import { cn, FieldError, Select } from '@recruit/ui';
import { Star, X } from 'lucide-react';
import { type Control, useFieldArray } from 'react-hook-form';
import { SearchCombobox } from '../components/search-combobox';
import { type JobFormValues, WEIGHT_LABEL } from './job-form-model';

type SkillValue = JobFormValues['skills'][number];

/** Field-array rows carry RHF's `key`; store only the value. */
const plain = ({ id, name, isMustHave, weight }: SkillValue): SkillValue => ({
  id,
  name,
  isMustHave,
  weight,
});

/**
 * Skills from master data. Each can be marked must-have (screening checks these first) and given
 * an importance that weights the AI fit score.
 */
export function SkillsField({
  control,
  error,
}: {
  control: Control<JobFormValues>;
  error?: string | undefined;
}) {
  const api = useApiClient();
  const { fields, append, remove, update } = useFieldArray({
    control,
    name: 'skills',
    keyName: 'key',
  });

  return (
    <div className="grid gap-3">
      <SearchCombobox
        id="job-skills"
        queryKey={['masters', 'skills']}
        search={(q) => api.masters.lookup('skills', { q, limit: 10 })}
        excludeIds={fields.map((f) => f.id)}
        onSelect={(option) =>
          append({ id: option.id, name: option.name, isMustHave: fields.length < 3, weight: 3 })
        }
        disabled={fields.length >= JOB_LIMITS.skills}
        placeholder="Search skills, e.g. Java, React, Tally"
        invalid={Boolean(error)}
        describedBy="job-skills-hint job-skills-error"
        emptyText="No matching skill. Ask an admin to add it to master data."
      />
      <p id="job-skills-hint" className="text-sm text-muted-foreground">
        Mark the skills a candidate must have. Importance guides AI screening.
      </p>
      <FieldError id="job-skills-error">{error}</FieldError>

      {fields.length > 0 ? (
        <ul className="grid gap-2" aria-label="Selected skills">
          {fields.map((skill, index) => (
            <li
              key={skill.key}
              className="flex flex-wrap items-center gap-2 rounded-lg border bg-card py-2 pr-2 pl-3 sm:flex-nowrap"
            >
              <span className="min-w-0 flex-1 truncate font-medium">{skill.name}</span>
              <button
                type="button"
                aria-pressed={skill.isMustHave}
                onClick={() => update(index, { ...plain(skill), isMustHave: !skill.isMustHave })}
                className={cn(
                  'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring',
                  skill.isMustHave
                    ? 'border-primary/40 bg-primary-soft text-primary-soft-foreground'
                    : 'border-input text-muted-foreground hover:bg-subtle',
                )}
              >
                <Star className={cn('size-3.5', skill.isMustHave && 'fill-current')} aria-hidden />
                Must-have
              </button>
              <div className="w-40">
                <Select
                  aria-label={`Importance of ${skill.name}`}
                  value={skill.weight}
                  onChange={(e) =>
                    update(index, { ...plain(skill), weight: Number(e.target.value) })
                  }
                  className="h-9 text-sm"
                >
                  {[5, 4, 3, 2, 1].map((w) => (
                    <option key={w} value={w}>
                      {WEIGHT_LABEL[w]}
                    </option>
                  ))}
                </Select>
              </div>
              <button
                type="button"
                onClick={() => remove(index)}
                aria-label={`Remove ${skill.name}`}
                className="flex size-9 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                <X className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
