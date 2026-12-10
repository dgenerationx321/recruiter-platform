'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, PageHeading, relativeTime } from '@recruit/auth-ui';
import {
  RESUME_LIMITS,
  RESUME_TEMPLATE_LABEL,
  RESUME_TEMPLATES,
  type ResumeContent,
  type ResumeDoc,
  type ResumeTemplate,
  UpdateResumeRequestSchema,
} from '@recruit/contracts';
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Field,
  FieldLabel,
  Input,
  Select,
  Skeleton,
  TagInput,
  Textarea,
  toast,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, FileText, Plus, Printer, Save, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ResumePreview } from './resume-preview';

const LIST_KEY = ['candidate', 'built-resumes'] as const;

/** Print only the page preview (the browser's "Save as PDF"). */
const PRINT_CSS = `@media print {
  @page { size: A4; margin: 0; }
  body * { visibility: hidden !important; }
  #resume-print, #resume-print * { visibility: visible !important; }
  #resume-print { position: absolute; inset: 0 auto auto 0; width: 210mm; }
}`;

/** FR-CAN-11: the candidate's resume versions. */
export function ResumeBuilderList({ basePath }: { basePath: string }) {
  const api = useApiClient();
  const router = useRouter();
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: LIST_KEY, queryFn: () => api.candidate.builtResumes.list() });
  const [busy, setBusy] = useState<string | null>(null);

  async function create(from: 'profile' | 'blank') {
    setBusy(from);
    try {
      const doc = await api.candidate.builtResumes.create({
        from,
        name: from === 'profile' ? 'From my profile' : 'New resume',
      });
      void queryClient.invalidateQueries({ queryKey: LIST_KEY });
      router.push(`${basePath}/${doc.id}`);
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(null);
    }
  }

  async function remove(id: string) {
    try {
      await api.candidate.builtResumes.remove(id);
      void queryClient.invalidateQueries({ queryKey: LIST_KEY });
      toast.success('Resume deleted');
    } catch (e) {
      toast.error(describeError(e));
    }
  }

  const full = (list.data?.length ?? 0) >= RESUME_LIMITS.docs;
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeading
          title="Resume builder"
          description="Build a clean resume from your profile, pick a template and download it as a PDF. Keep up to five versions."
        />
        <div className="flex gap-2">
          <Button
            variant="outline"
            loading={busy === 'blank'}
            disabled={full || busy !== null}
            onClick={() => void create('blank')}
          >
            Blank
          </Button>
          <Button
            loading={busy === 'profile'}
            disabled={full || busy !== null}
            onClick={() => void create('profile')}
          >
            <Plus aria-hidden /> From my profile
          </Button>
        </div>
      </div>
      {list.isPending ? (
        <Skeleton className="h-32" />
      ) : list.isError ? (
        <Alert tone="error" title="Your resumes could not be loaded">
          {describeError(list.error)}
        </Alert>
      ) : list.data.length === 0 ? (
        <div className="grid justify-items-center gap-2 rounded-2xl border border-dashed bg-card px-6 py-14 text-center">
          <FileText className="size-6 text-muted-foreground" aria-hidden />
          <p className="font-semibold">No resumes yet</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            Start from your profile: your experience, education and skills are filled in for you.
          </p>
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {list.data.map((r) => (
            <li
              key={r.id}
              className="flex items-center justify-between gap-3 rounded-2xl border bg-card p-4"
            >
              <Link href={`${basePath}/${r.id}`} className="grid min-w-0 gap-0.5 hover:underline">
                <span className="truncate font-semibold">{r.name}</span>
                <span className="text-sm text-muted-foreground">
                  {RESUME_TEMPLATE_LABEL[r.templateKey]} · edited {relativeTime(r.updatedAt)}
                </span>
              </Link>
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Delete ${r.name}`}
                onClick={() => void remove(r.id)}
              >
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** FR-CAN-11: edit one version with a live preview; print to PDF. */
export function ResumeBuilderEditor({ id, basePath }: { id: string; basePath: string }) {
  const api = useApiClient();
  const query = useQuery({
    queryKey: [...LIST_KEY, id],
    queryFn: () => api.candidate.builtResumes.get(id),
  });
  if (query.isPending) return <Skeleton className="h-96" aria-busy aria-label="Loading resume" />;
  if (query.isError) {
    return (
      <Alert tone="error" title="This resume could not be loaded">
        {describeError(query.error)}
      </Alert>
    );
  }
  // A saved version remounts the form with the server's copy.
  return (
    <EditorForm
      key={`${query.data.id}:${query.data.version}`}
      initial={query.data}
      basePath={basePath}
    />
  );
}

function EditorForm({ initial, basePath }: { initial: ResumeDoc; basePath: string }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [doc, setDoc] = useState<ResumeDoc>(initial);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);

  const set = (patch: Partial<ResumeContent>) => {
    setDoc((d) => ({ ...d, content: { ...d.content, ...patch } }));
    setDirty(true);
  };
  const c = doc.content;

  async function save() {
    const parsed = UpdateResumeRequestSchema.safeParse({
      name: doc.name,
      templateKey: doc.templateKey,
      content: doc.content,
      version: doc.version,
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? 'Check the resume');
      return;
    }
    setBusy(true);
    try {
      const saved = await api.candidate.builtResumes.update(doc.id, parsed.data);
      toast.success('Saved');
      void queryClient.invalidateQueries({ queryKey: LIST_KEY, exact: true });
      queryClient.setQueryData([...LIST_KEY, doc.id], saved);
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-5">
      <style>{PRINT_CSS}</style>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={basePath}
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden /> All resumes
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {dirty ? <Badge tone="accent">Unsaved changes</Badge> : null}
          <Button variant="outline" onClick={() => window.print()}>
            <Printer aria-hidden /> Download PDF
          </Button>
          <Button loading={busy} disabled={!dirty} onClick={() => void save()}>
            <Save aria-hidden /> Save
          </Button>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,28rem)_1fr]">
        <form
          className="grid content-start gap-5"
          onSubmit={(e) => e.preventDefault()}
          aria-label="Resume details"
        >
          <div className="grid gap-4 rounded-2xl border bg-card p-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="rb-name">Version name</FieldLabel>
              <Input
                id="rb-name"
                value={doc.name}
                maxLength={80}
                onChange={(e) => {
                  setDoc({ ...doc, name: e.target.value });
                  setDirty(true);
                }}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="rb-template">Template</FieldLabel>
              <Select
                id="rb-template"
                value={doc.templateKey}
                onChange={(e) => {
                  setDoc({ ...doc, templateKey: e.target.value as ResumeTemplate });
                  setDirty(true);
                }}
              >
                {RESUME_TEMPLATES.map((t) => (
                  <option key={t} value={t}>
                    {RESUME_TEMPLATE_LABEL[t]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <fieldset className="grid gap-3 rounded-2xl border bg-card p-4">
            <legend className="px-1 text-sm font-semibold">About you</legend>
            {(
              [
                ['fullName', 'Full name'],
                ['headline', 'Headline'],
                ['email', 'Email'],
                ['phone', 'Phone'],
                ['location', 'Location'],
              ] as const
            ).map(([key, label]) => (
              <Field key={key}>
                <FieldLabel htmlFor={`rb-${key}`}>{label}</FieldLabel>
                <Input
                  id={`rb-${key}`}
                  value={c[key]}
                  onChange={(e) => set({ [key]: e.target.value })}
                />
              </Field>
            ))}
            <Field>
              <FieldLabel htmlFor="rb-links">Links (LinkedIn, portfolio)</FieldLabel>
              <TagInput
                id="rb-links"
                value={c.links}
                onChange={(links) => set({ links })}
                max={RESUME_LIMITS.links}
                placeholder="Paste a link and press Enter"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="rb-summary">Summary</FieldLabel>
              <Textarea
                id="rb-summary"
                rows={4}
                maxLength={RESUME_LIMITS.longText}
                value={c.summary}
                onChange={(e) => set({ summary: e.target.value })}
              />
            </Field>
          </fieldset>

          <fieldset className="grid gap-3 rounded-2xl border bg-card p-4">
            <legend className="px-1 text-sm font-semibold">Experience</legend>
            {c.experience.map((e, i) => {
              const patch = (p: Partial<typeof e>) =>
                set({ experience: c.experience.map((x, j) => (j === i ? { ...x, ...p } : x)) });
              return (
                <div key={i} className="grid gap-2 rounded-xl border p-3">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input
                      aria-label={`Role ${i + 1} title`}
                      placeholder="Title"
                      value={e.title}
                      onChange={(ev) => patch({ title: ev.target.value })}
                    />
                    <Input
                      aria-label={`Role ${i + 1} company`}
                      placeholder="Company"
                      value={e.company}
                      onChange={(ev) => patch({ company: ev.target.value })}
                    />
                    <Input
                      aria-label={`Role ${i + 1} start`}
                      type="month"
                      value={e.start}
                      onChange={(ev) => patch({ start: ev.target.value })}
                    />
                    <Input
                      aria-label={`Role ${i + 1} end`}
                      type="month"
                      value={e.end}
                      disabled={e.current}
                      onChange={(ev) => patch({ end: ev.target.value })}
                    />
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={e.current}
                      onCheckedChange={(v) => patch({ current: v === true, end: '' })}
                    />
                    I work here now
                  </label>
                  <Textarea
                    aria-label={`Role ${i + 1} highlights, one per line`}
                    rows={3}
                    placeholder="One highlight per line"
                    value={e.bullets.join('\n')}
                    onChange={(ev) =>
                      patch({
                        bullets: ev.target.value.split('\n').slice(0, RESUME_LIMITS.bullets),
                      })
                    }
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="justify-self-start"
                    onClick={() => set({ experience: c.experience.filter((_, j) => j !== i) })}
                  >
                    <Trash2 aria-hidden /> Remove role
                  </Button>
                </div>
              );
            })}
            {c.experience.length < RESUME_LIMITS.experiences ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="justify-self-start"
                onClick={() =>
                  set({
                    experience: [
                      ...c.experience,
                      {
                        title: '',
                        company: '',
                        location: '',
                        start: '',
                        end: '',
                        current: false,
                        bullets: [],
                      },
                    ],
                  })
                }
              >
                <Plus aria-hidden /> Add role
              </Button>
            ) : null}
          </fieldset>

          <fieldset className="grid gap-3 rounded-2xl border bg-card p-4">
            <legend className="px-1 text-sm font-semibold">Education</legend>
            {c.education.map((e, i) => {
              const patch = (p: Partial<typeof e>) =>
                set({ education: c.education.map((x, j) => (j === i ? { ...x, ...p } : x)) });
              return (
                <div key={i} className="grid gap-2 rounded-xl border p-3 sm:grid-cols-2">
                  <Input
                    aria-label={`Education ${i + 1} degree`}
                    placeholder="Degree"
                    value={e.degree}
                    onChange={(ev) => patch({ degree: ev.target.value })}
                  />
                  <Input
                    aria-label={`Education ${i + 1} institution`}
                    placeholder="Institution"
                    value={e.institution}
                    onChange={(ev) => patch({ institution: ev.target.value })}
                  />
                  <Input
                    aria-label={`Education ${i + 1} year`}
                    placeholder="Year"
                    value={e.year}
                    onChange={(ev) => patch({ year: ev.target.value })}
                  />
                  <Input
                    aria-label={`Education ${i + 1} details`}
                    placeholder="Specialisation, grade"
                    value={e.detail}
                    onChange={(ev) => patch({ detail: ev.target.value })}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="justify-self-start"
                    onClick={() => set({ education: c.education.filter((_, j) => j !== i) })}
                  >
                    <Trash2 aria-hidden /> Remove
                  </Button>
                </div>
              );
            })}
            {c.education.length < RESUME_LIMITS.educations ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="justify-self-start"
                onClick={() =>
                  set({
                    education: [
                      ...c.education,
                      { degree: '', institution: '', year: '', detail: '' },
                    ],
                  })
                }
              >
                <Plus aria-hidden /> Add education
              </Button>
            ) : null}
          </fieldset>

          <fieldset className="grid gap-2 rounded-2xl border bg-card p-4">
            <legend className="px-1 text-sm font-semibold">Skills</legend>
            <TagInput
              id="rb-skills"
              value={c.skills}
              onChange={(skills) => set({ skills })}
              max={RESUME_LIMITS.skills}
              placeholder="Type a skill and press Enter"
            />
          </fieldset>
        </form>

        <div className="xl:sticky xl:top-20 xl:self-start">
          <div className="overflow-x-auto rounded-2xl bg-muted p-3 sm:p-6">
            <ResumePreview content={c} template={doc.templateKey} />
          </div>
        </div>
      </div>
    </div>
  );
}
