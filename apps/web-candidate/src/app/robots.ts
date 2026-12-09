import type { MetadataRoute } from 'next';
import { siteUrl } from '../lib/job-board';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/account', '/login', '/api/'] },
    sitemap: siteUrl('/sitemap.xml'),
  };
}
