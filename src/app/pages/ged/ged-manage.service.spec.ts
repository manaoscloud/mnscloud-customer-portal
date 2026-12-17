import { describe, expect, it, vi } from 'vitest';
import '@angular/compiler';
import { Injector, runInInjectionContext } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ApiService } from '../../services/api.service';
import { GedManageService } from './ged-manage.service';

describe('GedManageService.assist', () => {
  it('posts to the document version assist endpoint and unwraps data', async () => {
    const suggestion = {
      title: 'Contrato social', documentTypeUUID: 'type-1', documentTypeName: 'Contrato',
      issueDate: '2026-01-02', expiryDate: null, summary: 'Resumo', warning: null,
    };
    const post = vi.fn().mockResolvedValue({ data: suggestion });
    const injector = Injector.create({ providers: [
      { provide: ApiService, useValue: { post } },
      { provide: MatDialog, useValue: {} },
    ] });
    const service = runInInjectionContext(injector, () => new GedManageService());

    await expect(service.assist('doc/1', 'version/2')).resolves.toEqual(suggestion);
    expect(post).toHaveBeenCalledWith('customer-portal/ged/documents/doc%2F1/versions/version%2F2/assist');
  });
});
