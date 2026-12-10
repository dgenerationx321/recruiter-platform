import { z } from 'zod';

// ── DPDP data rights for candidates (FR-ADM-13) ──

/** Typing DELETE confirms that the person means it. */
export const EraseAccountRequestSchema = z.object({
  confirm: z.literal('DELETE', { error: 'Type DELETE to confirm' }),
});
export type EraseAccountRequest = z.output<typeof EraseAccountRequestSchema>;

/** Everything we hold about the candidate, as JSON (the right to access). */
export interface MyDataExport {
  exportedAt: string;
  profile: Record<string, unknown>;
  documents: { name: string; type: string; uploadedAt: string }[];
  applications: {
    job: string;
    company: string | null;
    stage: string;
    status: string;
    appliedAt: string;
  }[];
  consents: { company: string; status: string; requestedAt: string; respondedAt: string | null }[];
  messages: { from: 'you' | 'recruiter'; body: string; at: string }[];
  savedJobs: number;
  jobAlerts: { criteria: unknown; frequency: string }[];
  builtResumes: { name: string; updatedAt: string }[];
  notificationPreferences: { email: boolean; whatsapp: boolean; sms: boolean } | null;
}
