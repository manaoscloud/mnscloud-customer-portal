export type OauthConsentRequest = {
  clientName: string;
  redirectHost: string;
  scopes: string[];
  requestedScopes: string[];
  environmentUUID: string;
  customerUUID: string;
  tenantName: string | null;
  customerName: string | null;
  allowWrite?: boolean;
};

export type OauthConsentDecision = {
  request: string;
  approve: boolean;
  write: boolean;
};

export type OauthConsentDecisionResult = {
  redirectUrl: string;
};

export type OauthGrant = {
  uuid: string;
  clientName: string;
  clientUri: string | null;
  logoUri: string | null;
  scope: string;
  modules: string[] | null;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string;
};

export type OauthGrantPage = {
  items: OauthGrant[];
  total: number;
  limit: number;
  offset: number;
};

export type OauthGrantRevokeResult = {
  uuid: string;
  status: 'revoked';
};
