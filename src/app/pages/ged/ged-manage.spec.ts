import { describe, expect, it } from 'vitest';
import { ApiError } from '../../services/api.service';
import {
  MANAGE_MAX_BYTES, ZIP_MAX_DOCUMENTS, activeFolders, canDownloadZip, folderIsProtected, formatBytes, gedErrorKey, selectAll,
  storagePercent, titleFromFileName, toggleSelection, validateManageFile, zipFileName,
} from './ged-manage';

describe('titleFromFileName', () => {
  it('drops the last extension and the path', () => {
    expect(titleFromFileName('Contrato final.pdf')).toBe('Contrato final');
    expect(titleFromFileName('relatorio.v2.docx')).toBe('relatorio.v2');
    expect(titleFromFileName('C:\\docs\\nota  fiscal.PNG')).toBe('nota fiscal');
  });
  it('keeps dotfiles and names without extension', () => {
    expect(titleFromFileName('.env')).toBe('.env');
    expect(titleFromFileName('README')).toBe('README');
  });
  it('limits the title to 200 characters', () => expect(titleFromFileName(`${'a'.repeat(300)}.pdf`)).toHaveLength(200));
});

describe('validateManageFile', () => {
  it('accepts up to 100 MiB and refuses empty or larger files', () => {
    expect(validateManageFile({ size: MANAGE_MAX_BYTES })).toBeNull();
    expect(validateManageFile({ size: MANAGE_MAX_BYTES + 1 })).toBe('ged.manage.error.tooLarge');
    expect(validateManageFile({ size: 0 })).toBe('ged.manage.error.empty');
  });
});

describe('selection', () => {
  it('toggles a document', () => {
    expect(toggleSelection([], 'a')).toEqual({ selected: ['a'], limited: false });
    expect(toggleSelection(['a', 'b'], 'a')).toEqual({ selected: ['b'], limited: false });
  });
  it('refuses the 51st document', () => {
    const full = Array.from({ length: ZIP_MAX_DOCUMENTS }, (_, i) => `d${i}`);
    expect(toggleSelection(full, 'x')).toEqual({ selected: full, limited: true });
    expect(toggleSelection(full, 'd0').selected).toHaveLength(ZIP_MAX_DOCUMENTS - 1);
  });
  it('selects all up to the limit and validates the ZIP size', () => {
    const many = Array.from({ length: 70 }, (_, i) => `d${i}`);
    expect(selectAll(many)).toMatchObject({ limited: true });
    expect(selectAll(many).selected).toHaveLength(50);
    expect(canDownloadZip([])).toBe(false);
    expect(canDownloadZip(['a'])).toBe(true);
    expect(canDownloadZip(many)).toBe(false);
  });
  it('names the ZIP by the local date', () => expect(zipFileName(new Date(2026, 11, 3))).toBe('ged-documentos-20261203.zip'));
});

describe('folders', () => {
  const folder = (Status: number, IsInbox = 0) => ({ DossierUUID: 'x', Name: 'n', Status, Revision: 1, IsInbox, DocumentCount: 0 });
  it('lists active folders and protects the inbox', () => {
    expect(activeFolders([folder(1), folder(0)])).toHaveLength(1);
    expect(folderIsProtected(folder(1, 1))).toBe(true);
    expect(folderIsProtected(folder(1))).toBe(false);
  });
});

describe('gedErrorKey', () => {
  it('maps the error code first', () => {
    expect(gedErrorKey(new ApiError('x', 409, 'GED_STORAGE_QUOTA_EXCEEDED')).key).toBe('ged.manage.error.quota');
    expect(gedErrorKey(new ApiError('x', 409, 'GED_STORAGE_QUOTA_EXCEEDED'), { limitBytes: 1024 * 1024, usedBytes: 512 * 1024 }))
      .toEqual({ key: 'ged.manage.error.quotaDetail', params: { limit: '1.0 MiB', used: '512 KiB' } });
    expect(gedErrorKey(new ApiError('x', 409, 'GED_DOSSIER_IN_USE')).key).toBe('ged.manage.error.folderInUse');
    expect(gedErrorKey(new ApiError('x', 409, 'GED_DOCUMENT_RETAINED')).key).toBe('ged.manage.error.retained');
  });
  it('falls back to the status', () => {
    expect(gedErrorKey(new ApiError('x', 409)).key).toBe('ged.manage.error.conflict');
    expect(gedErrorKey(new ApiError('x', 413)).key).toBe('ged.manage.error.invalid');
    expect(gedErrorKey(new ApiError('x', 400)).key).toBe('ged.manage.error.invalid');
    expect(gedErrorKey(new ApiError('x', 404, 'NOT_FOUND')).key).toBe('ged.manage.error.notFound');
    expect(gedErrorKey(new ApiError('x', 500)).key).toBe('ged.manage.error.generic');
  });
  it('maps network failures and aborts', () => {
    expect(gedErrorKey(new TypeError('Failed to fetch')).key).toBe('ged.manage.error.network');
    expect(gedErrorKey(new DOMException('x', 'AbortError')).key).toBe('ged.manage.error.cancelled');
  });
});

describe('storage', () => {
  it('formats sizes and the used percentage', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1536)).toBe('1.5 KiB');
    expect(formatBytes(5 * 1024 ** 3)).toBe('5.0 GiB');
    expect(storagePercent({ StorageLimitBytes: 200, StorageUsedBytes: 50 })).toBe(25);
    expect(storagePercent({ StorageLimitBytes: null, StorageUsedBytes: 50 })).toBe(0);
  });
});
