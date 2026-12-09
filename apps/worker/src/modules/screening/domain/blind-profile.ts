/** A candidate as the scorer may see them: work, skills and education only. */
export interface ProfileForScoring {
  fullName: string | null;
  headline: string | null;
  currentTitle: string | null;
  currentCompany: string | null;
  totalExpMonths: number | null;
  skills: string[];
  experiences: {
    title: string;
    company: string;
    startMonth: string | null;
    endMonth: string | null;
    isCurrent: boolean;
    description: string | null;
  }[];
  educations: {
    degree: string;
    specialization: string | null;
    institution: string | null;
    endYear: number | null;
  }[];
  summary: string | null;
  resumeText: string | null;
}

/** Characters of resume text the scorer reads. */
export const MAX_RESUME_CHARS = 14_000;

const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
const PHONE = /(\+?\d[\d\s().-]{7,}\d)/g;
const URL = /\bhttps?:\/\/\S+|\bwww\.\S+|\blinkedin\.com\/\S+/gi;
/** Lines that state protected attributes; dropped whole (docs/prd.md §6.3 blind scoring). */
const PROTECTED_LINE =
  /^.*\b(date of birth|d\.?o\.?b|age|gender|sex|marital status|married|unmarried|religion|caste|nationality|father'?s name|mother'?s name|spouse|address|photo)\b.*$/gim;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * The blind profile (docs/prd.md §6.2 step 2): no name, contact details, links, photos, age,
 * gender, marital status, religion, caste or address. The name is replaced wherever it appears,
 * so a resume cannot leak it through its header.
 */
export function blindProfile(p: ProfileForScoring): string {
  const names = (p.fullName ?? '')
    .split(/\s+/)
    .filter((n) => n.length >= 3)
    .map((n) => new RegExp(`\\b${escapeRegExp(n)}\\b`, 'gi'));
  // Contact details first: replacing the name inside an email would hide it from EMAIL.
  const scrub = (text: string) =>
    names
      .reduce(
        (t, re) => t.replace(re, '[candidate]'),
        text.replace(EMAIL, '[email]').replace(URL, '[link]').replace(PHONE, '[phone]'),
      )
      .replace(PROTECTED_LINE, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

  const years = (m: number) => Math.round((m / 12) * 10) / 10;
  const lines = [
    p.headline ? `Headline: ${p.headline}` : null,
    p.currentTitle
      ? `Current role: ${p.currentTitle}${p.currentCompany ? ` at ${p.currentCompany}` : ''}`
      : null,
    p.totalExpMonths !== null ? `Total experience: ${years(p.totalExpMonths)} years` : null,
    p.skills.length > 0 ? `Skills: ${p.skills.join(', ')}` : null,
    p.experiences.length > 0
      ? `Work history:\n${p.experiences
          .map(
            (e) =>
              `- ${e.title} at ${e.company} (${e.startMonth ?? '?'} to ${e.isCurrent ? 'present' : (e.endMonth ?? '?')})${e.description ? `: ${e.description}` : ''}`,
          )
          .join('\n')}`
      : null,
    p.educations.length > 0
      ? `Education:\n${p.educations
          .map(
            (e) =>
              `- ${e.degree}${e.specialization ? `, ${e.specialization}` : ''}${e.institution ? `, ${e.institution}` : ''}${e.endYear ? ` (${e.endYear})` : ''}`,
          )
          .join('\n')}`
      : null,
    p.summary ? `Summary: ${p.summary}` : null,
    p.resumeText ? `Resume text:\n${p.resumeText.slice(0, MAX_RESUME_CHARS)}` : null,
  ].filter((l): l is string => Boolean(l));
  return scrub(lines.join('\n\n'));
}
