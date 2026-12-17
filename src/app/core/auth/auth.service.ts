import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService } from '../../services/api.service';
import type { AuthResponse, CustomerPortalUser } from '../../models/session.model';
import { TenantBrandService } from '../theme/tenant-brand.service';

const JWT_KEY = 'mnscloud_customer_portal_jwt';
const USER_KEY = 'mnscloud_customer_portal_user';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly tenantBrand = inject(TenantBrandService);
  private readonly userState = signal<CustomerPortalUser | null>(this.readStoredUser());

  readonly user = this.userState.asReadonly();
  readonly isLoggedIn = computed(() => !!this.userState() && !!this.token);

  get token(): string | null {
    return localStorage.getItem(JWT_KEY);
  }

  async signIn(login: string, password: string): Promise<void> {
    const trimmed = login.trim();
    // The portal login is the generated username sent with the credentials (not the e-mail).
    const response = await this.api.post<AuthResponse>('customer-portal/auth/signin', {
      login: trimmed,
      username: trimmed,
      password,
    });

    localStorage.setItem(JWT_KEY, response.data.jwt);
    localStorage.setItem(USER_KEY, JSON.stringify(response.data.user));
    this.userState.set(response.data.user);
  }

  async signOut(): Promise<void> {
    // Revoke the session server-side; the local session is cleared even if the API is unreachable.
    if (this.token) {
      await this.api.post('customer-portal/auth/signout', {}).catch(() => undefined);
    }
    localStorage.removeItem(JWT_KEY);
    localStorage.removeItem(USER_KEY);
    this.userState.set(null);
    this.tenantBrand.clear();
    void this.router.navigateByUrl('/auth/login');
  }

  /** After the user changed its password: the stored session no longer asks for it. */
  markPasswordChanged(): void {
    const user = this.userState();
    if (!user) return;
    const next = { ...user, mustChangePassword: false };
    localStorage.setItem(USER_KEY, JSON.stringify(next));
    this.userState.set(next);
  }

  private readStoredUser(): CustomerPortalUser | null {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;

    try {
      return JSON.parse(raw) as CustomerPortalUser;
    } catch {
      localStorage.removeItem(USER_KEY);
      return null;
    }
  }
}
