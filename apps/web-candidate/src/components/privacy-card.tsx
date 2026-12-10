'use client';

import { useApiClient, useSignOut } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  Field,
  FieldError,
  FieldLabel,
  Input,
  toast,
} from '@recruit/ui';
import { Download, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

/** FR-ADM-13: the candidate's DPDP rights: a copy of their data, and erasing the account. */
export function PrivacyCard() {
  const api = useApiClient();
  const router = useRouter();
  const signOut = useSignOut(() => router.replace('/'));
  const [downloading, setDownloading] = useState(false);
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function download() {
    setDownloading(true);
    try {
      const data = await api.candidate.privacy.export();
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = `my-data-${data.exportedAt.slice(0, 10)}.json`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1_000);
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setDownloading(false);
    }
  }

  async function erase() {
    if (word !== 'DELETE') {
      setError('Type DELETE to confirm');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.candidate.privacy.erase({ confirm: 'DELETE' });
      toast.success('Your account has been deleted');
      // The session is already gone; this clears the page's cached data and leaves.
      signOut.mutate();
    } catch (e) {
      setError(describeError(e));
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your data</CardTitle>
        <CardDescription>
          Under India&apos;s DPDP Act you can get a copy of the data we hold about you, or delete
          your account.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        <Button variant="outline" loading={downloading} onClick={() => void download()}>
          <Download aria-hidden /> Download my data
        </Button>
        <Button variant="ghost" className="text-destructive" onClick={() => setOpen(true)}>
          <Trash2 aria-hidden /> Delete my account
        </Button>
      </CardContent>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader
            title="Delete your account?"
            description="Your profile, resumes, saved jobs and alerts are erased and you are signed out everywhere. Open applications are withdrawn. Employers keep only an anonymous record of past applications. This cannot be undone."
          />
          <DialogBody>
            <Field>
              <FieldLabel htmlFor="erase-word">Type DELETE to confirm</FieldLabel>
              <Input
                id="erase-word"
                autoComplete="off"
                value={word}
                onChange={(e) => setWord(e.target.value)}
                aria-invalid={error ? true : undefined}
              />
              <FieldError>{error}</FieldError>
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
              Keep my account
            </Button>
            <Button variant="destructive" loading={busy} onClick={() => void erase()}>
              Delete for good
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
