import { Router, type IRouter, type Request, type Response } from "express";
import { RequestUploadUrlBody, RequestUploadUrlResponse } from "@workspace/api-zod";
import { ObjectStorageService, ObjectNotFoundError } from "../lib/objectStorage";

const router: IRouter = Router();
const storageService = new ObjectStorageService();

/**
 * POST /storage/uploads/request-url
 *
 * Request a presigned PUT URL for file upload.
 * The client uploads the file directly to S3/R2 using the returned URL,
 * then stores the returned objectPath in the database.
 */
router.post("/storage/uploads/request-url", async (req: Request, res: Response): Promise<void> => {
  const parsed = RequestUploadUrlBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Missing or invalid required fields" });
    return;
  }

  try {
    const { uploadURL, objectPath } = await storageService.getObjectEntityUploadURL();
    res.json(RequestUploadUrlResponse.parse({ uploadURL, objectPath }));
  } catch (error) {
    req.log.error({ err: error }, "Error generating upload URL");
    res.status(500).json({
      error: "Failed to generate upload URL. Ensure S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY are set.",
    });
  }
});

/**
 * GET /storage/objects/*path
 *
 * Stream an object from S3/R2.
 * objectPath stored in DB (e.g. /objects/uuid) maps to S3 key objects/uuid.
 */
router.get("/storage/objects/*path", async (req: Request, res: Response): Promise<void> => {
  try {
    const raw = req.params.path;
    const key = Array.isArray(raw) ? raw.join("/") : raw;
    const { body, contentType, contentLength } = await storageService.streamObject(`/objects/${key}`);

    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "private, max-age=3600");
    if (contentLength !== undefined) res.setHeader("Content-Length", String(contentLength));

    if (body) {
      (body as any).pipe(res);
    } else {
      res.end();
    }
  } catch (error) {
    if (error instanceof ObjectNotFoundError) {
      res.status(404).json({ error: "Object not found" });
      return;
    }
    req.log.error({ err: error }, "Error serving object");
    res.status(500).json({ error: "Failed to serve object" });
  }
});

/**
 * GET /storage/*path  (catch-all)
 *
 * Fallback: treat full path as S3 key.
 */
router.get("/storage/*path", async (req: Request, res: Response): Promise<void> => {
  try {
    const raw = req.params.path;
    const key = Array.isArray(raw) ? raw.join("/") : raw;
    const { body, contentType, contentLength } = await storageService.streamObject(`/${key}`);

    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "private, max-age=3600");
    if (contentLength !== undefined) res.setHeader("Content-Length", String(contentLength));

    if (body) {
      (body as any).pipe(res);
    } else {
      res.end();
    }
  } catch (error) {
    if (error instanceof ObjectNotFoundError) {
      res.status(404).json({ error: "File not found" });
      return;
    }
    req.log.error({ err: error }, "Error serving storage object");
    res.status(500).json({ error: "Failed to serve file" });
  }
});

export default router;
