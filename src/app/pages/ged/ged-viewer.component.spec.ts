import { describe, expect, it, vi } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { ApiService } from '../../services/api.service';
import { GedViewerComponent, clampPage } from './ged-viewer.component';

describe('clampPage', () => {
  it('keeps the page inside 1..count', () => {
    expect(clampPage(0, 3)).toBe(1);
    expect(clampPage(2, 3)).toBe(2);
    expect(clampPage(9, 3)).toBe(3);
    expect(clampPage(Number.NaN, 3)).toBe(1);
  });
});

describe('GedViewerComponent navigation', () => {
  function create(pageCount: number) {
    const getBlob = vi.fn(async () => new Blob(['x'], { type: 'image/jpeg' }));
    let n = 0;
    URL.createObjectURL = vi.fn(() => `blob:${++n}`);
    URL.revokeObjectURL = vi.fn();
    const injector = Injector.create({ providers: [
      { provide: ApiService, useValue: { getBlob } },
      { provide: MAT_DIALOG_DATA, useValue: { documentUUID: 'd', versionUUID: 'v', title: 'T', pageCount } },
    ] });
    const component = runInInjectionContext(injector, () => new GedViewerComponent());
    return { component, getBlob };
  }

  it('loads page 1, moves within bounds and revokes the previous URL', async () => {
    const { component, getBlob } = create(2);
    await vi.waitFor(() => expect(component.imageUrl()).toBe('blob:1'));
    await component.go(2);
    expect(component.page()).toBe(2);
    expect(getBlob).toHaveBeenLastCalledWith('customer-portal/ged/documents/d/versions/v/previews/2');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:1');
    await component.go(3);
    expect(component.page()).toBe(2);
    component.ngOnDestroy();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:2');
    expect(component.imageUrl()).toBeNull();
  });
});
