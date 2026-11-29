import { z } from 'zod';

const ComponentStatusSchema = z.object({ status: z.enum(['up', 'down']) }).catchall(z.unknown());

/** Shape returned by /health/live and /health/ready on the API and the worker (Terminus format). */
export const HealthResponseSchema = z.object({
  status: z.enum(['ok', 'error', 'shutting_down']),
  info: z.record(z.string(), ComponentStatusSchema).optional(),
  error: z.record(z.string(), ComponentStatusSchema).optional(),
  details: z.record(z.string(), ComponentStatusSchema),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;

/** Minimal health payload for the Next.js apps. */
export const WebHealthResponseSchema = z.object({
  status: z.literal('ok'),
  service: z.string(),
  time: z.iso.datetime(),
});

export type WebHealthResponse = z.infer<typeof WebHealthResponseSchema>;
