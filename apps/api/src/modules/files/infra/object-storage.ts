import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Inject, Injectable, OnApplicationShutdown } from '@nestjs/common';
import { InjectEnv } from '@recruit/server-core';
import type { ApiEnv } from '../../../config/env';
import { OBJECT_STORAGE } from '../../../infra/tokens';

/** The private bucket. Objects are never public; browsers get short-lived signed links. */
@Injectable()
export class ObjectStorage implements OnApplicationShutdown {
  readonly bucket: string;
  /** Signs links with the host browsers can reach, when it differs from the API's. */
  private readonly signer: S3Client;

  constructor(
    @Inject(OBJECT_STORAGE) private readonly client: S3Client,
    @InjectEnv() env: ApiEnv,
  ) {
    this.bucket = env.S3_BUCKET;
    this.signer = env.S3_PUBLIC_ENDPOINT
      ? new S3Client({
          endpoint: env.S3_PUBLIC_ENDPOINT,
          region: env.S3_REGION,
          forcePathStyle: env.S3_FORCE_PATH_STYLE,
          credentials: { accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY },
        })
      : client;
  }

  onApplicationShutdown(): void {
    if (this.signer !== this.client) this.signer.destroy();
  }

  async put(key: string, body: Buffer, mime: string, checksumHex: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: mime,
        ChecksumSHA256: Buffer.from(checksumHex, 'hex').toString('base64'),
      }),
    );
  }

  /** A GET link that downloads the object under `fileName`. */
  signedDownload(key: string, fileName: string, expiresInSeconds: number): Promise<string> {
    return getSignedUrl(
      this.signer,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ResponseContentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      }),
      { expiresIn: expiresInSeconds },
    );
  }
}
