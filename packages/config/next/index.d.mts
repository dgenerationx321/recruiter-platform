import type { NextConfig } from 'next';

export declare const SECURITY_HEADERS: ReadonlyArray<{ key: string; value: string }>;

export declare function createNextConfig(options: { appDir: string }): NextConfig;

export declare function publicEnvFromWorkspace(workspaceRoot: string): Record<string, string>;
