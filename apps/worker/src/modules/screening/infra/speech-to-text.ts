import { Injectable } from '@nestjs/common';
import { InjectEnv } from '@recruit/server-core';
import type { WorkerEnv } from '../../../config/env';

export class SpeechToTextError extends Error {
  constructor(
    message: string,
    /** Worth another try later (the service was down or slow). */
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'SpeechToTextError';
  }
}

/**
 * Speech-to-text for voice interview answers. Deepgram's pre-recorded API when configured;
 * otherwise `available` is false and recordings are kept for people to listen to.
 */
@Injectable()
export class SpeechToText {
  constructor(@InjectEnv() private readonly env: WorkerEnv) {}

  get available(): boolean {
    return this.env.STT_PROVIDER === 'deepgram' && Boolean(this.env.DEEPGRAM_API_KEY);
  }

  async transcribe(audio: Buffer, mime: string): Promise<string> {
    const base = this.env.DEEPGRAM_API_URL ?? 'https://api.deepgram.com';
    const url = new URL('/v1/listen', base);
    // Indian English, with punctuation; Hinglish answers still come through as words.
    url.search = new URLSearchParams({
      model: 'nova-2',
      language: 'en-IN',
      smart_format: 'true',
      punctuate: 'true',
    }).toString();
    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: {
          authorization: `Token ${this.env.DEEPGRAM_API_KEY ?? ''}`,
          'content-type': mime,
        },
        body: new Uint8Array(audio),
        signal: AbortSignal.timeout(60_000),
      });
    } catch (error) {
      throw new SpeechToTextError(
        `Transcription service unreachable: ${error instanceof Error ? error.message : 'error'}`,
        true,
      );
    }
    const json = (await res.json().catch(() => ({}))) as {
      results?: { channels?: { alternatives?: { transcript?: string }[] }[] };
      err_msg?: string;
    };
    if (!res.ok) {
      throw new SpeechToTextError(
        json.err_msg ?? `Transcription failed (${res.status})`,
        res.status >= 500 || res.status === 429,
      );
    }
    return (json.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? '').trim();
  }
}
