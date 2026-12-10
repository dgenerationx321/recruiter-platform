'use client';

import { relativeTime } from '@recruit/auth-ui';
import { formatExpMonths, formatLakhs, formatNotice } from '@recruit/candidates-ui';
import {
  CLIENT_SUBMISSION_STATUS_LABEL,
  type ClientSubmissionItem,
  SCORE_BUCKET_LABEL,
  sharedSkills,
} from '@recruit/contracts';
import { Button, Dialog, DialogBody, DialogContent, DialogHeader } from '@recruit/ui';
import type { ReactNode } from 'react';

const dash = <span className="text-muted-foreground">Not given</span>;

/**
 * FR-CLI-08: two to four submitted profiles side by side, so a hiring manager can weigh them
 * without flipping between dialogs. Only what the list already shows; no contact details.
 */
export function SubmissionCompare({
  items,
  open,
  onOpenChange,
  onOpenProfile,
}: {
  items: ClientSubmissionItem[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenProfile: (id: string) => void;
}) {
  const common = sharedSkills(items.map((s) => s.candidate.skills));
  const commonSet = new Set(common.map((k) => k.toLowerCase()));

  const rows: { label: string; cell: (s: ClientSubmissionItem) => ReactNode }[] = [
    { label: 'Status', cell: (s) => CLIENT_SUBMISSION_STATUS_LABEL[s.status] },
    { label: 'AI fit', cell: (s) => (s.aiFit ? SCORE_BUCKET_LABEL[s.aiFit.bucket] : dash) },
    {
      label: 'Current role',
      cell: (s) =>
        [s.candidate.currentTitle, s.candidate.currentCompany].filter(Boolean).join(' at ') || dash,
    },
    {
      label: 'Experience',
      cell: (s) =>
        s.candidate.totalExpMonths !== null ? formatExpMonths(s.candidate.totalExpMonths) : dash,
    },
    { label: 'Location', cell: (s) => s.candidate.location ?? dash },
    {
      label: 'Current CTC',
      cell: (s) => (s.currentCtcPaise !== null ? formatLakhs(s.currentCtcPaise) : dash),
    },
    {
      label: 'Expected CTC',
      cell: (s) => (s.expectedCtcPaise !== null ? formatLakhs(s.expectedCtcPaise) : dash),
    },
    { label: 'Notice', cell: (s) => (s.noticeDays !== null ? formatNotice(s.noticeDays) : dash) },
    {
      label: 'Other skills',
      cell: (s) => {
        const own = s.candidate.skills.filter((k) => !commonSet.has(k.toLowerCase()));
        return own.length > 0 ? own.join(', ') : dash;
      },
    },
    { label: 'Why they fit', cell: (s) => <span className="line-clamp-6">{s.summary}</span> },
    {
      label: 'Key points',
      cell: (s) =>
        s.keyPoints.length > 0 ? (
          <ul className="list-disc pl-4">
            {s.keyPoints.map((k) => (
              <li key={k}>{k}</li>
            ))}
          </ul>
        ) : (
          dash
        ),
    },
    { label: 'Sent', cell: (s) => relativeTime(s.submittedAt) },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-5xl">
        <DialogHeader
          title="Compare candidates"
          description={
            common.length > 0
              ? `All of them have: ${common.join(', ')}`
              : 'They share no listed skills.'
          }
        />
        <DialogBody>
          <div className="-mx-1 overflow-x-auto px-1">
            <table className="w-full min-w-[640px] table-fixed border-collapse text-sm">
              <caption className="sr-only">Candidates side by side</caption>
              <thead>
                <tr>
                  <th scope="col" className="w-32 p-2 text-left align-bottom">
                    <span className="sr-only">Detail</span>
                  </th>
                  {items.map((s) => (
                    <th key={s.id} scope="col" className="p-2 text-left align-bottom font-semibold">
                      <span className="block text-[15px]">
                        {s.candidate.fullName ?? 'Candidate'}
                      </span>
                      <Button variant="link" size="sm" onClick={() => onOpenProfile(s.id)}>
                        Open profile
                      </Button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.label} className="border-t align-top">
                    <th scope="row" className="p-2 text-left font-medium text-muted-foreground">
                      {r.label}
                    </th>
                    {items.map((s) => (
                      <td key={s.id} className="p-2 leading-relaxed tabular-nums">
                        {r.cell(s)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
