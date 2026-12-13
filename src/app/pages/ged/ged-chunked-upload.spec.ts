import { describe, expect, it } from 'vitest';
import { buildGedUploadPlan, GED_PART_SIZE, gedUploadErrorKey } from './ged-chunked-upload';
import { ApiError } from '../../services/api.service';

describe('GED chunked upload helpers', () => {
  it('creates ordered 8 MiB parts and a short final part', () => {
    const plan = buildGedUploadPlan(GED_PART_SIZE * 2 + 4);
    expect(plan.partCount).toBe(3);
    expect(plan.parts).toEqual([
      { number: 1, start: 0, end: GED_PART_SIZE },
      { number: 2, start: GED_PART_SIZE, end: GED_PART_SIZE * 2 },
      { number: 3, start: GED_PART_SIZE * 2, end: GED_PART_SIZE * 2 + 4 },
    ]);
  });

  it('maps quota and validation failures to customer-facing keys', () => {
    expect(gedUploadErrorKey(new ApiError('quota', 409, 'GED_STORAGE_QUOTA_EXCEEDED'))).toBe('ged.manage.upload.quota');
    expect(gedUploadErrorKey(new ApiError('too large', 413))).toBe('ged.manage.upload.invalid');
    expect(gedUploadErrorKey(new Error('offline'))).toBe('ged.manage.upload.networkError');
  });
});
