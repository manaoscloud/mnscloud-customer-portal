import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { TranslocoTestingModule } from '@jsverse/transloco';
import pt from '../../../../public/i18n/pt-BR.json';
import en from '../../../../public/i18n/en-US.json';
import { ApiError } from '../../services/api.service';
import { InternetService } from './internet.service';
import {
  AddressChangeRequestDialogComponent,
  ContactUpdateRequestDialogComponent,
} from './subscription-request-dialogs.component';

describe('Subscription request dialogs', () => {
  const createRequest = vi.fn();
  const close = vi.fn();

  beforeEach(() => {
    createRequest.mockReset();
    close.mockReset();
  });

  describe('AddressChangeRequestDialogComponent', () => {
    beforeEach(() => {
      TestBed.configureTestingModule({
        imports: [
          AddressChangeRequestDialogComponent,
          TranslocoTestingModule.forRoot({
            langs: { 'pt-BR': pt, 'en-US': en },
            translocoConfig: { availableLangs: ['pt-BR', 'en-US'], defaultLang: 'pt-BR' },
          }),
        ],
        providers: [
          { provide: MAT_DIALOG_DATA, useValue: { subscriptionUUID: 'sub-1', subscriptionID: 101 } },
          { provide: MatDialogRef, useValue: { close } },
          { provide: InternetService, useValue: { createRequest } },
        ],
      });
    });

    it('masks zip to 8 digits, normalizes state to 2 uppercase letters, and validates required fields', () => {
      const fixture = TestBed.createComponent(AddressChangeRequestDialogComponent);
      const comp = fixture.componentInstance;
      expect(comp.isFormValid()).toBe(false);

      comp.street = 'Rua das Flores';
      comp.number = '123';
      comp.district = 'Centro';
      comp.city = 'Curitiba';
      comp.onStateChange('pr1');
      comp.onZipChange('80010-00099');

      expect(comp.state).toBe('PR');
      expect(comp.zip).toBe('80010-000');
      expect(comp.isFormValid()).toBe(true);

      comp.onZipChange('1234');
      expect(comp.zipValid()).toBe(false);
      expect(comp.isFormValid()).toBe(false);
    });

    it('submits the address request and closes with the created payload', async () => {
      const created = {
        requestUUID: 'req-1',
        kind: 'address',
        status: 'pending',
        protocolCode: '20261215-0001',
        workOrderUUID: 'wo-1',
        dateCreated: '2026-12-15T12:00:00Z',
      };
      createRequest.mockResolvedValue(created);

      const fixture = TestBed.createComponent(AddressChangeRequestDialogComponent);
      const comp = fixture.componentInstance;
      comp.street = ' Rua Nova ';
      comp.number = '45';
      comp.complement = 'Apto 12';
      comp.district = 'Jardins';
      comp.city = 'São Paulo';
      comp.onStateChange('sp');
      comp.onZipChange('01415000');

      await comp.submit();

      expect(createRequest).toHaveBeenCalledWith('sub-1', {
        kind: 'address',
        address: {
          street: 'Rua Nova',
          number: '45',
          complement: 'Apto 12',
          district: 'Jardins',
          city: 'São Paulo',
          state: 'SP',
          zip: '01415000',
        },
      });
      expect(close).toHaveBeenCalledWith(created);
    });

    it('shows duplicate pending error on 409 without closing the dialog', async () => {
      createRequest.mockRejectedValue(new ApiError('ISP request already pending', 409));

      const fixture = TestBed.createComponent(AddressChangeRequestDialogComponent);
      const comp = fixture.componentInstance;
      comp.street = 'Rua Nova';
      comp.number = '45';
      comp.district = 'Jardins';
      comp.city = 'São Paulo';
      comp.onStateChange('sp');
      comp.onZipChange('01415000');

      await comp.submit();
      fixture.detectChanges();

      expect(close).not.toHaveBeenCalled();
      expect(comp.errorKey()).toBe('internet.errors.requestAlreadyPending');
      expect((fixture.nativeElement as HTMLElement).textContent).toContain(
        'Já existe uma solicitação pendente',
      );
    });
  });

  describe('ContactUpdateRequestDialogComponent', () => {
    beforeEach(() => {
      TestBed.configureTestingModule({
        imports: [
          ContactUpdateRequestDialogComponent,
          TranslocoTestingModule.forRoot({
            langs: { 'pt-BR': pt, 'en-US': en },
            translocoConfig: { availableLangs: ['pt-BR', 'en-US'], defaultLang: 'pt-BR' },
          }),
        ],
        providers: [
          { provide: MAT_DIALOG_DATA, useValue: { subscriptionUUID: 'sub-1', subscriptionID: 101 } },
          { provide: MatDialogRef, useValue: { close } },
          { provide: InternetService, useValue: { createRequest } },
        ],
      });
    });

    it('requires at least phone or email and validates email format', () => {
      const fixture = TestBed.createComponent(ContactUpdateRequestDialogComponent);
      const comp = fixture.componentInstance;
      expect(comp.isFormValid()).toBe(false);

      comp.email = 'invalid-email';
      expect(comp.emailValid()).toBe(false);
      expect(comp.isFormValid()).toBe(false);

      comp.email = 'cliente@example.com';
      expect(comp.emailValid()).toBe(true);
      expect(comp.isFormValid()).toBe(true);

      comp.email = '';
      comp.phone = '11999990000';
      expect(comp.isFormValid()).toBe(true);
    });

    it('submits only non-empty contact fields and closes with the created payload', async () => {
      const created = {
        requestUUID: 'req-2',
        kind: 'contact',
        status: 'pending',
        protocolCode: '20261215-0002',
        workOrderUUID: null,
        dateCreated: '2026-12-15T12:05:00Z',
      };
      createRequest.mockResolvedValue(created);

      const fixture = TestBed.createComponent(ContactUpdateRequestDialogComponent);
      const comp = fixture.componentInstance;
      comp.email = ' novo@example.com ';

      await comp.submit();

      expect(createRequest).toHaveBeenCalledWith('sub-1', {
        kind: 'contact',
        contact: { email: 'novo@example.com' },
      });
      expect(close).toHaveBeenCalledWith(created);
    });

    it('shows duplicate pending error on 409 without closing the dialog', async () => {
      createRequest.mockRejectedValue(new ApiError('ISP request already pending', 409));

      const fixture = TestBed.createComponent(ContactUpdateRequestDialogComponent);
      const comp = fixture.componentInstance;
      comp.phone = '11988887777';

      await comp.submit();
      fixture.detectChanges();

      expect(close).not.toHaveBeenCalled();
      expect(comp.errorKey()).toBe('internet.errors.requestAlreadyPending');
      expect((fixture.nativeElement as HTMLElement).textContent).toContain(
        'Já existe uma solicitação pendente',
      );
    });
  });
});
