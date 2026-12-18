import { Injectable, inject } from '@angular/core';
import { buildLoginRedirectUrl } from '../core/auth/return-url';
import { RuntimeConfigService } from '../core/runtime/runtime-config.service';

/** Refused request: the message of the API plus the HTTP status and code to tell cases apart. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly fields?: unknown,
    /** Exact rejected key of a nested document (e.g. `content.locales.pt-BR.hero.title`). */
    readonly path?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly runtime = inject(RuntimeConfigService);

  /** Indirection for full-page navigation so unit tests can assert the destination URL. */
  navigateTo = (url: string): void => {
    window.location.assign(url);
  };

  /** Full reload to the login page so every in-memory session state is reset. */
  sessionRevoked = (): void => {
    const baseUri = document.querySelector('base[href]')
      ? document.baseURI
      : `${window.location.origin}/`;
    this.navigateTo(buildLoginRedirectUrl(baseUri, window.location.href));
  };

  async get<T>(endpoint: string): Promise<T> {
    return this.request<T>('GET', endpoint);
  }

  async getBlob(endpoint: string): Promise<Blob> {
    return this.request<Blob>('GET', endpoint, undefined, true);
  }

  async post<T>(
    endpoint: string,
    body?: unknown,
    signal?: AbortSignal,
    headers?: Record<string, string>,
  ): Promise<T> {
    return this.request<T>('POST', endpoint, body, false, undefined, signal, headers);
  }

  async postBlob(endpoint: string, body?: unknown): Promise<Blob> {
    return this.request<Blob>('POST', endpoint, body, true);
  }

  /** Multipart upload: the browser sets the content type and boundary. */
  async postForm<T>(endpoint: string, form: FormData): Promise<T> {
    return this.request<T>('POST', endpoint, form);
  }

  async put<T>(endpoint: string, body?: unknown): Promise<T> {
    return this.request<T>('PUT', endpoint, body);
  }

  /** Sends one raw multipart-upload part without JSON encoding. */
  async putBinary<T>(
    endpoint: string,
    body: Blob,
    signal?: AbortSignal,
    contentType = 'application/octet-stream',
  ): Promise<T> {
    return this.request<T>('PUT', endpoint, body, false, contentType, signal);
  }

  async delete<T>(endpoint: string): Promise<T> {
    return this.request<T>('DELETE', endpoint);
  }

  private async request<T>(
    method: string,
    endpoint: string,
    body?: unknown,
    binary = false,
    contentType?: string,
    signal?: AbortSignal,
    headers?: Record<string, string>,
  ): Promise<T> {
    const token = localStorage.getItem('mnscloud_customer_portal_jwt');
    const response = await fetch(`${this.runtime.apiBaseUrl}/${endpoint.replace(/^\/+/, '')}`, {
      method,
      headers: {
        ...(body instanceof FormData || body instanceof Blob ? {} : { 'Content-Type': 'application/json' }),
        ...(contentType ? { 'Content-Type': contentType } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : body instanceof FormData || body instanceof Blob ? body : JSON.stringify(body),
      signal,
    });

    if (response.ok && binary) return (await response.blob()) as T;
    const payload = await response.json().catch(() => ({}));
    if (response.status === 401 && token) {
      // The API revoked this session (sign-out elsewhere, customer or user disabled): drop the
      // local session and start over at the login page.
      localStorage.removeItem('mnscloud_customer_portal_jwt');
      localStorage.removeItem('mnscloud_customer_portal_user');
      this.sessionRevoked();
    }
    if (!response.ok) {
      throw new ApiError(
        payload?.error ?? payload?.message ?? payload?.detail ?? 'Request failed.',
        response.status,
        payload?.code,
        payload?.fields,
        typeof payload?.path === 'string' ? payload.path : undefined,
      );
    }

    return payload as T;
  }
}
