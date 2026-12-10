'use client';

import { useApiClient } from '@recruit/auth-client/react';
import type { ApplicationDetail } from '@recruit/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { InterviewRounds } from '../interviews/interview-rounds';
import { applicationKey, PIPELINE_KEY } from '../lib/keys';

/** FR-REC-16: interview rounds in the drawer, coordinated on the client's behalf. */
export function InterviewsSection({ detail: d }: { detail: ApplicationDetail }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  // Nothing to show before the client has shortlisted the profile.
  if (d.interviews.length === 0 && !d.can.scheduleInterview) return null;
  const save = (saved: ApplicationDetail) => {
    queryClient.setQueryData(applicationKey(d.id), saved);
    void queryClient.invalidateQueries({ queryKey: PIPELINE_KEY });
  };
  return (
    <InterviewRounds
      interviews={d.interviews}
      canSchedule={d.can.scheduleInterview}
      emptyHint="The client shortlisted this profile. Set up the first round, or offer times for the candidate to pick."
      actions={{
        schedule: async (body) => save(await api.internal.interviews.schedule(d.id, body)),
        interviewers: () => api.internal.interviews.interviewers(d.id),
        reschedule: async (id, body) => save(await api.internal.interviews.reschedule(id, body)),
        cancel: async (id, body) => save(await api.internal.interviews.cancel(id, body)),
        outcome: async (id, body) => save(await api.internal.interviews.outcome(id, body)),
        pickSlot: async (id, body) => save(await api.internal.interviews.pickSlot(id, body)),
      }}
    />
  );
}
