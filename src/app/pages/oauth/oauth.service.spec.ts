import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from '../../services/api.service';
import { OauthService } from './oauth.service';

describe('OauthService', () => {
  let service: OauthService;
  let apiGet: ReturnType<typeof vi.fn>;
  let apiPost: ReturnType<typeof vi.fn>;
  let apiDelete: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    apiGet = vi.fn();
    apiPost = vi.fn();
    apiDelete = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        OauthService,
        {
          provide: ApiService,
          useValue: {
            get: apiGet,
            post: apiPost,
            delete: apiDelete,
          },
        },
      ],
    });

    service = TestBed.inject(OauthService);
  });

  it('fetches consent request with URLSearchParams-encoded opaque token', async () => {
    const data = {
      clientName: 'Example MCP Client',
      redirectHost: 'client.example.com',
      scopes: ['mcp:read'],
      requestedScopes: ['mcp:read'],
      environmentUUID: '11111111-2222-4333-8444-555555555555',
      customerUUID: '66666666-7777-4888-8999-aaaaaaaaaaaa',
      tenantName: 'Example Portal',
      customerName: 'Example Customer',
    };
    apiGet.mockResolvedValueOnce({ status: 'success', message: 'ok', duration: '1 ms', data });

    const opaque = 'header.payload_1-2+3=4/5';
    const result = await service.getConsentRequest(opaque);

    expect(result).toEqual(data);
    expect(apiGet).toHaveBeenCalledWith(
      `customer-portal/oauth/consent?${new URLSearchParams({ request: opaque }).toString()}`,
    );
  });

  it('submits explicit approve/deny consent decision with write defaulting to false', async () => {
    apiPost.mockResolvedValueOnce({
      status: 'success',
      message: 'ok',
      duration: '1 ms',
      data: { redirectUrl: 'https://client.example.com/cb?code=abc' },
    });

    const result = await service.decideConsent('opaque.token', true);

    expect(result).toEqual({ redirectUrl: 'https://client.example.com/cb?code=abc' });
    expect(apiPost).toHaveBeenCalledWith('customer-portal/oauth/consent', {
      request: 'opaque.token',
      approve: true,
      write: false,
    });
  });

  it('submits write: true when explicitly approved with write consent', async () => {
    apiPost.mockResolvedValueOnce({
      status: 'success',
      message: 'ok',
      duration: '1 ms',
      data: { redirectUrl: 'https://client.example.com/cb?code=write-1' },
    });

    const result = await service.decideConsent('opaque.token', true, true);

    expect(result).toEqual({ redirectUrl: 'https://client.example.com/cb?code=write-1' });
    expect(apiPost).toHaveBeenCalledWith('customer-portal/oauth/consent', {
      request: 'opaque.token',
      approve: true,
      write: true,
    });
  });

  it('lists connected application grants with limit and offset pagination', async () => {
    const page = {
      items: [
        {
          uuid: '11111111-2222-4333-8444-555555555555',
          clientName: 'Example MCP Client',
          clientUri: 'https://client.example.com',
          logoUri: null,
          scope: 'mcp:read',
          modules: null,
          createdAt: '2026-11-01T10:00:00.000Z',
          lastUsedAt: null,
          expiresAt: '2027-01-30T10:00:00.000Z',
        },
      ],
      total: 1,
      limit: 10,
      offset: 20,
    };
    apiGet.mockResolvedValueOnce({ status: 'success', message: 'ok', duration: '1 ms', data: page });

    const result = await service.listGrants(10, 20);

    expect(result).toEqual(page);
    expect(apiGet).toHaveBeenCalledWith('customer-portal/oauth/grants?limit=10&offset=20');
  });

  it('revokes a grant by encoded UUID', async () => {
    const data = { uuid: '11111111-2222-4333-8444-555555555555', status: 'revoked' as const };
    apiDelete.mockResolvedValueOnce({ status: 'success', message: 'ok', duration: '1 ms', data });

    const result = await service.revokeGrant(data.uuid);

    expect(result).toEqual(data);
    expect(apiDelete).toHaveBeenCalledWith(
      'customer-portal/oauth/grants/11111111-2222-4333-8444-555555555555',
    );
  });
});
