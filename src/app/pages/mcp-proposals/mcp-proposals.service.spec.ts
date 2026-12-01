import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RuntimeConfigService } from '../../core/runtime/runtime-config.service';
import { ApiError, ApiService } from '../../services/api.service';
import type { McpProposal } from './mcp-proposal.model';
import { McpProposalsService } from './mcp-proposals.service';

const JWT_KEY = 'mnscloud_customer_portal_jwt';
const USER_KEY = 'mnscloud_customer_portal_user';

const SAMPLE_PROPOSAL: McpProposal = {
  uuid: '11111111-2222-4333-8444-555555555555',
  summary: 'Open a support ticket for connection latency',
  targetLabel: 'Ticket #42',
  operation: 'customer_portal.support.tickets.create',
  method: 'POST',
  path: '/customer-portal/support/tickets',
  body: { subject: 'Intermittent latency', priority: 'normal' },
  status: 'proposed',
  expiresAt: '2026-12-01T20:00:00.000Z',
};

describe('McpProposalsService', () => {
  const originalFetch = globalThis.fetch;
  let service: McpProposalsService;
  let apiGet: ReturnType<typeof vi.fn>;
  let apiPost: ReturnType<typeof vi.fn>;
  let sessionRevoked: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    apiGet = vi.fn();
    apiPost = vi.fn();
    sessionRevoked = vi.fn();
    localStorage.clear();

    TestBed.configureTestingModule({
      providers: [
        McpProposalsService,
        {
          provide: ApiService,
          useValue: {
            get: apiGet,
            post: apiPost,
            sessionRevoked,
          },
        },
        {
          provide: RuntimeConfigService,
          useValue: {
            apiBaseUrl: 'https://portal.example.com/api/v1',
          },
        },
      ],
    });

    service = TestBed.inject(McpProposalsService);
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    localStorage.clear();
  });

  it('fetches proposal details by encoded UUID', async () => {
    apiGet.mockResolvedValueOnce({
      status: 'success',
      message: 'ok',
      duration: '1 ms',
      data: SAMPLE_PROPOSAL,
    });

    const result = await service.getProposal('11111111-2222-4333-8444-555555555555');

    expect(result).toEqual(SAMPLE_PROPOSAL);
    expect(apiGet).toHaveBeenCalledWith(
      'customer-portal/mcp/proposals/11111111-2222-4333-8444-555555555555',
    );
  });

  it('unwraps nested proposal envelope when present', async () => {
    apiGet.mockResolvedValueOnce({
      status: 'success',
      message: 'ok',
      duration: '1 ms',
      data: { proposal: SAMPLE_PROPOSAL },
    });

    const result = await service.getProposal(SAMPLE_PROPOSAL.uuid);
    expect(result).toEqual(SAMPLE_PROPOSAL);
  });

  it('confirms a proposal with password and bearer token', async () => {
    localStorage.setItem(JWT_KEY, 'portal-jwt-token');
    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;
    globalThis.fetch = (async (url, init) => {
      capturedUrl = String(url);
      capturedInit = init;
      return new Response(
        JSON.stringify({
          status: 'success',
          data: { uuid: SAMPLE_PROPOSAL.uuid, status: 'executed', resultMessage: 'Created' },
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    const result = await service.confirmProposal(SAMPLE_PROPOSAL.uuid, 'correct-password');

    expect(capturedUrl).toBe(
      `https://portal.example.com/api/v1/customer-portal/mcp/proposals/${SAMPLE_PROPOSAL.uuid}/confirm`,
    );
    expect(capturedInit?.method).toBe('POST');
    expect((capturedInit?.headers as Record<string, string>)['Authorization']).toBe(
      'Bearer portal-jwt-token',
    );
    expect(capturedInit?.body).toBe(JSON.stringify({ password: 'correct-password' }));
    expect(result).toEqual({
      uuid: SAMPLE_PROPOSAL.uuid,
      status: 'executed',
      resultMessage: 'Created',
    });
    expect(sessionRevoked).not.toHaveBeenCalled();
  });

  it('keeps the portal session intact when confirm rejects a wrong password with 401 MCP_REAUTH_REQUIRED', async () => {
    localStorage.setItem(JWT_KEY, 'portal-jwt-token');
    localStorage.setItem(USER_KEY, JSON.stringify({ uuid: 'u-1' }));
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          error: 'Password verification failed.',
          code: 'MCP_REAUTH_REQUIRED',
        }),
        { status: 401 },
      )) as typeof fetch;

    let thrown: unknown;
    try {
      await service.confirmProposal(SAMPLE_PROPOSAL.uuid, 'wrong-password');
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(ApiError);
    expect((thrown as ApiError).status).toBe(401);
    expect((thrown as ApiError).code).toBe('MCP_REAUTH_REQUIRED');
    expect(sessionRevoked).not.toHaveBeenCalled();
    expect(localStorage.getItem(JWT_KEY)).toBe('portal-jwt-token');
    expect(localStorage.getItem(USER_KEY)).not.toBeNull();
  });

  it('revokes the local session on genuine 401 session errors during confirm', async () => {
    localStorage.setItem(JWT_KEY, 'revoked-jwt-token');
    localStorage.setItem(USER_KEY, JSON.stringify({ uuid: 'u-1' }));
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ error: 'Customer portal session is no longer valid.' }),
        { status: 401 },
      )) as typeof fetch;

    await expect(service.confirmProposal(SAMPLE_PROPOSAL.uuid, 'any-password')).rejects.toThrow(
      ApiError,
    );
    expect(sessionRevoked).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(JWT_KEY)).toBeNull();
    expect(localStorage.getItem(USER_KEY)).toBeNull();
  });

  it('rejects a proposal via POST .../reject', async () => {
    apiPost.mockResolvedValueOnce({
      status: 'success',
      message: 'ok',
      duration: '1 ms',
      data: { uuid: SAMPLE_PROPOSAL.uuid, status: 'rejected' },
    });

    const result = await service.rejectProposal(SAMPLE_PROPOSAL.uuid);

    expect(result).toEqual({ uuid: SAMPLE_PROPOSAL.uuid, status: 'rejected' });
    expect(apiPost).toHaveBeenCalledWith(
      `customer-portal/mcp/proposals/${SAMPLE_PROPOSAL.uuid}/reject`,
      {},
    );
  });
});
