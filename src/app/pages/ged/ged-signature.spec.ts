import { describe, expect, it, vi } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { ApiError, ApiService } from '../../services/api.service';
import { actionBody, sha256Hex, signatureErrorKey, signatureFileName, signatureResultKey, signerStateKey } from './ged-signature';
import { GedSignatureSectionComponent } from './ged-signature-section.component';

describe('sha256Hex', () => {
  it('hashes the bytes as lowercase hex', async () => {
    expect(await sha256Hex(new Blob(['abc']))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('actionBody', () => {
  it('sends the hash to sign and no reason', () => {
    expect(actionBody('sign', 'h', 'ignored')).toEqual({ action: 'sign', seenSha256: 'h' });
  });
  it('trims and caps the decline reason, omitting an empty one', () => {
    expect(actionBody('decline', null, '  no  ')).toEqual({ action: 'decline', reason: 'no' });
    expect(actionBody('decline', null, 'x'.repeat(600))['reason']).toHaveLength(500);
    expect(actionBody('decline', null, '  ')).toEqual({ action: 'decline' });
  });
});

describe('signatureErrorKey', () => {
  it('maps the API codes', () => {
    expect(signatureErrorKey(new ApiError('x', 409, 'GED_SIGNATURE_DOCUMENT_CHANGED'))).toBe('ged.signatures.error.changed');
    expect(signatureErrorKey(new ApiError('x', 409, 'GED_SIGNATURE_STATE_CONFLICT'))).toBe('ged.signatures.error.conflict');
    expect(signatureErrorKey(new ApiError('x', 409, 'GED_SIGNATURE_DOCUMENT_NOT_OPENED'))).toBe('ged.signatures.error.notOpened');
    expect(signatureErrorKey(new ApiError('x', 404))).toBe('ged.signatures.error.invalid');
    expect(signatureErrorKey(new ApiError('x', 400, 'GED_SIGNATURE_LINK_INVALID'))).toBe('ged.signatures.error.invalid');
    expect(signatureErrorKey(new ApiError('x', 500))).toBe('ged.signatures.error.generic');
    expect(signatureErrorKey(new Error('x'))).toBe('ged.signatures.error.generic');
  });
});

describe('result and signer keys', () => {
  it('maps request and signer states', () => {
    expect(signatureResultKey('completed')).toBe('ged.signatures.result.completed');
    expect(signatureResultKey('signed')).toBe('ged.signatures.result.completed');
    expect(signatureResultKey('cancelled')).toBe('ged.signatures.result.declined');
    expect(signatureResultKey('sent')).toBe('ged.signatures.result.sent');
    expect(signerStateKey('signed')).toBe('ged.signatures.signer.signed');
    expect(signerStateKey('weird')).toBe('ged.signatures.signer.pending');
  });
});

describe('signatureFileName', () => {
  it('is a safe pdf name', () => {
    expect(signatureFileName('a/b:c')).toBe('a b c.pdf');
    expect(signatureFileName('  ')).toBe('document.pdf');
  });
});

describe('GedSignatureSectionComponent', () => {
  function create(get: () => Promise<unknown>, getBlob: () => Promise<Blob> = async () => new Blob(['abc'])) {
    const close = vi.fn();
    const open = vi.fn(() => ({ afterClosed: () => of({ resultKey: 'ged.signatures.result.completed' }) }));
    const injector = Injector.create({ providers: [
      { provide: ApiService, useValue: { get, getBlob } },
      { provide: MatDialog, useValue: { open, close } },
    ] });
    return { component: runInInjectionContext(injector, () => new GedSignatureSectionComponent()), open };
  }

  it('lists the pending signatures', async () => {
    const { component } = create(async () => ({ data: { items: [{ GsgUUID: 'g', RdcTitle: 'T' }] } }));
    await vi.waitFor(() => expect(component.items()).toHaveLength(1));
  });

  it('stays empty when the call is forbidden', async () => {
    const get = vi.fn(async () => { throw new ApiError('no', 403); });
    const { component } = create(get);
    await vi.waitFor(() => expect(get).toHaveBeenCalled());
    expect(component.items()).toEqual([]);
  });

  it('shows the result and refreshes after an action', async () => {
    const get = vi.fn(async () => ({ data: { items: [] } }));
    const { component, open } = create(get);
    await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(1));
    const changed = vi.fn();
    component.changed.subscribe(changed);
    component.act({ GsgUUID: 'g', GsrUUID: 'r', RdcTitle: 'T' }, 'sign');
    expect(open).toHaveBeenCalled();
    expect(component.resultKey()).toBe('ged.signatures.result.completed');
    expect(changed).toHaveBeenCalled();
    await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  });

  it('stores the hash of the opened bytes and passes it to the sign dialog', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:1');
    URL.revokeObjectURL = vi.fn();
    const get = vi.fn(async () => ({ data: { items: [] } }));
    const { component, open } = create(get);
    const item = { GsgUUID: 'g', GsrUUID: 'r', RdcTitle: 'T' };
    expect(component.hashes()['g']).toBeUndefined();
    await component.view(item);
    expect(component.hashes()['g']).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    component.act(item, 'sign');
    expect(open).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ data: expect.objectContaining({ seenSha256: component.hashes()['g'] }) }));
  });
});
