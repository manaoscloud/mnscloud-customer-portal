import { describe, expect, it } from 'vitest';
import { ApiError } from '../../services/api.service';
import {
  UPLOAD_MAX_BYTES, buildUploadForm, draftFromRequest, newSubmissionIds, requestCanSend, reviewStateKey, unwrap,
  uploadDraftComplete, uploadErrorKey, validateUploadFile,
} from './ged-upload';

describe('validateUploadFile', () => {
  it('requires a file', () => expect(validateUploadFile(null)).toBe('ged.upload.error.fileRequired'));
  it('accepts the supported formats by extension, case-insensitively', () => {
    for (const name of ['a.pdf', 'a.JPG', 'a.jpeg', 'a.png', 'a.webp', 'a.heic', 'a.tif', 'a.TIFF']) {
      expect(validateUploadFile({ name, size: 10 })).toBeNull();
    }
  });
  it('rejects other formats, empty files and files over 10 MB', () => {
    expect(validateUploadFile({ name: 'a.exe', size: 10 })).toBe('ged.upload.error.type');
    expect(validateUploadFile({ name: 'noextension', size: 10 })).toBe('ged.upload.error.type');
    expect(validateUploadFile({ name: 'a.pdf', size: 0 })).toBe('ged.upload.error.empty');
    expect(validateUploadFile({ name: 'a.pdf', size: UPLOAD_MAX_BYTES })).toBeNull();
    expect(validateUploadFile({ name: 'a.pdf', size: UPLOAD_MAX_BYTES + 1 })).toBe('ged.upload.error.size');
  });
});

describe('upload form', () => {
  it('sends the fields, the optional request and the retry identifiers', () => {
    const file = new File(['x'], 'rg.pdf', { type: 'application/pdf' });
    const form = buildUploadForm({ accountUUID: 'a', typeUUID: 't', title: ' RG ', requestUUID: 'r' }, file, { documentUUID: 'd', versionUUID: 'v' });
    expect(Object.fromEntries([...form].filter(([k]) => k !== 'file'))).toEqual({
      accountUUID: 'a', typeUUID: 't', title: 'RG', requestUUID: 'r', documentUUID: 'd', versionUUID: 'v',
    });
    expect((form.get('file') as File).name).toBe('rg.pdf');
  });
  it('omits the request when there is none', () => {
    const form = buildUploadForm({ accountUUID: 'a', typeUUID: 't', title: 'x' }, new File(['x'], 'x.png'), { documentUUID: 'd', versionUUID: 'v' });
    expect(form.has('requestUUID')).toBe(false);
  });
  it('generates two distinct identifiers per submission', () => {
    let n = 0;
    expect(newSubmissionIds(() => `id${++n}`)).toEqual({ documentUUID: 'id1', versionUUID: 'id2' });
    const real = newSubmissionIds();
    expect(real.documentUUID).not.toBe(real.versionUUID);
  });
  it('is complete only with account, type, title and file', () => {
    const draft = { accountUUID: 'a', typeUUID: 't', title: 'x' };
    expect(uploadDraftComplete(draft, {})).toBe(true);
    expect(uploadDraftComplete(draft, null)).toBe(false);
    expect(uploadDraftComplete({ ...draft, title: '  ' }, {})).toBe(false);
    expect(uploadDraftComplete({ ...draft, typeUUID: '' }, {})).toBe(false);
  });
});

describe('uploadErrorKey', () => {
  it('maps the API statuses', () => {
    expect(uploadErrorKey(new ApiError('x', 413))).toBe('ged.upload.error.size');
    expect(uploadErrorKey(new ApiError('x', 400))).toBe('ged.upload.error.type');
    expect(uploadErrorKey(new ApiError('x', 422))).toBe('ged.upload.error.rejected');
    expect(uploadErrorKey(new ApiError('x', 403))).toBe('ged.upload.error.forbidden');
    expect(uploadErrorKey(new ApiError('x', 500))).toBe('ged.upload.error.generic');
    expect(uploadErrorKey(new Error('network'))).toBe('ged.upload.error.generic');
  });
});

describe('review and requests', () => {
  it('shows undecided states as under review', () => {
    expect(reviewStateKey('approved')).toBe('approved');
    expect(reviewStateKey('REJECTED')).toBe('rejected');
    expect(reviewStateKey('pending')).toBe('pending');
    expect(reviewStateKey(null)).toBe('pending');
  });
  const request = { GdrUUID: 'r', GedAccountGacUUID: 'a', GacName: 'A', RegDocumentTypeRdtUUID: 't', RdtName: 'T', GdrTitle: 'RG', GdrState: 'open', GacPortalUploadEnabled: 1 };
  it('offers Send only for open requests of an account with upload on', () => {
    expect(requestCanSend(request)).toBe(true);
    expect(requestCanSend({ ...request, GacPortalUploadEnabled: 0 })).toBe(false);
    expect(requestCanSend({ ...request, GdrState: 'submitted' })).toBe(false);
  });
  it('prefills the dialog from the request', () => {
    expect(draftFromRequest(request)).toEqual({ accountUUID: 'a', typeUUID: 't', title: 'RG', requestUUID: 'r' });
  });
  it('unwraps the API envelope when present', () => {
    expect(unwrap<{ a: number }>({ status: 'success', data: { a: 1 } })).toEqual({ a: 1 });
    expect(unwrap<{ a: number }>({ a: 2 })).toEqual({ a: 2 });
  });
});
