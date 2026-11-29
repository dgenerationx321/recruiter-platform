import { createNextConfig } from '@recruit/config/next';

// `next` runs with the app folder as the working directory.
export default createNextConfig({ appDir: process.cwd() });
