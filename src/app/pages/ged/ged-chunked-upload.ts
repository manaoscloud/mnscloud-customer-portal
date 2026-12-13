import { ApiError, ApiService } from '../../services/api.service';

export const GED_MAX_FILE_BYTES = 100 * 1024 * 1024;
export const GED_PART_SIZE = 8 * 1024 * 1024;

export type GedUploadPlan = { partCount: number; partSize: number; parts: { number: number; start: number; end: number }[] };

export function buildGedUploadPlan(size: number, partSize = GED_PART_SIZE): GedUploadPlan {
  const safeSize = Math.max(0, size);
  const partCount = Math.ceil(safeSize / partSize);
  return { partCount, partSize, parts: Array.from({ length: partCount }, (_, i) => ({ number: i + 1, start: i * partSize, end: Math.min(safeSize, (i + 1) * partSize) })) };
}

export function gedUploadErrorKey(error: unknown): string {
  if (!(error instanceof ApiError)) return 'ged.manage.upload.networkError';
  if (error.code === 'GED_STORAGE_QUOTA_EXCEEDED' || error.status === 409) return 'ged.manage.upload.quota';
  if (error.status === 413 || error.status === 400) return 'ged.manage.upload.invalid';
  return 'ged.manage.upload.networkError';
}

export type GedChunkUploadInput = { documentUUID: string; versionUUID: string; file: File; revision: number; onProgress?: (value: number) => void };

/** Browser-side protocol for the portal's 8 MiB multipart endpoints. */
export class GedChunkedUploadService {
  constructor(private readonly api: ApiService) {}

  async upload(input: GedChunkUploadInput, signal?: AbortSignal): Promise<void> {
    if (!input.file.size || input.file.size > GED_MAX_FILE_BYTES) throw new ApiError('invalid size', 400);
    const checksum = await sha256(input.file);
    const prepared = await this.api.post<{ data?: { uploadId: string } } | { uploadId: string }>(`customer-portal/ged/documents/${input.documentUUID}/versions/uploads`, {
      versionUUID: input.versionUUID, filename: input.file.name, mime: input.file.type || 'application/octet-stream', size: input.file.size, checksum, revision: input.revision,
    });
    const uploadId = unwrapUpload(prepared).uploadId;
    const plan = buildGedUploadPlan(input.file.size);
    try {
      for (const part of plan.parts) {
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        let lastError: unknown;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            await this.api.putBinary(`customer-portal/ged/documents/${input.documentUUID}/versions/${input.versionUUID}/parts/${part.number}`, input.file.slice(part.start, part.end));
            lastError = undefined; break;
          } catch (error) { lastError = error; if (attempt === 2) throw error; }
        }
        if (lastError) throw lastError;
        input.onProgress?.(part.number / plan.partCount);
      }
      await this.api.post(`customer-portal/ged/documents/${input.documentUUID}/versions/${input.versionUUID}/complete`, { checksum });
    } catch (error) {
      try { await this.api.post(`customer-portal/ged/documents/${input.documentUUID}/versions/${input.versionUUID}/cancel`); } catch { /* best effort */ }
      throw error;
    }
    void uploadId;
  }
}

function unwrapUpload(value: { data?: { uploadId: string }; uploadId?: string }): { uploadId: string } {
  return value.data ?? { uploadId: value.uploadId ?? '' };
}

export async function sha256(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
