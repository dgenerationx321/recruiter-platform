import { RuleTester } from 'eslint';
import { after, describe, it } from 'node:test';
import { noCrossModuleInternals } from './no-cross-module-internals.mjs';

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;
RuleTester.afterAll = after;

const tester = new RuleTester({ languageOptions: { ecmaVersion: 2023, sourceType: 'module' } });
const useCase = '/repo/apps/api/src/modules/applications/application/submit-to-client.usecase.ts';

tester.run('no-cross-module-internals', noCrossModuleInternals, {
  valid: [
    // Same module: anything goes.
    {
      filename: useCase,
      code: "import { ApplicationRepository } from '../infra/application.repository';",
    },
    // Another module through its public index.
    { filename: useCase, code: "import { JobsService } from '../../jobs';" },
    { filename: useCase, code: "import { JobsService } from '../../jobs/index';" },
    { filename: useCase, code: "export * from '../../jobs/index.ts';" },
    // Shared app infrastructure and packages are not modules.
    { filename: useCase, code: "import { PrismaService } from '../../../infra/prisma.service';" },
    { filename: useCase, code: "import { AppError } from '@recruit/server-core';" },
    // Files outside src/modules are not checked.
    {
      filename: '/repo/apps/api/src/app.module.ts',
      code: "import { X } from './modules/jobs/infra/job.repository';",
    },
  ],
  invalid: [
    {
      filename: useCase,
      code: "import { JobRepository } from '../../jobs/infra/job.repository';",
      errors: [
        {
          messageId: 'internal',
          data: { from: 'applications', to: 'jobs', path: '../../jobs/infra/job.repository' },
        },
      ],
    },
    {
      filename: useCase,
      code: "import { JobStateMachine } from '../../jobs/domain/job-state-machine';",
      errors: [{ messageId: 'internal' }],
    },
    {
      filename: useCase,
      code: "export { CreateJobUseCase } from '../../jobs/application/create-job.usecase';",
      errors: [{ messageId: 'internal' }],
    },
    {
      filename: '/repo/apps/api/src/modules/applications/applications.module.ts',
      code: "const m = import('../jobs/jobs.module');",
      errors: [{ messageId: 'internal' }],
    },
  ],
});
