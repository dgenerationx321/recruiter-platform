/** Injection tokens for shared infrastructure clients (see infra.module.ts). */
export const REDIS = Symbol('REDIS');
export const ELASTICSEARCH = Symbol('ELASTICSEARCH');
export const OBJECT_STORAGE = Symbol('OBJECT_STORAGE');
/** SecretBox for encrypting TOTP secrets and one-time codes at rest. */
export const SECRET_BOX = Symbol('SECRET_BOX');
