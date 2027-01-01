import { ApiError } from '../../services/api.service';
import type { PortalLanguage } from '../../core/i18n/portal-i18n.service';

export interface HelpArticle {
  slug: string;
  locale: PortalLanguage | string;
  title: string;
  body: string;
  audience: string | null;
  module: string | null;
  updatedAt: string | null;
}

function readString(record: Record<string, unknown>, keys: readonly string[]): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed.length > 0) return trimmed;
    }
  }
  return null;
}

function readRawText(record: Record<string, unknown>, keys: readonly string[]): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim().length > 0) {
      return value;
    }
  }
  return null;
}

export function normalizeHelpArticle(
  raw: unknown,
  fallbackSlug = '',
  fallbackLocale = 'pt-BR',
): HelpArticle | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const record = raw as Record<string, unknown>;
  const title = readString(record, ['title', 'SkaTitle']);
  const body = readRawText(record, ['body', 'SkaBody']);
  if (!title || !body) {
    return null;
  }

  return {
    slug: readString(record, ['slug', 'SkaSlug']) ?? fallbackSlug,
    locale: readString(record, ['locale', 'SkaLocale']) ?? fallbackLocale,
    title,
    body,
    audience: readString(record, ['audience', 'SkaAudience']),
    module: readString(record, ['module', 'SkaModule']),
    updatedAt: readString(record, ['updatedAt', 'dateUpdated', 'SkaDateUpdated', 'dateCreated', 'SkaDateCreated']),
  };
}

export function mapHelpErrorKey(error: unknown, fallbackKey = 'help.error'): string {
  if (error instanceof ApiError) {
    if (error.status === 404) return 'help.notFound';
    if (error.status === 403) return 'help.unavailable';
  }
  return fallbackKey;
}
