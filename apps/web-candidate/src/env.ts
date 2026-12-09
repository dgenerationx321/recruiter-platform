import { z } from 'zod';

/**
 * Public (browser-visible) settings, validated once at startup/build. Next inlines NEXT_PUBLIC_*
 * values at build time, so each must be read by its literal name here.
 */
const publicEnvSchema = z.object({
  NEXT_PUBLIC_API_URL: z.url(),
  /** This site's public origin, for canonical links, the sitemap and structured data. */
  NEXT_PUBLIC_SITE_URL: z.url().default('http://localhost:3000'),
});

const parsed = publicEnvSchema.safeParse({
  NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
});

if (!parsed.success) {
  const problems = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
  throw new Error(`Invalid public environment configuration:\n  - ${problems.join('\n  - ')}`);
}

export const publicEnv = parsed.data;
