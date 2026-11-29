import { FileInterceptor } from '@nestjs/platform-express';
import { CANDIDATE_LIMITS } from '@recruit/contracts';

/**
 * Multipart upload of one resume in the `file` field, held in memory (5 MB at most). Multer
 * stops reading past the limit; the size and the real file type are checked again by FileStore.
 */
export const ResumeUpload = FileInterceptor('file', {
  limits: { fileSize: CANDIDATE_LIMITS.resumeBytes, files: 1, fields: 5 },
});
