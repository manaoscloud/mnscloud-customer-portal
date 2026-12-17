import { describe, expect, it, beforeEach, vi } from 'vitest';
import '@angular/compiler';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { TranslocoTestingModule } from '@jsverse/transloco';
import pt from '../../../../public/i18n/pt-BR.json';
import { ApiError, ApiService } from '../../services/api.service';
import { GedManageService, GedAssistSuggestion } from './ged-manage.service';
import { GedDocumentEditDialogComponent, GedDocumentEditData } from './ged-document-edit-dialog.component';

describe('GedDocumentEditDialogComponent assistance', () => {
  const assist = vi.fn();
  const put = vi.fn();
  const close = vi.fn();
  const types = [
    { RegDocumentTypeRdtUUID: 'type-1', RdtName: 'Contrato' },
    { RegDocumentTypeRdtUUID: 'type-2', RdtName: 'Nota fiscal' },
  ];
  const document = {
    RdcUUID: 'doc-1', RdcTitle: 'Título existente', RdvUUID: 'version-1',
    RegDocumentTypeRdtUUID: 'type-1', RdcIssueDate: '2025-01-02', RdcExpiryDate: '2026-01-03',
    RdcNotes: 'Notas existentes', RdcRevision: 4,
  };

  function configure(data: GedDocumentEditData = { document, types }) {
    TestBed.configureTestingModule({
      imports: [
        GedDocumentEditDialogComponent,
        TranslocoTestingModule.forRoot({
          langs: { 'pt-BR': pt },
          translocoConfig: { availableLangs: ['pt-BR'], defaultLang: 'pt-BR' },
        }),
      ],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close } },
        { provide: ApiService, useValue: { put } },
        { provide: GedManageService, useValue: { assist } },
      ],
    });
  }

  beforeEach(() => {
    assist.mockReset();
    put.mockReset();
    close.mockReset();
  });

  it('fills suggested fields, keeps null fields, ignores an unknown type, and shows the AI notice', async () => {
    const suggestion: GedAssistSuggestion = {
      title: 'Título sugerido', documentTypeUUID: 'unknown-type', documentTypeName: null,
      issueDate: null, expiryDate: '2027-04-05', summary: null, warning: 'Revise o documento',
    };
    assist.mockResolvedValue(suggestion);
    configure();
    const fixture = TestBed.createComponent(GedDocumentEditDialogComponent);
    const component = fixture.componentInstance;

    await component.assist();
    fixture.detectChanges();

    expect(assist).toHaveBeenCalledWith('doc-1', 'version-1');
    expect(component.title).toBe('Título sugerido');
    expect(component.typeUUID).toBe('type-1');
    expect(component.issueDate).toBe('2025-01-02');
    expect(component.expiryDate).toBe('2027-04-05');
    expect(component.notes).toBe('Notas existentes');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Sugestão gerada por IA: revise antes de salvar');
  });

  it.each(['GED_ASSIST_LIMIT_REACHED', 'GED_AI_UNAVAILABLE', 'GED_ASSIST_FILE_TOO_LARGE'])('maps %s to its assist translation key', async (code) => {
    assist.mockRejectedValue(new ApiError('assist failed', 409, code));
    configure();
    const fixture = TestBed.createComponent(GedDocumentEditDialogComponent);

    await fixture.componentInstance.assist();

    expect(fixture.componentInstance.error()?.key).toBe(
      code === 'GED_ASSIST_LIMIT_REACHED'
        ? 'ged.assist.error.limit'
        : code === 'GED_AI_UNAVAILABLE' ? 'ged.assist.error.unavailable' : 'ged.assist.error.fileTooLarge',
    );
  });

  it('disables the assist button when the document has no version UUID', () => {
    configure({ document: { ...document, RdvUUID: null }, types });
    const fixture = TestBed.createComponent(GedDocumentEditDialogComponent);
    fixture.detectChanges();

    const button = (fixture.nativeElement as HTMLElement).querySelector('button[type="button"]') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });
});
