'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import { type PublicVoiceInterview, VOICE_LIMITS } from '@recruit/contracts';
import { Alert, Badge, Button, Card, CardContent, Skeleton } from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Mic, RotateCcw, Square, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

const minutes = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** The browser's best recording format that the API accepts. */
function recorderType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'].find((t) =>
    MediaRecorder.isTypeSupported(t),
  );
}

/**
 * v2+ voice interview: the candidate records an answer to each question, can listen and record
 * again, and sends when done. Without a microphone they can upload an audio file instead.
 */
export function VoiceRecorder({ token }: { token: string }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const key = ['voice', token];
  const query = useQuery({
    queryKey: key,
    queryFn: () => api.public.voice.view(token),
    retry: false,
  });
  const [error, setError] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);

  if (query.isPending) return <Skeleton className="h-96" />;
  if (query.isError) {
    return (
      <Alert tone="error" title="This link does not work">
        It may have been replaced by a newer one. Ask your recruiter to send it again.
      </Alert>
    );
  }
  const v = query.data;
  const open = v.status === 'sent' || v.status === 'in_progress';
  const allDone = v.questions.every((q) => q.answered);

  async function finish() {
    setFinishing(true);
    setError(null);
    try {
      queryClient.setQueryData(key, await api.public.voice.complete(token));
    } catch (e) {
      setError(describeError(e));
    } finally {
      setFinishing(false);
    }
  }

  return (
    <div className="grid gap-5">
      <header className="grid gap-1">
        <h1 className="font-display text-3xl font-medium tracking-[-0.01em]">
          {v.candidateFirstName ? `Hi ${v.candidateFirstName}, ` : ''}a short voice interview
        </h1>
        <p className="text-muted-foreground">
          For {v.jobTitle}
          {v.company ? ` at ${v.company}` : ''}. Answer each question out loud, up to{' '}
          {VOICE_LIMITS.answerSeconds / 60} minutes each. You can listen and record again before you
          send.
        </p>
      </header>
      {v.status === 'completed' ? (
        <Alert tone="success" title="Thank you, your answers are with the recruiter">
          They will be in touch about the next step.
        </Alert>
      ) : v.status === 'expired' ? (
        <Alert tone="warning" title="This link has expired">
          Ask your recruiter for a new one.
        </Alert>
      ) : null}
      {open ? (
        <>
          <ol className="grid gap-4">
            {v.questions.map((q) => (
              <li key={q.no}>
                <QuestionCard
                  token={token}
                  no={q.no}
                  prompt={q.prompt}
                  answered={q.answered}
                  onSaved={(next) => queryClient.setQueryData(key, next)}
                />
              </li>
            ))}
          </ol>
          {error ? <Alert tone="error">{error}</Alert> : null}
          <Button size="lg" disabled={!allDone} loading={finishing} onClick={() => void finish()}>
            Send my answers
          </Button>
          {!allDone ? (
            <p className="text-sm text-muted-foreground">Answer every question to send.</p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function QuestionCard({
  token,
  no,
  prompt,
  answered,
  onSaved,
}: {
  token: string;
  no: number;
  prompt: string;
  answered: boolean;
  onSaved: (v: PublicVoiceInterview) => void;
}) {
  const api = useApiClient();
  const [state, setState] = useState<'idle' | 'recording' | 'review' | 'saving'>('idle');
  const [seconds, setSeconds] = useState(0);
  const [clip, setClip] = useState<{ blob: Blob; url: string; seconds: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const started = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(
    () => () => {
      if (timer.current) clearInterval(timer.current);
      recorder.current?.stream.getTracks().forEach((t) => t.stop());
    },
    [],
  );

  async function start() {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = recorderType();
      const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        const took = (Date.now() - started.current) / 1000;
        setClip({ blob, url: URL.createObjectURL(blob), seconds: took });
        setState('review');
      };
      recorder.current = rec;
      started.current = Date.now();
      setSeconds(0);
      rec.start();
      setState('recording');
      timer.current = setInterval(() => {
        const s = (Date.now() - started.current) / 1000;
        setSeconds(s);
        if (s >= VOICE_LIMITS.answerSeconds) stop();
      }, 250);
    } catch {
      setError('We could not use your microphone. Allow access, or upload a recording instead.');
    }
  }

  function stop() {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    if (recorder.current?.state === 'recording') recorder.current.stop();
  }

  async function save(blob: Blob, length: number) {
    setState('saving');
    setError(null);
    try {
      onSaved(await api.public.voice.answer(token, no, blob, length));
      setClip(null);
      setState('idle');
    } catch (e) {
      setError(describeError(e));
      setState(clip ? 'review' : 'idle');
    }
  }

  async function uploadFile(file: File | undefined) {
    if (!file) return;
    if (file.size > VOICE_LIMITS.answerBytes) {
      setError('Recordings up to 8 MB');
      return;
    }
    // The browser can read the length of most audio files; 60 s when it cannot.
    const length = await new Promise<number>((resolve) => {
      const audio = new Audio(URL.createObjectURL(file));
      audio.onloadedmetadata = () =>
        resolve(Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 60);
      audio.onerror = () => resolve(60);
    });
    await save(file, Math.min(length, VOICE_LIMITS.answerSeconds));
    if (fileInput.current) fileInput.current.value = '';
  }

  return (
    <Card>
      <CardContent className="grid gap-3 pt-5">
        <div className="flex items-start justify-between gap-3">
          <p className="font-medium">
            {no}. {prompt}
          </p>
          {answered ? (
            <Badge tone="success">
              <CheckCircle2 className="size-3.5" aria-hidden /> Recorded
            </Badge>
          ) : null}
        </div>
        {state === 'recording' ? (
          <div className="flex items-center gap-3" aria-live="polite">
            <span className="size-2.5 animate-pulse rounded-full bg-destructive" aria-hidden />
            <span className="tabular-nums">
              Recording {minutes(seconds)} / {minutes(VOICE_LIMITS.answerSeconds)}
            </span>
            <Button size="sm" variant="outline" onClick={stop}>
              <Square aria-hidden /> Stop
            </Button>
          </div>
        ) : clip && (state === 'review' || state === 'saving') ? (
          <div className="grid gap-2">
            <audio controls src={clip.url} className="w-full">
              <track kind="captions" />
            </audio>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                loading={state === 'saving'}
                onClick={() => void save(clip.blob, clip.seconds)}
              >
                Use this answer
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={state === 'saving'}
                onClick={() => void start()}
              >
                <RotateCcw aria-hidden /> Record again
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void start()} disabled={state === 'saving'}>
              <Mic aria-hidden /> {answered ? 'Record again' : 'Record answer'}
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept="audio/*"
              className="sr-only"
              aria-label={`Upload a recording for question ${no}`}
              onChange={(e) => void uploadFile(e.target.files?.[0])}
            />
            <Button
              size="sm"
              variant="ghost"
              loading={state === 'saving'}
              onClick={() => fileInput.current?.click()}
            >
              <Upload aria-hidden /> Upload a recording
            </Button>
          </div>
        )}
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
      </CardContent>
    </Card>
  );
}
