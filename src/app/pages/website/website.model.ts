export type WebsiteSite = {
  uuid: string;
  name: string;
  status: string;
  segment: string | null;
  defaultLocale: string | null;
  locales: string[];
  automaticDomain: string | null;
  customDomain: string | null;
  publishedVersion: number | null;
  publishedAt: string | null;
  hasUnpublishedChanges: boolean;
  revision: number;
  dnsState: string | null;
  canPublish: boolean;
  canReadLeads: boolean;
  canEdit: boolean;
};

export type WebsiteLead = {
  uuid: string;
  kind: string | null;
  name: string | null;
  email: string | null;
  phone: string | null;
  companyName: string | null;
  message: string | null;
  locale: string | null;
  status: string | null;
  createdAt: string;
};

export type WebsiteContentItem = { title: string; text: string };
export type WebsiteContentLink = { label?: string; href?: string };
export type WebsiteContentSection = {
  id: string;
  type: 'features' | 'text' | 'faq' | 'cta' | 'offers' | string;
  title: string;
  text: string;
  items?: WebsiteContentItem[];
};
export type WebsiteContentPage = { enabled: boolean; title: string; text: string };
export type WebsiteContentPromotion = {
  id: string;
  title: string;
  text: string;
  validFrom?: string;
  validUntil?: string;
};
export type WebsiteLocaleContent = {
  seo?: { title?: string; description?: string };
  hero?: { eyebrow?: string; title?: string; text?: string; primaryCta?: WebsiteContentLink; secondaryCta?: WebsiteContentLink };
  sections?: WebsiteContentSection[];
  footer?: { text?: string };
  legal?: { privacy?: string; terms?: string };
  locations?: { enabled: boolean; title: string; intro: string };
  pages?: Record<string, WebsiteContentPage>;
  promotions?: WebsiteContentPromotion[];
};
export type WebsiteContent = {
  version?: number;
  theme?: { primaryColor?: string; accentColor?: string; logoUrl?: string };
  contact?: { email?: string; phone?: string; whatsapp?: string; address?: string };
  social?: Array<{ network: 'instagram' | 'facebook' | 'linkedin' | 'youtube' | 'x' | 'tiktok' | 'whatsapp'; url: string }>;
  locales: Record<string, WebsiteLocaleContent>;
};
export type WebsiteContentResponse = {
  uuid: string;
  name: string;
  segment: string | null;
  defaultLocale: string | null;
  locales: string[];
  revision: number;
  status: string;
  content: WebsiteContent;
};
