import { GedDossier, GedPortalGrant, GedPortalUser, GedReviewItem, isOn } from './ged-manage';

export type GrantFlag = 'read' | 'write' | 'delete' | 'review';
export type GrantDraft = { read: boolean; write: boolean; delete: boolean; review: boolean };
/** Body of `PUT /ged/dossiers/:dossierUUID/grants/:portalUserUUID`: no revision creates, the grant revision changes. */
export type GrantBody = GrantDraft & { revision?: number };
export type ReviewDecision = 'approved' | 'rejected';
export type ReviewBody = { state: ReviewDecision; notes?: string; revision: number };

export const GRANT_FLAGS: readonly GrantFlag[] = ['read', 'write', 'delete', 'review'];

/** Checkbox state of a grant (all off without a grant): write, delete and review always carry read. */
export const grantDraft = (grant: GedPortalGrant | undefined): GrantDraft => {
  const write = isOn(grant?.CanWrite); const del = isOn(grant?.CanDelete); const review = isOn(grant?.CanReview);
  return { read: isOn(grant?.CanRead) || write || del || review, write, delete: del, review };
};

/** The draft after a checkbox change: turning on an action turns read on, turning read off turns every action off. */
export const setGrantFlag = (draft: GrantDraft, flag: GrantFlag, value: boolean): GrantDraft => {
  if (flag === 'read') return value ? { ...draft, read: true } : { read: false, write: false, delete: false, review: false };
  return { ...draft, [flag]: value, read: value ? true : draft.read };
};

/** Request body for a draft; the existing grant revision (if any) turns the create into a change. */
export const grantBody = (draft: GrantDraft, grant: GedPortalGrant | undefined): GrantBody => ({
  ...draft, ...(grant && grant.Revision !== undefined ? { revision: grant.Revision } : {}),
});

/** Review request body: notes are mandatory to reject (null when missing) and ignored when approving. */
export const reviewBody = (item: Pick<GedReviewItem, 'Revision'>, state: ReviewDecision, notes: string): ReviewBody | null => {
  const text = (notes ?? '').trim();
  if (state === 'rejected') return text ? { state, notes: text, revision: item.Revision } : null;
  return { state, revision: item.Revision };
};

export const customerUsers = (users: GedPortalUser[]): GedPortalUser[] => users.filter((u) => u.Role === 'CUSTOMER_USER' && isOn(u.Status));
export const fullAccessUsers = (users: GedPortalUser[]): GedPortalUser[] =>
  users.filter((u) => (u.Role === 'CUSTOMER_OWNER' || u.Role === 'CUSTOMER_ADMIN') && isOn(u.Status));

/** Folders the matrix lists: active ones only. */
export const matrixFolders = (folders: GedDossier[]): GedDossier[] => folders.filter((d) => Number(d.Status) === 1);

export const findGrant = (grants: GedPortalGrant[], dossierUUID: string, portalUserUUID: string): GedPortalGrant | undefined =>
  grants.find((g) => g.DossierUUID === dossierUUID && g.PortalUserUUID === portalUserUUID);

export const matrixCellKey = (dossierUUID: string, portalUserUUID: string): string => `${dossierUUID}:${portalUserUUID}`;

/** Whether the "Permissões" / "Aprovações" areas show for an account (flags from `GET /ged/accounts`). */
export const accessVisibility = (account: { CanManageUsers?: unknown; CanReview?: unknown }) => ({
  permissions: isOn(account.CanManageUsers), approvals: isOn(account.CanReview),
});
