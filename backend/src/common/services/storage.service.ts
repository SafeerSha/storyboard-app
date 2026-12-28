import { Injectable, Logger } from '@nestjs/common';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);

  isConfigured(): boolean {
    return Boolean(
      process.env.R2_ACCOUNT_ID &&
        process.env.R2_ACCESS_KEY_ID &&
        process.env.R2_SECRET_ACCESS_KEY &&
        process.env.R2_BUCKET_NAME,
    );
  }

  private createClient(): S3Client {
    return new S3Client({
      region: 'auto',
      endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID!,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
      },
    });
  }

  async uploadObject(
    key: string,
    body: Buffer | Uint8Array,
    contentType: string,
  ): Promise<{ key: string; url: string } | null> {
    if (!this.isConfigured()) {
      this.logger.warn('R2 storage not configured; upload skipped');
      return null;
    }

    const client = this.createClient();
    await client.send(
      new PutObjectCommand({
        Bucket: process.env.R2_BUCKET_NAME!,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );

    const publicBase = (process.env.R2_PUBLIC_URL ?? '').replace(/\/+$/, '');
    const url = publicBase ? `${publicBase}/${key}` : key;
    return { key, url };
  }

  async getObject(
    key: string,
  ): Promise<{ body: Uint8Array; contentType: string } | null> {
    if (!this.isConfigured()) return null;
    try {
      const client = this.createClient();
      const res = await client.send(
        new GetObjectCommand({
          Bucket: process.env.R2_BUCKET_NAME!,
          Key: key,
        }),
      );
      if (!res.Body) return null;
      const body = await res.Body.transformToByteArray();
      return {
        body,
        contentType: res.ContentType || 'application/octet-stream',
      };
    } catch {
      return null;
    }
  }

  async deleteObject(key: string): Promise<boolean> {
    if (!this.isConfigured()) return false;
    const client = this.createClient();
    await client.send(
      new DeleteObjectCommand({
        Bucket: process.env.R2_BUCKET_NAME!,
        Key: key,
      }),
    );
    return true;
  }
}
