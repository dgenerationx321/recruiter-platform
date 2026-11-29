import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { InjectEnv } from '@recruit/server-core';
import type { WorkerEnv } from '../../../config/env';

/** Reads uploaded objects from the private bucket. */
@Injectable()
export class ObjectStore implements OnApplicationShutdown {
  private readonly client: S3Client;

  constructor(@InjectEnv() env: WorkerEnv) {
    this.client = new S3Client({
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      credentials: { accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY },
    });
  }

  onApplicationShutdown(): void {
    this.client.destroy();
  }

  async get(bucket: string, key: string): Promise<Buffer> {
    const res = await this.client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    if (!res.Body) throw new Error(`Object ${key} has no body`);
    return Buffer.from(await res.Body.transformToByteArray());
  }
}
