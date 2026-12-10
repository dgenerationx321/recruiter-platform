'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import {
  JD_SENIORITIES,
  type JdDraft,
  JdDraftRequestSchema,
  type JdSeniority,
  WORK_MODE_LABEL,
  WORK_MODES,
  type WorkMode,
} from '@recruit/contracts';
import {
  Alert,
  Badge,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  Field,
  FieldError,
  FieldLabel,
  Input,
  Select,
  Skeleton,
  TagInput,
  Textarea,
} from '@recruit/ui';
import { useQuery } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { useId, useState } from 'react';
import type { JobFormMode } from './job-form-model';

/**
 * FR-CLI-04: a few facts in, a full JD draft out. The draft is written in the background and
 * this dialog polls for it; "Use this draft" fills the description and suggests skills.
 */
export function JdDraftDialog({
  open,
  onOpenChange,
  mode,
  initial,
  onUse,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: JobFormMode;
  initial: { title: string; minExpYears: string; maxExpYears: string; workMode: WorkMode };
  onUse: (draft: NonNullable<JdDraft['output']>) => Promise<void>;
}) {
  const api = useApiClient();
  const calls = mode === 'client' ? api.client.jdDrafts : api.internal.jdDrafts;
  const id = useId();
  const [title, setTitle] = useState(initial.title);
  const [seniority, setSeniority] = useState<JdSeniority | ''>('');
  const [minExp, setMinExp] = useState(initial.minExpYears);
  const [maxExp, setMaxExp] = useState(initial.maxExpYears);
  const [workMode, setWorkMode] = useState<WorkMode>(initial.workMode);
  const [skills, setSkills] = useState<string[]>([]);
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [draftId, setDraftId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const draft = useQuery({
    queryKey: ['jd-draft', draftId],
    queryFn: () => calls.get(draftId ?? ''),
    enabled: draftId !== null,
    refetchInterval: (q) => (q.state.data?.status === 'pending' ? 1_500 : false),
  });

  async function generate() {
    const num = (v: string) => (v.trim() === '' ? null : Number(v));
    const parsed = JdDraftRequestSchema.safeParse({
      title,
      seniority: seniority || null,
      minExpYears: num(minExp),
      maxExpYears: num(maxExp),
      skills,
      location: location.trim() || null,
      workMode,
      notes,
    });
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({});
    setBusy(true);
    setFailure(null);
    try {
      setDraftId((await calls.request(parsed.data)).id);
    } catch (e) {
      setFailure(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const ready = draft.data?.status === 'ready' ? draft.data.output : null;
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setDraftId(null);
        onOpenChange(o);
      }}
    >
      <DialogContent wide>
        <DialogHeader
          title="Draft the description with AI"
          description="Give a few facts; you can edit everything afterwards."
        />
        <DialogBody className="grid gap-4">
          {failure ? (
            <Alert tone="error" title="The draft could not be started">
              {failure}
            </Alert>
          ) : null}
          {draftId === null ? (
            <>
              <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
                <Field>
                  <FieldLabel htmlFor={`${id}-title`}>Role</FieldLabel>
                  <Input
                    id={`${id}-title`}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                  <FieldError>{errors.title}</FieldError>
                </Field>
                <Field>
                  <FieldLabel htmlFor={`${id}-level`}>Seniority</FieldLabel>
                  <Select
                    id={`${id}-level`}
                    value={seniority}
                    onChange={(e) => setSeniority(e.target.value as JdSeniority | '')}
                  >
                    <option value="">Any</option>
                    {JD_SENIORITIES.map((s) => (
                      <option key={s} value={s}>
                        {s[0]?.toUpperCase()}
                        {s.slice(1)}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field>
                  <FieldLabel htmlFor={`${id}-min`}>Min. years</FieldLabel>
                  <Input
                    id={`${id}-min`}
                    inputMode="numeric"
                    value={minExp}
                    onChange={(e) => setMinExp(e.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor={`${id}-max`}>Max. years</FieldLabel>
                  <Input
                    id={`${id}-max`}
                    inputMode="numeric"
                    value={maxExp}
                    onChange={(e) => setMaxExp(e.target.value)}
                  />
                  <FieldError>{errors.maxExpYears}</FieldError>
                </Field>
                <Field>
                  <FieldLabel htmlFor={`${id}-mode`}>Work mode</FieldLabel>
                  <Select
                    id={`${id}-mode`}
                    value={workMode}
                    onChange={(e) => setWorkMode(e.target.value as WorkMode)}
                  >
                    {WORK_MODES.map((m) => (
                      <option key={m} value={m}>
                        {WORK_MODE_LABEL[m]}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <Field>
                <FieldLabel htmlFor={`${id}-skills`}>Key skills</FieldLabel>
                <TagInput
                  id={`${id}-skills`}
                  value={skills}
                  onChange={setSkills}
                  placeholder="Type a skill and press Enter"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`${id}-location`}>Location (optional)</FieldLabel>
                <Input
                  id={`${id}-location`}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`${id}-notes`}>Anything else (optional)</FieldLabel>
                <Textarea
                  id={`${id}-notes`}
                  rows={3}
                  maxLength={1000}
                  placeholder="Team, product, what makes the role interesting"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </Field>
            </>
          ) : !ready ? (
            <div className="grid gap-3" aria-busy aria-label="Writing the draft">
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Sparkles className="size-4 animate-pulse" aria-hidden /> Writing the draft…
              </p>
              <Skeleton className="h-6 w-3/4" />
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
            </div>
          ) : (
            <div className="grid gap-3">
              {draft.data?.mode === 'rules' ? (
                <Alert tone="info" title="A starting template">
                  AI is not available right now, so this is a template from your facts. Edit it to
                  fit.
                </Alert>
              ) : null}
              <div
                className="max-h-[50vh] overflow-y-auto rounded-xl border bg-subtle p-4 text-sm leading-relaxed [&_h3]:mt-3 [&_h3]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_p]:mb-2"
                dangerouslySetInnerHTML={{ __html: ready.html }}
              />
              {ready.skills.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5 text-sm">
                  <span className="text-muted-foreground">Suggested skills:</span>
                  {ready.skills.map((s) => (
                    <Badge key={s.name} tone={s.mustHave ? 'brand' : 'neutral'}>
                      {s.name}
                    </Badge>
                  ))}
                </div>
              ) : null}
            </div>
          )}
        </DialogBody>
        <DialogFooter>
          {draftId !== null && ready ? (
            <Button variant="outline" onClick={() => setDraftId(null)}>
              Start over
            </Button>
          ) : (
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
          )}
          {draftId === null ? (
            <Button loading={busy} onClick={() => void generate()}>
              <Sparkles aria-hidden /> Write draft
            </Button>
          ) : (
            <Button
              disabled={!ready}
              loading={busy}
              onClick={() => {
                if (!ready) return;
                setBusy(true);
                void onUse(ready).finally(() => {
                  setBusy(false);
                  setDraftId(null);
                  onOpenChange(false);
                });
              }}
            >
              Use this draft
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
