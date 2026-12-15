import type {
  CustomerPortalIspUsage,
  CustomerPortalIspUsagePoint,
} from './internet.model';

export function makeUsageMonthPoints(): CustomerPortalIspUsagePoint[] {
  return [
    { period: '2026-01', downloadBytes: 10_737_418_240, uploadBytes: 2_147_483_648 },
    { period: '2026-02', downloadBytes: 16_106_127_360, uploadBytes: 3_221_225_472 },
    { period: '2026-03', downloadBytes: 0, uploadBytes: 0 },
    { period: '2026-04', downloadBytes: 21_474_836_480, uploadBytes: 4_294_967_296 },
    { period: '2026-05', downloadBytes: 12_884_901_888, uploadBytes: 2_684_354_560 },
    { period: '2026-06', downloadBytes: 18_253_611_008, uploadBytes: 3_758_096_384 },
    { period: '2026-07', downloadBytes: 25_769_803_776, uploadBytes: 5_368_709_120 },
    { period: '2026-08', downloadBytes: 19_327_352_832, uploadBytes: 4_026_531_840 },
    { period: '2026-09', downloadBytes: 22_548_578_304, uploadBytes: 4_831_838_208 },
    { period: '2026-10', downloadBytes: 27_917_287_424, uploadBytes: 6_442_450_944 },
    { period: '2026-11', downloadBytes: 30_064_771_072, uploadBytes: 7_516_192_768 },
    { period: '2026-12', downloadBytes: 42_949_672_960, uploadBytes: 10_737_418_240 },
  ];
}

export function makeUsageDayPoints(): CustomerPortalIspUsagePoint[] {
  return [
    { period: '2026-12-01', downloadBytes: 3_221_225_472, uploadBytes: 536_870_912 },
    { period: '2026-12-02', downloadBytes: 5_368_709_120, uploadBytes: 1_073_741_824 },
    { period: '2026-12-03', downloadBytes: 2_147_483_648, uploadBytes: 268_435_456 },
  ];
}

export function makeUsage(
  overrides: Partial<CustomerPortalIspUsage> = {},
): CustomerPortalIspUsage {
  const points = overrides.points ?? makeUsageMonthPoints();
  const totalDownloadBytes =
    overrides.totalDownloadBytes ?? points.reduce((sum, p) => sum + p.downloadBytes, 0);
  const totalUploadBytes =
    overrides.totalUploadBytes ?? points.reduce((sum, p) => sum + p.uploadBytes, 0);
  return {
    subscriptionUUID: 'sub-1',
    subscriptionID: 'ISB000101',
    granularity: 'month',
    month: null,
    metricsAvailable: 1,
    estimated: 0,
    points,
    totalDownloadBytes,
    totalUploadBytes,
    ...overrides,
  };
}
