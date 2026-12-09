import type { PublicJobDetail } from './job-board';
import type { EmploymentType } from './jobs';

/** schema.org employmentType values Google Jobs understands. */
const EMPLOYMENT: Record<EmploymentType, string> = {
  full_time: 'FULL_TIME',
  part_time: 'PART_TIME',
  contract: 'CONTRACTOR',
  internship: 'INTERN',
};

/**
 * FR-CAN-05: Google Jobs structured data (schema.org JobPosting) for a job page. Confidential
 * jobs are posted under the agency's name, never the client's. Money is in rupees, not paise.
 */
export function jobPostingJsonLd(
  job: PublicJobDetail,
  options: { url: string; siteName: string; siteUrl: string },
): Record<string, unknown> {
  const rupees = (paise: number | null) => (paise === null ? undefined : Math.round(paise / 100));
  const min = rupees(job.minCtcPaise);
  const max = rupees(job.maxCtcPaise);
  const remote = job.workMode === 'remote';
  const places = job.places.map((p) => ({
    '@type': 'Place',
    address: {
      '@type': 'PostalAddress',
      ...(p.city ? { addressLocality: p.city } : {}),
      ...(p.state ? { addressRegion: p.state } : {}),
      addressCountry: 'IN',
    },
  }));

  return {
    '@context': 'https://schema.org/',
    '@type': 'JobPosting',
    title: job.title,
    description: job.description,
    identifier: { '@type': 'PropertyValue', name: options.siteName, value: job.id },
    datePosted: job.postedAt,
    ...(job.closesAt ? { validThrough: job.closesAt } : {}),
    employmentType: EMPLOYMENT[job.employmentType],
    hiringOrganization: job.company
      ? { '@type': 'Organization', name: job.company }
      : { '@type': 'Organization', name: options.siteName, sameAs: options.siteUrl },
    ...(places.length > 0 ? { jobLocation: places.length === 1 ? places[0] : places } : {}),
    ...(remote
      ? {
          jobLocationType: 'TELECOMMUTE',
          applicantLocationRequirements: { '@type': 'Country', name: 'India' },
        }
      : {}),
    ...(min !== undefined || max !== undefined
      ? {
          baseSalary: {
            '@type': 'MonetaryAmount',
            currency: 'INR',
            value: {
              '@type': 'QuantitativeValue',
              ...(min !== undefined ? { minValue: min } : {}),
              ...(max !== undefined ? { maxValue: max } : {}),
              unitText: 'YEAR',
            },
          },
        }
      : {}),
    ...(job.minExpMonths > 0
      ? {
          experienceRequirements: {
            '@type': 'OccupationalExperienceRequirements',
            monthsOfExperience: job.minExpMonths,
          },
        }
      : {}),
    ...(job.skills.length > 0 ? { skills: job.skills.join(', ') } : {}),
    totalJobOpenings: job.openings,
    directApply: true,
    url: options.url,
  };
}

/** JSON for an inline <script>: "<" is escaped so the text can never close the tag. */
export function scriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}
