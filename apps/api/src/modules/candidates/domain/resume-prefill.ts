import { type CandidateProfile, type ResumeContent, ResumeContentSchema } from '@recruit/contracts';

/** A first draft of the builder's resume from the candidate's profile. */
export function resumeFromProfile(p: CandidateProfile): ResumeContent {
  return ResumeContentSchema.parse({
    fullName: p.fullName ?? '',
    headline: p.headline ?? p.currentTitle ?? '',
    email: p.email ?? '',
    phone: p.phone ?? '',
    location: p.currentLocation?.name ?? '',
    summary: p.summary ?? '',
    experience: p.experiences.slice(0, 12).map((e) => ({
      title: e.title,
      company: e.company,
      start: e.startMonth ?? '',
      end: e.isCurrent ? '' : (e.endMonth ?? ''),
      current: e.isCurrent,
      bullets: (e.description ?? '')
        .split(/\n+|(?<=\.)\s+(?=[A-Z])/)
        .map((b) => b.replace(/^[-•*]\s*/, '').trim())
        .filter((b) => b.length > 2)
        .slice(0, 8)
        .map((b) => b.slice(0, 300)),
    })),
    education: p.educations.slice(0, 6).map((e) => ({
      degree: e.degree,
      institution: e.institution ?? '',
      year: e.endYear ? String(e.endYear) : '',
      detail: [e.specialization, e.grade].filter(Boolean).join(' · '),
    })),
    skills: p.skills.slice(0, 40).map((s) => s.name),
  });
}
