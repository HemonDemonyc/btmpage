import {
  S3Client,
  GetObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomUUID } from "crypto";

export class ObjectNotFoundError extends Error {
  constructor() {
    super("Object not found");
    this.name = "ObjectNotFoundError";
    Object.setPrototypeOf(this, ObjectNotFoundError.prototype);
  }
}

function getS3Config() {
  const endpoint = process.env.S3_ENDPOINT;
  const region = process.env.S3_REGION || "auto";
  const accessKeyId = process.env.S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
  const bucket = process.env.S3_BUCKET;

  if (!accessKeyId || !secretAccessKey) {
    throw new Error("S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY must be set for file storage.");
  }
  if (!bucket) {
    throw new Error("S3_BUCKET must be set for file storage.");
  }

  return { endpoint, region, accessKeyId, secretAccessKey, bucket };
}

function buildClient() {
  const cfg = getS3Config();
  return new S3Client({
    endpoint: cfg.endpoint,
    region: cfg.region,
    credentials: {
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    },
    // forcePathStyle is required for Cloudflare R2 and most custom endpoints
    forcePathStyle: true,
  });
}

export class ObjectStorageService {
  /**
   * Generate a presigned PUT URL so the client can upload directly to S3/R2.
   * Returns both the upload URL and the objectPath key to store in the DB.
   */
  async getObjectEntityUploadURL(): Promise<{ uploadURL: string; objectPath: string }> {
    const cfg = getS3Config();
    const client = buildClient();
    const objectKey = `objects/${randomUUID()}`;

    // We generate a presigned URL using the GetObject command's URL structure
    // but for PUT we use a plain presigned approach with the S3 client
    const { PutObjectCommand } = await import("@aws-sdk/client-s3");
    const command = new PutObjectCommand({ Bucket: cfg.bucket, Key: objectKey });
    const uploadURL = await getSignedUrl(client, command, { expiresIn: 900 });

    return { uploadURL, objectPath: `/${objectKey}` };
  }

  /**
   * Generate a presigned GET URL for temporary access to a private object.
   */
  async getPresignedDownloadUrl(objectPath: string, ttlSec = 3600): Promise<string> {
    const cfg = getS3Config();
    const client = buildClient();
    const key = objectPath.startsWith("/") ? objectPath.slice(1) : objectPath;
    const command = new GetObjectCommand({ Bucket: cfg.bucket, Key: key });
    return getSignedUrl(client, command, { expiresIn: ttlSec });
  }

  /**
   * Stream an object from S3/R2 to a Node.js response.
   */
  async streamObject(objectPath: string): Promise<{
    body: NodeJS.ReadableStream | null;
    contentType: string;
    contentLength?: number;
  }> {
    const cfg = getS3Config();
    const client = buildClient();
    const key = objectPath.startsWith("/") ? objectPath.slice(1) : objectPath;

    let result;
    try {
      const command = new GetObjectCommand({ Bucket: cfg.bucket, Key: key });
      result = await client.send(command);
    } catch (err: any) {
      if (err?.name === "NoSuchKey" || err?.$metadata?.httpStatusCode === 404) {
        throw new ObjectNotFoundError();
      }
      throw err;
    }

    return {
      body: result.Body ? (result.Body as any) : null,
      contentType: result.ContentType ?? "application/octet-stream",
      contentLength: result.ContentLength,
    };
  }

  /**
   * Check if an object exists in S3/R2.
   */
  async objectExists(objectPath: string): Promise<boolean> {
    const cfg = getS3Config();
    const client = buildClient();
    const key = objectPath.startsWith("/") ? objectPath.slice(1) : objectPath;
    try {
      await client.send(new HeadObjectCommand({ Bucket: cfg.bucket, Key: key }));
      return true;
    } catch {
      return false;
    }
  }
}
