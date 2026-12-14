import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';

export type TeamRole = 'CUSTOMER_ADMIN' | 'CUSTOMER_USER';
export type PortalMember = {
  PortalUserUUID: string; Username: string; Name: string | null; Email: string | null; Role: string; Status: number | boolean;
  IsPrimary?: number | boolean; MustChangePassword?: number | boolean; LastLoginAt?: string | null; DateCreated?: string;
  CanEdit?: number | boolean;
  /** Only on the create response: whether the access e-mail went out. */
  EmailSent?: number | boolean;
};
export type PortalRule = { RuleCode: string; Module: string; Description: string; Allowed: number | boolean; Editable: number | boolean };
export type TeamCreateBody = { uuid?: string; name: string; email: string; role: TeamRole };
export type TeamUpdateBody = { name: string; email: string; role: string; status: number };

type Envelope<T> = { data?: T } | T;
const unwrap = <T>(body: Envelope<T>): T => (body && typeof body === 'object' && 'data' in body ? ((body as { data?: T }).data as T) : (body as T));
const itemsOf = <T>(body: Envelope<T[] | { items?: T[] }>): T[] => {
  const value = unwrap<T[] | { items?: T[] }>(body);
  return Array.isArray(value) ? value : (value?.items ?? []);
};
const path = (uuid: string) => `customer-portal/team/${encodeURIComponent(uuid)}`;

/** Team members of the customer account (portal logins besides the owner). */
@Injectable({ providedIn: 'root' })
export class PortalTeamService {
  private readonly api = inject(ApiService);
  async list(): Promise<PortalMember[]> { return itemsOf<PortalMember>(await this.api.get('customer-portal/team?limit=100&offset=0')); }
  async create(body: TeamCreateBody): Promise<PortalMember> { return unwrap<PortalMember>(await this.api.post('customer-portal/team', body)); }
  async update(uuid: string, body: TeamUpdateBody): Promise<PortalMember> { return unwrap<PortalMember>(await this.api.put(path(uuid), body)); }
  async remove(uuid: string): Promise<void> { await this.api.delete(path(uuid)); }
  async resend(uuid: string): Promise<void> { await this.api.post(`${path(uuid)}/resend-access`, {}); }
  async rules(uuid: string): Promise<PortalRule[]> { return itemsOf<PortalRule>(await this.api.get(`${path(uuid)}/rules`)); }
  async setRule(uuid: string, code: string, allowed: boolean): Promise<void> { await this.api.put(`${path(uuid)}/rules/${encodeURIComponent(code)}`, { allowed }); }
}
