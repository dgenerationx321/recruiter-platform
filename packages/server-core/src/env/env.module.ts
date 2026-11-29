import { DynamicModule, Inject, Module } from '@nestjs/common';

/** Injection token for the validated, frozen environment object of the running app. */
export const ENV = Symbol('ENV');

/** `constructor(@InjectEnv() private readonly env: ApiEnv) {}` */
export const InjectEnv = (): ParameterDecorator => Inject(ENV);

@Module({})
export class EnvModule {
  /** Pass the result of parseEnv(); validation happens before Nest boots so bad config fails fast. */
  static forRoot(env: object): DynamicModule {
    return {
      module: EnvModule,
      global: true,
      providers: [{ provide: ENV, useValue: Object.freeze({ ...env }) }],
      exports: [ENV],
    };
  }
}
