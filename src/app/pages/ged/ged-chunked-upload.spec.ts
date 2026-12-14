import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../services/api.service';
import { MAX_PART_RETRIES, PART_SIZE, UploadClient, isRetryable, planParts, uploadVersion } from './ged-chunked-upload';

const MIB = 1024 * 1024;
const fileOf = (size: number, name = 'contrato.final.pdf') => new File([new Uint8Array(size)], name, { type: 'application/pdf' });

function client(overrides: Partial<UploadClient> = {}) {
  const calls: string[] = [];
  const api: UploadClient = {
    post: vi.fn(async (url: string) => { calls.push(url.replace(/.*versions/, '')); return { data: { partSize: PART_SIZE } } as never; }),
    putBinary: vi.fn(async (url: string) => { calls.push(url.replace(/.*versions\/[^/]+/, '')); return {} as never; }),
    ...overrides,
  };
  return { api, calls };
}
const opts = { sha256: async () => 'a'.repeat(64), sleep: async () => undefined, newUUID: () => 'ver-1' };

describe('planParts', () => {
  it('splits in 8 MiB parts numbered from 1', () => {
    expect(planParts(20 * MIB)).toEqual([
      { number: 1, start: 0, end: 8 * MIB }, { number: 2, start: 8 * MIB, end: 16 * MIB }, { number: 3, start: 16 * MIB, end: 20 * MIB },
    ]);
  });
  it('uses one part for a small file and none for an empty one', () => {
    expect(planParts(10)).toEqual([{ number: 1, start: 0, end: 10 }]);
    expect(planParts(0)).toEqual([]);
    expect(planParts(8 * MIB)).toHaveLength(1);
  });
});

describe('uploadVersion', () => {
  it('prepares, sends the parts in order, completes and reports progress', async () => {
    const { api, calls } = client();
    const progress: number[] = [];
    const id = await uploadVersion(api, { documentUUID: 'doc', revision: 3, file: fileOf(9 * MIB) }, { ...opts, onProgress: (s) => progress.push(s) });
    expect(id).toBe('ver-1');
    expect(calls).toEqual(['/uploads', '/parts/1', '/parts/2', '/ver-1/complete']);
    expect(progress).toEqual([0, 8 * MIB, 9 * MIB]);
    const body = vi.mocked(api.post).mock.calls[0][1] as Record<string, unknown>;
    expect(body).toMatchObject({ versionUUID: 'ver-1', filename: 'contrato.final.pdf', mime: 'application/pdf', size: 9 * MIB, revision: 3, extension: 'pdf', checksum: 'a'.repeat(64) });
  });

  it('retries a failing part and then succeeds', async () => {
    let failures = 2;
    const { api } = client({ putBinary: vi.fn(async () => { if (failures-- > 0) throw new TypeError('network'); return {} as never; }) });
    const sleep = vi.fn(async () => undefined);
    await uploadVersion(api, { documentUUID: 'doc', revision: 1, file: fileOf(10) }, { ...opts, sleep });
    expect(api.putBinary).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it('cancels the upload when retries are exhausted', async () => {
    const { api } = client({ putBinary: vi.fn(async () => { throw new TypeError('network'); }) });
    await expect(uploadVersion(api, { documentUUID: 'doc', revision: 1, file: fileOf(10) }, opts)).rejects.toBeInstanceOf(TypeError);
    expect(api.putBinary).toHaveBeenCalledTimes(MAX_PART_RETRIES + 1);
    expect(vi.mocked(api.post).mock.calls.at(-1)?.[0]).toMatch(/versions\/ver-1\/cancel$/);
  });

  it('does not retry a refused part (409) and cancels', async () => {
    const { api } = client({ putBinary: vi.fn(async () => { throw new ApiError('x', 409, 'GED_STORAGE_QUOTA_EXCEEDED'); }) });
    await expect(uploadVersion(api, { documentUUID: 'doc', revision: 1, file: fileOf(10) }, opts)).rejects.toMatchObject({ status: 409 });
    expect(api.putBinary).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.post).mock.calls.at(-1)?.[0]).toMatch(/cancel$/);
  });

  it('aborts, cancels and sends no further part', async () => {
    const controller = new AbortController();
    const { api } = client({ putBinary: vi.fn(async () => { controller.abort(); return {} as never; }) });
    await expect(uploadVersion(api, { documentUUID: 'doc', revision: 1, file: fileOf(17 * MIB) }, { ...opts, signal: controller.signal }))
      .rejects.toMatchObject({ name: 'AbortError' });
    expect(api.putBinary).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.post).mock.calls.at(-1)?.[0]).toMatch(/cancel$/);
  });

  it('does not cancel when the prepare call itself fails', async () => {
    const { api } = client({ post: vi.fn(async () => { throw new ApiError('x', 413); }) });
    await expect(uploadVersion(api, { documentUUID: 'doc', revision: 1, file: fileOf(10) }, opts)).rejects.toMatchObject({ status: 413 });
    expect(api.post).toHaveBeenCalledTimes(1);
  });
});

describe('isRetryable', () => {
  it('retries network, 5xx, 408 and 429 only', () => {
    expect(isRetryable(new TypeError('x'))).toBe(true);
    expect(isRetryable(new ApiError('x', 502))).toBe(true);
    expect(isRetryable(new ApiError('x', 429))).toBe(true);
    expect(isRetryable(new ApiError('x', 409))).toBe(false);
    expect(isRetryable(new ApiError('x', 413))).toBe(false);
    expect(isRetryable(new DOMException('x', 'AbortError'))).toBe(false);
  });
});
