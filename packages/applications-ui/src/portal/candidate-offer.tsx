'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import { formatLakhs } from '@recruit/candidates-ui';
import {
  JOINING_DOC_LIMITS,
  JOINING_DOC_TYPE_LABEL,
  JOINING_DOC_TYPES,
  type JoiningDocType,
  type MyApplication,
} from '@recruit/contracts';
import { Badge, Button, Select, toast } from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileUp, Trash2 } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { MY_APPLICATIONS_KEY } from '../lib/keys';
import { ReasonDialog } from '../lib/reason-dialog';

const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });

const kb = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;

/**
 * FR-CAN-15: the offer as the candidate sees it. They accept or decline it themselves, and once
 * accepted, upload what the employer needs for joining.
 */
export function CandidateOfferCard({ application: a }: { application: MyApplication }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [declining, setDeclining] = useState(false);
  const offer = a.offer;
  if (!offer || offer.status === 'declined') return null;

  async function accept() {
    if (!offer) return;
    setBusy(true);
    try {
      await api.candidate.offers.respond(offer.id, { decision: 'accept', version: offer.version });
      await queryClient.invalidateQueries({ queryKey: MY_APPLICATIONS_KEY });
      toast.success('Offer accepted. Congratulations!');
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="Your offer"
      className="grid gap-3 rounded-xl border border-success/30 bg-success-soft/60 p-4 text-sm"
    >
      <div className="grid gap-1">
        <p className="font-semibold">
          {offer.joinedOn ? 'You joined' : 'Offer'}: {formatLakhs(offer.offeredCtcPaise)} a year
        </p>
        <p className="text-muted-foreground">
          {offer.joinedOn
            ? `Joined ${day(offer.joinedOn)}. All the best in your new role.`
            : offer.status === 'made'
              ? `Made on ${day(offer.offerDate)}${offer.expectedJoiningDate ? `, joining ${day(offer.expectedJoiningDate)}` : ''}. Let us know your answer.`
              : offer.expectedJoiningDate
                ? `Expected joining ${day(offer.expectedJoiningDate)}. Your recruiter will help with the next steps.`
                : 'Your recruiter will help with the next steps.'}
        </p>
      </div>
      {offer.canRespond ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" loading={busy} onClick={() => void accept()}>
            Accept offer
          </Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => setDeclining(true)}>
            Decline
          </Button>
          <ReasonDialog
            open={declining}
            onOpenChange={setDeclining}
            title="Decline this offer?"
            description={`This also closes your application for ${a.job.title}.`}
            category="candidate_drop"
            confirmLabel="Decline offer"
            withNote
            onConfirm={async (reasonId, note) => {
              await api.candidate.offers.respond(offer.id, {
                decision: 'decline',
                reasonId,
                note: note ?? null,
                version: offer.version,
              });
              await queryClient.invalidateQueries({ queryKey: MY_APPLICATIONS_KEY });
              toast.success('Offer declined');
            }}
          />
        </div>
      ) : null}
      {offer.status === 'accepted' ? (
        <JoiningDocuments offerId={offer.id} canUpload={offer.canUpload} />
      ) : null}
    </section>
  );
}

function JoiningDocuments({ offerId, canUpload }: { offerId: string; canUpload: boolean }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const key = ['candidate', 'offer-documents', offerId];
  const docs = useQuery({ queryKey: key, queryFn: () => api.candidate.offers.documents(offerId) });
  const [docType, setDocType] = useState<JoiningDocType>('signed_offer');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const selectId = useId();

  async function upload(file: File | undefined) {
    if (!file) return;
    if (file.size > JOINING_DOC_LIMITS.bytes) {
      toast.error('Files up to 5 MB');
      return;
    }
    setBusy(true);
    try {
      queryClient.setQueryData(key, await api.candidate.offers.upload(offerId, docType, file));
      toast.success('Document uploaded');
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  async function remove(documentId: string) {
    try {
      queryClient.setQueryData(key, await api.candidate.offers.remove(offerId, documentId));
    } catch (e) {
      toast.error(describeError(e));
    }
  }

  async function open(documentId: string) {
    try {
      const { url } = await api.candidate.offers.download(offerId, documentId);
      window.open(url, '_blank', 'noopener');
    } catch (e) {
      toast.error(describeError(e));
    }
  }

  return (
    <div className="grid gap-2 border-t border-success/20 pt-3">
      <h3 className="font-semibold">Documents for joining</h3>
      <p className="text-muted-foreground">
        Shared only with our recruitment team, who pass on what your employer needs. PDF, JPG or
        PNG, up to 5 MB each.
      </p>
      {docs.data && docs.data.length > 0 ? (
        <ul className="grid gap-1.5">
          {docs.data.map((d) => (
            <li
              key={d.id}
              className="flex flex-wrap items-center gap-2 rounded-lg bg-card px-3 py-2"
            >
              <span className="mr-auto grid min-w-0">
                <span className="font-medium">{JOINING_DOC_TYPE_LABEL[d.docType]}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {d.fileName} · {kb(d.size)}
                </span>
              </span>
              {d.ready ? null : <Badge tone="neutral">Checking</Badge>}
              <Button
                size="icon"
                variant="ghost"
                disabled={!d.ready}
                aria-label={`Open ${d.fileName}`}
                onClick={() => void open(d.id)}
              >
                <Download aria-hidden />
              </Button>
              {canUpload ? (
                <Button
                  size="icon"
                  variant="ghost"
                  className="text-destructive"
                  aria-label={`Remove ${d.fileName}`}
                  onClick={() => void remove(d.id)}
                >
                  <Trash2 aria-hidden />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {canUpload ? (
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={selectId} className="sr-only">
            Document type
          </label>
          <Select
            id={selectId}
            value={docType}
            onChange={(e) => setDocType(e.target.value as JoiningDocType)}
            className="h-10 w-64 text-sm"
          >
            {JOINING_DOC_TYPES.map((t) => (
              <option key={t} value={t}>
                {JOINING_DOC_TYPE_LABEL[t]}
              </option>
            ))}
          </Select>
          <input
            ref={input}
            type="file"
            accept="application/pdf,image/jpeg,image/png"
            className="sr-only"
            aria-label="Choose a document"
            onChange={(e) => void upload(e.target.files?.[0])}
          />
          <Button size="sm" variant="outline" loading={busy} onClick={() => input.current?.click()}>
            <FileUp aria-hidden /> Upload
          </Button>
        </div>
      ) : null}
    </div>
  );
}
