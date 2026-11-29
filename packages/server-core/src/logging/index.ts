export * from './logging.module';
// Re-exported so apps depend on nestjs-pino only through server-core.
export { Logger as AppLogger, PinoLogger } from 'nestjs-pino';
