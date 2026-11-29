import { Injectable } from '@nestjs/common';
import { RESUME_MIME_TYPES } from '@recruit/contracts';
import mammoth from 'mammoth';
import WordExtractor from 'word-extractor';

/** The file could not be read as the document type it claims to be. */
export class UnreadableFileError extends Error {}

/** Plain text from PDF (unpdf), DOCX (mammoth) and legacy DOC (word-extractor) files. */
@Injectable()
export class TextExtractor {
  async extract(bytes: Buffer, mime: string): Promise<string> {
    try {
      switch (mime) {
        case RESUME_MIME_TYPES.pdf:
          return await this.pdf(bytes);
        case RESUME_MIME_TYPES.docx:
          return (await mammoth.extractRawText({ buffer: bytes })).value;
        case RESUME_MIME_TYPES.doc:
          return (await new WordExtractor().extract(bytes)).getBody();
        default:
          throw new UnreadableFileError(`Unsupported type ${mime}`);
      }
    } catch (error) {
      if (error instanceof UnreadableFileError) throw error;
      throw new UnreadableFileError(error instanceof Error ? error.message : String(error));
    }
  }

  private async pdf(bytes: Buffer): Promise<string> {
    // unpdf ships as an ES module only; a dynamic import loads it from this CommonJS build.
    const { extractText } = await import('unpdf');
    const { text } = await extractText(new Uint8Array(bytes), { mergePages: true });
    return text;
  }
}
