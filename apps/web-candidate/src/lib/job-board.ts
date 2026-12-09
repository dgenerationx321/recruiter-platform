import type {
  JobBoardQueryInput,
  JobBoardResult,
  JobSitemapEntry,
  PublicJobDetail,
} from '@recruit/contracts';
import { publicEnv } from '../env';

/** Seconds a job-board response may be reused by the page cache. */
const REVALIDATE = 60;

async function get<T>(path: string, revalidate = REVALIDATE): Promise<T | null> {
  const res = await fetch(new URL(path, publicEnv.NEXT_PUBLIC_API_URL), {
    headers: { accept: 'application/json' },
    next: { revalidate },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Job board request failed (${res.status}) for ${path}`);
  return (await res.json()) as T;
}

/** URL query params as the API reads them; empty values are dropped so URLs stay short. */
export function boardParams(query: Record<string, string | string[] | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    for (const v of Array.isArray(value) ? value : [value]) {
      if (v !== undefined && v !== '') params.append(key, v);
    }
  }
  return params;
}

export async function searchJobs(query: JobBoardQueryInput | URLSearchParams) {
  const params = query instanceof URLSearchParams ? query : boardParams(query as never);
  const result = await get<JobBoardResult>(`/public/jobs?${params.toString()}`);
  return result ?? { items: [], total: 0, page: 1, pageSize: 20 };
}

export function getJob(slug: string) {
  return get<PublicJobDetail>(`/public/jobs/${encodeURIComponent(slug)}`);
}

export async function jobSitemap(): Promise<JobSitemapEntry[]> {
  return (await get<JobSitemapEntry[]>('/public/jobs/sitemap', 900)) ?? [];
}

export function siteUrl(path = '/'): string {
  return new URL(path, publicEnv.NEXT_PUBLIC_SITE_URL).toString();
}
