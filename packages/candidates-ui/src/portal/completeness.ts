import type { CandidateProfile } from '@recruit/contracts';

export interface CompletenessTip {
  key: string;
  label: string;
  /** Points it adds to the profile score; bigger gaps are listed first. */
  weight: number;
}

/**
 * What is still missing, in the same parts and weights as the API's profileScore, so the
 * checklist always adds up to the percentage shown.
 */
export function completenessTips(p: CandidateProfile): CompletenessTip[] {
  const tips: (CompletenessTip & { done: boolean })[] = [
    { key: 'name', label: 'Add your full name', weight: 10, done: Boolean(p.fullName) },
    {
      key: 'contact',
      label: 'Add an email or mobile number',
      weight: 10,
      done: Boolean(p.email || p.phone),
    },
    {
      key: 'headline',
      label: 'Add a headline or your current title',
      weight: 10,
      done: Boolean(p.headline || p.currentTitle),
    },
    { key: 'work', label: 'Add your work history', weight: 15, done: p.experiences.length > 0 },
    {
      key: 'experience',
      label: 'Add your total experience',
      weight: 5,
      done: p.totalExpMonths !== null,
    },
    { key: 'education', label: 'Add your education', weight: 10, done: p.educations.length > 0 },
    { key: 'skills', label: 'Add at least 3 skills', weight: 15, done: p.skills.length >= 3 },
    {
      key: 'pay',
      label: 'Add current and expected CTC',
      weight: 10,
      done: p.currentCtcPaise !== null && p.expectedCtcPaise !== null,
    },
    { key: 'notice', label: 'Add your notice period', weight: 5, done: p.noticeDays !== null },
    {
      key: 'location',
      label: 'Add your city or preferred locations',
      weight: 5,
      done: p.currentLocation !== null || p.preferredLocations.length > 0,
    },
    { key: 'resume', label: 'Upload your resume', weight: 5, done: p.documents.length > 0 },
  ];
  return tips
    .filter((t) => !t.done)
    .sort((a, b) => b.weight - a.weight)
    .map(({ key, label, weight }) => ({ key, label, weight }));
}

/** The newest resume, when it has been read and the candidate has not gone through it yet. */
export function pendingReview(p: CandidateProfile) {
  return p.documents.find((d) => d.isPrimary && d.parseStatus === 'parsed' && !d.reviewedAt);
}

export const MY_PROFILE_KEY = ['candidate-portal', 'profile'] as const;
export const suggestionKey = (documentId: string) =>
  ['candidate-portal', 'suggestion', documentId] as const;
