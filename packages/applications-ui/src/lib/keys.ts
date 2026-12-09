/** Query keys shared by this package's screens. */
export const MY_APPLICATIONS_KEY = ['candidate-portal', 'applications'] as const;
export const PIPELINE_KEY = ['pipeline'] as const;
export const pipelineKey = (jobId: string) => [...PIPELINE_KEY, jobId] as const;
export const applicationKey = (id: string) => ['application', id] as const;
