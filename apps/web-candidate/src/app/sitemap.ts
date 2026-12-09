import type { MetadataRoute } from 'next';
import { jobSitemap, siteUrl } from '../lib/job-board';

/** Rebuilt at most every 15 minutes. */
export const revalidate = 900;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // During a build the API may not be running; the job list fills in on the first revalidation.
  const jobs = await jobSitemap().catch(() => []);
  return [
    { url: siteUrl('/'), changeFrequency: 'daily', priority: 1 },
    { url: siteUrl('/jobs'), changeFrequency: 'hourly', priority: 0.9 },
    ...jobs.map((job) => ({
      url: siteUrl(`/jobs/${job.slug}`),
      lastModified: job.updatedAt,
      changeFrequency: 'daily' as const,
      priority: 0.8,
    })),
  ];
}
