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
