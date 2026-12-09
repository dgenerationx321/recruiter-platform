'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import {
  CANDIDATE_VISIBILITIES,
  CANDIDATE_VISIBILITY_LABEL,
  type CandidateProfile,
  type CandidateVisibility,
} from '@recruit/contracts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, cn, toast } from '@recruit/ui';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useId, useState } from 'react';
import { MY_PROFILE_KEY } from './completeness';

const DESCRIPTION: Record<CandidateVisibility, string> = {
  public: 'Recruiters can find you, and can share your profile with employers for matching jobs.',
  recruiters: 'Only our recruiters can find you. Employers see you only when you apply.',
  hidden: 'Nobody can find you in search. Jobs you apply to still see your profile.',
};

/** FR-CAN-16: who can find the profile. Saved as soon as it changes. */
export function VisibilityCard({ profile }: { profile: CandidateProfile }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const id = useId();
  const [saving, setSaving] = useState<CandidateVisibility | null>(null);

  async function choose(visibility: CandidateVisibility) {
    if (visibility === profile.visibility || saving) return;
    setSaving(visibility);
    try {
      const saved = await api.candidate.profile.update({ version: profile.version, visibility });
      queryClient.setQueryData(MY_PROFILE_KEY, saved);
      toast.success(`Profile visibility: ${CANDIDATE_VISIBILITY_LABEL[visibility]}`);
    } catch (e) {
      toast.error(describeError(e));
      void queryClient.invalidateQueries({ queryKey: MY_PROFILE_KEY });
    } finally {
      setSaving(null);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle id={`${id}-title`} className="text-base">
          Who can find you
        </CardTitle>
        <CardDescription>You can change this at any time.</CardDescription>
      </CardHeader>
      <CardContent className="pt-3">
        <div role="radiogroup" aria-labelledby={`${id}-title`} className="grid gap-2">
          {CANDIDATE_VISIBILITIES.map((v) => {
            // Shows the choice at once; a failed save puts the stored value back.
            const checked = (saving ?? profile.visibility) === v;
            return (
              <label
                key={v}
                className={cn(
                  'flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors hover:bg-subtle has-focus-visible:outline-2 has-focus-visible:outline-ring',
                  checked && 'border-primary/50 bg-primary-soft/40',
                )}
              >
                <input
                  type="radio"
                  name={`${id}-visibility`}
                  value={v}
                  checked={checked}
                  disabled={saving !== null}
                  onChange={() => void choose(v)}
                  className="mt-1 size-4 shrink-0 accent-primary"
                />
                <span className="grid gap-0.5">
                  <span className="flex items-center gap-1.5 text-sm font-semibold">
                    {CANDIDATE_VISIBILITY_LABEL[v]}
                    {saving === v ? (
                      <Loader2 className="size-3.5 animate-spin" aria-label="Saving" />
                    ) : null}
                  </span>
                  <span className="text-sm text-muted-foreground">{DESCRIPTION[v]}</span>
                </span>
              </label>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
