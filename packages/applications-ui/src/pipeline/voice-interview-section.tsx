'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, relativeTime } from '@recruit/auth-ui';
import {
  type ApplicationDetail,
  defaultVoiceQuestions,
  type InternalVoiceInterview,
  PRESCREEN_RECOMMENDATION_LABEL,
  VOICE_LIMITS,
  VOICE_STATUS_LABEL,
  type VoiceStatus,
} from '@recruit/contracts';
import { Alert, Badge, Button, Skeleton, Textarea, toast } from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Mic, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';

const TONE: Record<VoiceStatus, 'neutral' | 'brand' | 'accent' | 'success'> = {
  sent: 'brand',
  in_progress: 'accent',
  completed: 'success',
  expired: 'neutral',
  cancelled: 'neutral',
};

const RECOMMENDATION_TONE = { progress: 'success', review: 'accent', hold: 'danger' } as const;

/**
 * v2+ voice interview in the application drawer: send a few questions, then listen to the
 * recorded answers with their transcripts and the AI's notes.
 */
export function VoiceInterviewSection({ detail: d }: { detail: ApplicationDetail }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const key = ['voice-interview', d.id];
  const query = useQuery({
    queryKey: key,
    queryFn: () => api.internal.voice.get(d.id),
    // Transcripts and the assessment arrive a little after the candidate finishes.
    refetchInterval: (q) =>
      q.state.data?.status === 'completed' && !q.state.data.assessment ? 5_000 : false,
  });
  const [composing, setComposing] = useState(false);
  const canSend = d.can.logCall && d.status === 'active';

  if (query.isPending)
    return <Skeleton className="h-16" aria-busy aria-label="Loading voice interview" />;
  if (query.isError) {
    return <Alert tone="error">{describeError(query.error)}</Alert>;
  }
  const v = query.data;
  return (
    <section className="grid gap-3" aria-labelledby={`voice-${d.id}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`voice-${d.id}`} className="text-sm font-semibold">
          Voice interview
        </h3>
        {v ? <Badge tone={TONE[v.status]}>{VOICE_STATUS_LABEL[v.status]}</Badge> : null}
      </div>
      {!v && !composing ? (
        <p className="text-sm text-muted-foreground">
          Ask a few questions the candidate answers out loud, in their own time. You get the
          recordings, transcripts and AI notes.
        </p>
      ) : null}
      {v ? <VoiceResult applicationId={d.id} voice={v} /> : null}
      {composing ? (
        <Composer
          jobTitle={d.job.title}
          onCancel={() => setComposing(false)}
          onSend={async (questions) => {
            queryClient.setQueryData(key, await api.internal.voice.send(d.id, { questions }));
            setComposing(false);
            toast.success('Voice interview sent');
          }}
        />
      ) : canSend ? (
        <Button
          size="sm"
          variant="outline"
          className="justify-self-start"
          onClick={() => setComposing(true)}
        >
          <Mic aria-hidden /> {v ? 'Send a new voice interview' : 'Send a voice interview'}
        </Button>
      ) : null}
    </section>
  );
}

function Composer({
  jobTitle,
  onSend,
  onCancel,
}: {
  jobTitle: string;
  onSend: (questions: string[]) => Promise<void>;
  onCancel: () => void;
}) {
  const [questions, setQuestions] = useState(() => defaultVoiceQuestions(jobTitle));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    const clean = questions.map((q) => q.trim()).filter(Boolean);
    if (clean.length === 0 || clean.some((q) => q.length < 10)) {
      setError('Write each question in full (10 characters or more)');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSend(clean);
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-2 rounded-lg border p-3">
      {questions.map((q, i) => (
        <div key={i} className="flex items-start gap-2">
          <label className="sr-only" htmlFor={`voice-q-${i}`}>
            Question {i + 1}
          </label>
          <Textarea
            id={`voice-q-${i}`}
            rows={2}
            value={q}
            maxLength={VOICE_LIMITS.promptChars}
            onChange={(e) =>
              setQuestions((cur) => cur.map((x, j) => (j === i ? e.target.value : x)))
            }
          />
          <Button
            size="icon"
            variant="ghost"
            aria-label={`Remove question ${i + 1}`}
            disabled={questions.length === 1}
            onClick={() => setQuestions((cur) => cur.filter((_, j) => j !== i))}
          >
            <Trash2 aria-hidden />
          </Button>
        </div>
      ))}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        {questions.length < VOICE_LIMITS.questions ? (
          <Button size="sm" variant="ghost" onClick={() => setQuestions((c) => [...c, ''])}>
            <Plus aria-hidden /> Add a question
          </Button>
        ) : null}
        <Button size="sm" className="ml-auto" loading={busy} onClick={() => void send()}>
          Send link
        </Button>
        <Button size="sm" variant="outline" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function VoiceResult({
  applicationId,
  voice: v,
}: {
  applicationId: string;
  voice: InternalVoiceInterview;
}) {
  const api = useApiClient();
  const [audio, setAudio] = useState<Record<string, string>>({});

  async function listen(answerId: string) {
    try {
      const { url } = await api.internal.voice.listen(applicationId, answerId);
      setAudio((cur) => ({ ...cur, [answerId]: url }));
    } catch (e) {
      toast.error(describeError(e));
    }
  }

  const a = v.assessment;
  return (
    <div className="grid gap-3 text-sm">
      <p className="text-muted-foreground">
        Sent {relativeTime(v.sentAt)}
        {v.completedAt ? ` · finished ${relativeTime(v.completedAt)}` : ''}
      </p>
      {a ? (
        <div className="grid gap-1.5 rounded-lg bg-subtle p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={RECOMMENDATION_TONE[a.recommendation]}>
              {PRESCREEN_RECOMMENDATION_LABEL[a.recommendation]}
            </Badge>
            {a.communication !== null ? <span>Communication {a.communication}/5</span> : null}
            {a.relevance !== null ? <span>Relevance {a.relevance}/5</span> : null}
            {v.assessmentMode === 'rules' ? (
              <span className="text-muted-foreground">(not scored by AI)</span>
            ) : null}
          </div>
          <p>{a.summary}</p>
          {a.strengths.length > 0 ? (
            <ul className="list-disc pl-5">
              {a.strengths.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          ) : null}
          {a.concerns.length > 0 ? (
            <ul className="list-disc pl-5 text-muted-foreground">
              {a.concerns.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : v.status === 'completed' ? (
        <p className="text-muted-foreground">Writing notes on the answers…</p>
      ) : null}
      <ol className="grid gap-2">
        {v.answers.map((ans) => (
          <li key={ans.no} className="grid gap-1 rounded-lg border p-3">
            <p className="font-medium">
              {ans.no}. {ans.prompt}
            </p>
            {ans.durationSec === null ? (
              <p className="text-muted-foreground">Not recorded yet.</p>
            ) : (
              <>
                <p className="text-muted-foreground">
                  {Math.floor(ans.durationSec / 60)}:{String(ans.durationSec % 60).padStart(2, '0')}{' '}
                  min
                </p>
                {audio[ans.id] ? (
                  <audio controls src={audio[ans.id]} className="w-full">
                    <track kind="captions" />
                  </audio>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    className="justify-self-start"
                    disabled={!ans.audioReady}
                    onClick={() => void listen(ans.id)}
                  >
                    {ans.audioReady ? 'Listen' : 'Checking the recording…'}
                  </Button>
                )}
                {ans.transcript ? (
                  <p className="leading-relaxed">“{ans.transcript}”</p>
                ) : ans.transcriptStatus === 'unavailable' ? (
                  <p className="text-xs text-muted-foreground">
                    No transcript: speech-to-text is not set up on this site.
                  </p>
                ) : ans.transcriptStatus === 'failed' ? (
                  <p className="text-xs text-muted-foreground">
                    This recording could not be transcribed.
                  </p>
                ) : null}
              </>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
