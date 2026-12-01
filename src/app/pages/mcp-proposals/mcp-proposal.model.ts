export type McpProposalStatus =
  | 'proposed'
  | 'executing'
  | 'executed'
  | 'failed'
  | 'unknown'
  | 'rejected'
  | 'expired';

export type McpProposal = {
  uuid: string;
  summary: string | null;
  targetLabel: string | null;
  operation: string;
  method: string;
  path: string;
  body: unknown;
  level?: string | null;
  status: McpProposalStatus | (string & {});
  expiresAt: string;
  decidedAt?: string | null;
  executedAt?: string | null;
  resultCode?: number | null;
  resultMessage?: string | null;
};

export type McpProposalDecisionResult = Partial<McpProposal> & {
  status?: McpProposalStatus | (string & {});
  resultCode?: number | null;
  resultMessage?: string | null;
};
