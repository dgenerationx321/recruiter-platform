import {
  Controller,
  DynamicModule,
  Get,
  Inject,
  Injectable,
  Module,
  ModuleMetadata,
  Res,
  ServiceUnavailableException,
  Type,
} from '@nestjs/common';
import {
  HealthCheckResult,
  HealthCheckService,
  HealthIndicatorService,
  TerminusModule,
} from '@nestjs/terminus';
import type { ServerResponse } from 'node:http';
import { Public } from '../auth/public.decorator';

/** A dependency the service needs to be ready, e.g. MySQL. `ping` rejects when it is unusable. */
export interface HealthProbe {
  readonly key: string;
  ping(): Promise<void>;
}

export const HEALTH_PROBES = Symbol('HEALTH_PROBES');

const DEFAULT_PROBE_TIMEOUT_MS = 3_000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

@Injectable()
export class ProbeHealthIndicator {
  constructor(private readonly indicator: HealthIndicatorService) {}

  async check(probe: HealthProbe, timeoutMs = DEFAULT_PROBE_TIMEOUT_MS) {
    const session = this.indicator.check(probe.key);
    const started = performance.now();
    try {
      await withTimeout(probe.ping(), timeoutMs);
      return session.up({ latencyMs: Math.round(performance.now() - started) });
    } catch (error) {
      return session.down({ message: error instanceof Error ? error.message : String(error) });
    }
  }
}

/**
 * GET /health/live  — the process is up (for restarts).
 * GET /health/ready — every registered probe answers (for load-balancer routing).
 * Responses keep the Terminus shape on purpose (not the error envelope) so probes and uptime
 * checks can read which dependency failed.
 */
@Public()
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly indicator: ProbeHealthIndicator,
    @Inject(HEALTH_PROBES) private readonly probes: HealthProbe[],
  ) {}

  @Get('live')
  live(): Promise<HealthCheckResult> {
    return this.health.check([]);
  }

  @Get('ready')
  async ready(@Res({ passthrough: true }) res: ServerResponse): Promise<HealthCheckResult> {
    try {
      return await this.health.check(this.probes.map((probe) => () => this.indicator.check(probe)));
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        res.statusCode = 503;
        return error.getResponse() as HealthCheckResult;
      }
      throw error;
    }
  }
}

export interface HealthModuleOptions {
  /** Modules that export what the probes depend on (e.g. the infra module with the Prisma client). */
  imports?: ModuleMetadata['imports'];
  probes: Type<HealthProbe>[];
}

@Module({})
export class HealthModule {
  static register(options: HealthModuleOptions): DynamicModule {
    return {
      module: HealthModule,
      imports: [TerminusModule.forRoot({ logger: false }), ...(options.imports ?? [])],
      controllers: [HealthController],
      providers: [
        ProbeHealthIndicator,
        ...options.probes,
        {
          provide: HEALTH_PROBES,
          useFactory: (...probes: HealthProbe[]) => probes,
          inject: options.probes,
        },
      ],
    };
  }
}
