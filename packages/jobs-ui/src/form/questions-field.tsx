'use client';

import {
  JOB_LIMITS,
  QUESTION_TYPE_LABEL,
  QUESTION_TYPES,
  type QuestionType,
} from '@recruit/contracts';
import {
  Button,
  Checkbox,
  Field,
  FieldError,
  FieldLabel,
  Input,
  Select,
  Switch,
  TagInput,
} from '@recruit/ui';
import { ArrowDown, ArrowUp, MessageSquareText, Plus, Trash2 } from 'lucide-react';
import { type Control, Controller, useFieldArray, useWatch } from 'react-hook-form';
import { EMPTY_QUESTION, type JobFormValues } from './job-form-model';

type Errors = Map<string, string>;

/**
 * Questions candidates answer when they apply. A knockout question flags applicants whose answer
 * misses the expected one, so recruiters see them last.
 */
export function QuestionsField({
  control,
  errors,
}: {
  control: Control<JobFormValues>;
  errors: Errors;
}) {
  const { fields, append, remove, move } = useFieldArray({ control, name: 'questions' });

  return (
    <div className="grid gap-3">
      {fields.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center">
          <MessageSquareText className="size-6 text-muted-foreground" aria-hidden />
          <p className="text-sm font-semibold">No screening questions</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            Ask about notice period, relocation or certifications to filter applicants early.
          </p>
        </div>
      ) : (
        <ol className="grid gap-3">
          {fields.map((field, index) => (
            <QuestionEditor
              key={field.id}
              control={control}
              index={index}
              count={fields.length}
              errors={errors}
              onRemove={() => remove(index)}
              onMove={(to) => move(index, to)}
            />
          ))}
        </ol>
      )}
      <Button
        type="button"
        variant="outline"
        className="justify-self-start"
        disabled={fields.length >= JOB_LIMITS.questions}
        onClick={() => append({ ...EMPTY_QUESTION })}
      >
        <Plus aria-hidden /> Add question
      </Button>
    </div>
  );
}

function QuestionEditor({
  control,
  index,
  count,
  errors,
  onRemove,
  onMove,
}: {
  control: Control<JobFormValues>;
  index: number;
  count: number;
  errors: Errors;
  onRemove: () => void;
  onMove: (to: number) => void;
}) {
  const name = `questions.${index}` as const;
  const question = useWatch({ control, name });
  const id = `job-q${index}`;
  const err = (key: string) => errors.get(`${name}.${key}`);

  return (
    <li className="grid gap-4 rounded-lg border bg-subtle/60 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Question {index + 1}
        </span>
        <div className="flex gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-9"
            disabled={index === 0}
            onClick={() => onMove(index - 1)}
            aria-label={`Move question ${index + 1} up`}
          >
            <ArrowUp aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-9"
            disabled={index === count - 1}
            onClick={() => onMove(index + 1)}
            aria-label={`Move question ${index + 1} down`}
          >
            <ArrowDown aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-9 text-destructive hover:text-destructive"
            onClick={onRemove}
            aria-label={`Remove question ${index + 1}`}
          >
            <Trash2 aria-hidden />
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
        <Field>
          <FieldLabel htmlFor={`${id}-prompt`}>Question</FieldLabel>
          <Controller
            control={control}
            name={`${name}.prompt`}
            render={({ field }) => (
              <Input
                id={`${id}-prompt`}
                placeholder="Can you join within 30 days?"
                aria-invalid={err('prompt') ? true : undefined}
                aria-describedby={err('prompt') ? `${id}-prompt-error` : undefined}
                {...field}
              />
            )}
          />
          <FieldError id={`${id}-prompt-error`}>{err('prompt')}</FieldError>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-type`}>Answer type</FieldLabel>
          <Controller
            control={control}
            name={`${name}.type`}
            render={({ field }) => (
              <Select
                id={`${id}-type`}
                value={field.value}
                onChange={(e) => field.onChange(e.target.value)}
              >
                {QUESTION_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {QUESTION_TYPE_LABEL[type]}
                  </option>
                ))}
              </Select>
            )}
          />
        </Field>
      </div>

      {question?.type === 'choice' ? (
        <Field>
          <FieldLabel htmlFor={`${id}-options`}>Choices</FieldLabel>
          <Controller
            control={control}
            name={`${name}.options`}
            render={({ field }) => (
              <TagInput
                id={`${id}-options`}
                value={field.value}
                onChange={field.onChange}
                max={JOB_LIMITS.choiceOptions}
                placeholder="Type a choice and press Enter"
                invalid={Boolean(err('options'))}
                describedBy={`${id}-options-error`}
              />
            )}
          />
          <FieldError id={`${id}-options-error`}>{err('options')}</FieldError>
        </Field>
      ) : null}

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <Controller
          control={control}
          name={`${name}.isRequired`}
          render={({ field }) => (
            <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm font-medium">
              <Checkbox checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />
              Required
            </label>
          )}
        />
        {question?.type !== 'text' ? (
          <Controller
            control={control}
            name={`${name}.isKnockout`}
            render={({ field }) => (
              <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm font-medium">
                <Switch checked={field.value} onCheckedChange={field.onChange} />
                Knockout question
              </label>
            )}
          />
        ) : null}
      </div>

      {question?.isKnockout && question.type !== 'text' ? (
        <div className="grid gap-1.5 rounded-md border border-accent/30 bg-warning-soft/60 p-3">
          <KnockoutRule
            control={control}
            index={index}
            type={question.type}
            options={question.options}
          />
          <FieldError>{err('expected') ?? err('accepted') ?? err('isKnockout')}</FieldError>
        </div>
      ) : null}
    </li>
  );
}

function KnockoutRule({
  control,
  index,
  type,
  options,
}: {
  control: Control<JobFormValues>;
  index: number;
  type: QuestionType;
  options: string[];
}) {
  const id = `job-q${index}-expected`;
  if (type === 'yes_no') {
    return (
      <Controller
        control={control}
        name={`questions.${index}.expected`}
        render={({ field }) => (
          <label htmlFor={id} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">Applicants pass only if they answer</span>
            <span className="w-28">
              <Select id={id} value={field.value} onChange={field.onChange} className="h-9 text-sm">
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </Select>
            </span>
          </label>
        )}
      />
    );
  }
  if (type === 'number') {
    return (
      <Controller
        control={control}
        name={`questions.${index}.expected`}
        render={({ field }) => (
          <label htmlFor={id} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">Applicants pass with an answer of at least</span>
            <Input
              id={id}
              inputMode="decimal"
              className="h-9 w-28 text-sm"
              value={field.value}
              onChange={field.onChange}
            />
          </label>
        )}
      />
    );
  }
  return (
    <Controller
      control={control}
      name={`questions.${index}.accepted`}
      render={({ field }) => (
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Applicants pass if they choose</legend>
          {options.length === 0 ? (
            <p className="text-sm text-muted-foreground">Add choices first.</p>
          ) : (
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {options.map((option) => (
                <label
                  key={option}
                  className="flex min-h-9 cursor-pointer items-center gap-2 text-sm"
                >
                  <Checkbox
                    checked={field.value.includes(option)}
                    onCheckedChange={(checked) =>
                      field.onChange(
                        checked === true
                          ? [...field.value, option]
                          : field.value.filter((v) => v !== option),
                      )
                    }
                  />
                  {option}
                </label>
              ))}
            </div>
          )}
        </fieldset>
      )}
    />
  );
}
