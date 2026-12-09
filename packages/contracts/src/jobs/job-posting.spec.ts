import type { PublicJobDetail } from './job-board';
import { jobPostingJsonLd, scriptJson } from './job-posting';

const job: PublicJobDetail = {
  id: '01JOB00000000000000000000A',
  slug: 'java-developer-abc',
  title: 'Java Developer',
  company: null,
  workMode: 'remote',
  employmentType: 'contract',
  minExpMonths: 36,
  maxExpMonths: 72,
  minCtcPaise: 1_200_000_00,
  maxCtcPaise: 2_000_000_00,
  locations: ['Pune'],
  skills: ['Java', 'Kafka'],
  snippet: 'Build things',
  postedAt: '2026-12-01T00:00:00.000Z',
  closesAt: '2026-12-31T00:00:00.000Z',
  description: '<p>Build things</p>',
  openings: 2,
  questions: [],
  places: [{ city: 'Pune', state: 'Maharashtra' }],
  updatedAt: '2026-12-02T00:00:00.000Z',
};

const options = {
  url: 'https://jobs.example.com/jobs/java-developer-abc',
  siteName: 'TalentBridge',
  siteUrl: 'https://jobs.example.com',
};

describe('jobPostingJsonLd', () => {
  it('describes the job for Google Jobs, hiding a confidential client', () => {
    expect(jobPostingJsonLd(job, options)).toEqual({
      '@context': 'https://schema.org/',
      '@type': 'JobPosting',
      title: 'Java Developer',
      description: '<p>Build things</p>',
      identifier: { '@type': 'PropertyValue', name: 'TalentBridge', value: job.id },
      datePosted: job.postedAt,
      validThrough: job.closesAt,
      employmentType: 'CONTRACTOR',
      hiringOrganization: {
        '@type': 'Organization',
        name: 'TalentBridge',
        sameAs: 'https://jobs.example.com',
      },
      jobLocation: {
        '@type': 'Place',
        address: {
          '@type': 'PostalAddress',
          addressLocality: 'Pune',
          addressRegion: 'Maharashtra',
          addressCountry: 'IN',
        },
      },
      jobLocationType: 'TELECOMMUTE',
      applicantLocationRequirements: { '@type': 'Country', name: 'India' },
      baseSalary: {
        '@type': 'MonetaryAmount',
        currency: 'INR',
        value: {
          '@type': 'QuantitativeValue',
          minValue: 1_200_000,
          maxValue: 2_000_000,
          unitText: 'YEAR',
        },
      },
      experienceRequirements: {
        '@type': 'OccupationalExperienceRequirements',
        monthsOfExperience: 36,
      },
      skills: 'Java, Kafka',
      totalJobOpenings: 2,
      directApply: true,
      url: options.url,
    });
  });

  it('names a public client and leaves out what is unknown', () => {
    const ld = jobPostingJsonLd(
      {
        ...job,
        company: 'Acme',
        workMode: 'onsite',
        minCtcPaise: null,
        maxCtcPaise: null,
        minExpMonths: 0,
        closesAt: null,
        places: [],
        skills: [],
      },
      options,
    );
    expect(ld.hiringOrganization).toEqual({ '@type': 'Organization', name: 'Acme' });
    for (const key of [
      'validThrough',
      'jobLocation',
      'jobLocationType',
      'baseSalary',
      'experienceRequirements',
      'skills',
    ]) {
      expect(ld).not.toHaveProperty(key);
    }
  });

  it('cannot break out of its script tag', () => {
    expect(scriptJson({ d: '</script><script>alert(1)</script>' })).not.toContain('</script>');
  });
});
