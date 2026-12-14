export const PART_SIZE = 8 * 1024 * 1024;
export const MAX_PART_RETRIES = 3;

export type PartPlan = { number: number; start: number; end: number };

/** Client calls the uploader needs (the ApiService satisfies it). */
export type UploadClient = {
  post<T>(endpoint: string, body?: unknown, signal?: AbortSignal): Promise<T>;
  putBinary<T>(endpoint: string, body: Blob, signal?: AbortSignal): Promise<T>;
};
export type UploadOptions = {
  signal?: AbortSignal;
  onProgress?: (sentBytes: number, totalBytes: number) => void;
  sleep?: (ms: number) => Promise<void>;
  sha256?: (file: Blob) => Promise<string>;
  newUUID?: () => string;
};
export type UploadTarget = { documentUUID: string; revision: number; file: File };

/** Parts of a file in upload order; numbers start at 1. */
export function planParts(size: number, partSize = PART_SIZE): PartPlan[] {
  const parts: PartPlan[] = [];
  for (let start = 0, number = 1; start < size; start += partSize, number++) {
    parts.push({ number, start, end: Math.min(size, start + partSize) });
  }
  return parts;
}

export async function sha256Hex(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

const isAbort = (error: unknown) => error instanceof DOMException && error.name === 'AbortError';

/** A part is worth retrying on a network failure, a server error, a timeout or a rate limit. */
export function isRetryable(error: unknown): boolean {
  const status = (error as { status?: number } | null)?.status;
  if (typeof status !== 'number') return !isAbort(error);
  return status >= 500 || status === 408 || status === 429;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16) : '';
}

/**
 * Uploads one file as a new version of a document with the chunked protocol: prepare, parts in order,
 * complete. A part is retried up to MAX_PART_RETRIES times; a failure or an abort cancels the upload.
 * Returns the version UUID.
 */
export async function uploadVersion(client: UploadClient, target: UploadTarget, options: UploadOptions = {}): Promise<string> {
  const { signal, onProgress } = options;
  const sleep = options.sleep ?? wait;
  const { documentUUID, revision, file } = target;
  const base = `customer-portal/ged/documents/${encodeURIComponent(documentUUID)}/versions`;
  const versionUUID = (options.newUUID ?? (() => crypto.randomUUID()))();
  const abortIfNeeded = () => { if (signal?.aborted) throw new DOMException('Upload cancelled', 'AbortError'); };

  abortIfNeeded();
  const checksum = await (options.sha256 ?? sha256Hex)(file);
  abortIfNeeded();
  const init = unwrapData<{ partSize?: number }>(await client.post(`${base}/uploads`, {
    versionUUID, filename: file.name, mime: file.type || 'application/octet-stream', size: file.size, checksum, revision,
    extension: extensionOf(file.name),
  }, signal));
  const url = `${base}/${encodeURIComponent(versionUUID)}`;
  try {
    let sent = 0;
    onProgress?.(0, file.size);
    for (const part of planParts(file.size, init.partSize || PART_SIZE)) {
      for (let attempt = 0; ; attempt++) {
        abortIfNeeded();
        try {
          await client.putBinary(`${url}/parts/${part.number}`, file.slice(part.start, part.end), signal);
          break;
        } catch (error) {
          if (isAbort(error) || attempt >= MAX_PART_RETRIES || !isRetryable(error)) throw error;
          await sleep(300 * 2 ** attempt);
        }
      }
      sent = part.end;
      onProgress?.(sent, file.size);
    }
    abortIfNeeded();
    await client.post(`${url}/complete`, { checksum }, signal);
    return versionUUID;
  } catch (error) {
    try { await client.post(`${url}/cancel`); } catch { /* the server also expires unfinished uploads */ }
    throw error;
  }
}

function unwrapData<T>(response: unknown): T {
  const body = response as { data?: T } | null;
  return (body && typeof body === 'object' && 'data' in body && body.data !== undefined ? body.data : response) as T;
}
