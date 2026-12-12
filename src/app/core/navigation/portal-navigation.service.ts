import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from '../../services/api.service';

export type PortalSection = { section: string; visible: boolean };
type NavigationResponse = { data?: { items?: PortalSection[] } };

/** Section key of a menu path: `/ged` → `ged`. */
export function sectionOf(path: string): string {
  return path.replace(/^\/+/, '').split('/')[0] ?? '';
}

/**
 * Hides only the menu entries the API marks as not visible. An entry the API does not list (a
 * section shipping elsewhere) and a failed request keep the full menu: the menu is a convenience,
 * every module route still checks access on the server. ISP provider is the exception: it stays
 * hidden until its account collection confirms a published account.
 */
export function filterMenu<T extends { items: { path: string }[] }>(
  groups: T[],
  hidden: ReadonlySet<string>,
): T[] {
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !hidden.has(sectionOf(item.path))),
    }))
    .filter((group) => group.items.length > 0);
}

@Injectable({ providedIn: 'root' })
export class PortalNavigationService {
  private readonly api = inject(ApiService);
  readonly hidden = signal<ReadonlySet<string>>(new Set(['isp-provider']));
  readonly loaded = signal(false);
  private generation = 0;

  async load(): Promise<void> {
    const generation = ++this.generation;
    // Provider navigation is opt-in: never flash it while scope is still unknown.
    this.hidden.update(hidden => new Set([...hidden, 'isp-provider']));
    const [navigation, accounts] = await Promise.allSettled([
      this.api.get<NavigationResponse>('customer-portal/navigation'),
      this.api.get<{ data?: { items?: unknown[] } }>('customer-portal/isp/accounts?limit=1&offset=0'),
    ]);
    if (generation !== this.generation) return;
    const items = navigation.status === 'fulfilled' && Array.isArray(navigation.value?.data?.items)
      ? navigation.value.data.items : [];
    const hidden = new Set(items.filter(item => item && item.visible === false).map(item => item.section));
    if (accounts.status !== 'fulfilled' || !Array.isArray(accounts.value?.data?.items) ||
      accounts.value.data.items.length === 0) hidden.add('isp-provider');
    this.hidden.set(hidden);
    this.loaded.set(true);
  }

  hasSection(section: string): boolean { return !this.hidden().has(section); }
}
