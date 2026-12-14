import { describe, expect, it } from 'vitest';
import {
  accessVisibility, customerUsers, findGrant, fullAccessUsers, grantBody, grantDraft, matrixCellKey, reviewBody, setGrantFlag,
} from './ged-access';
import { GedPortalGrant, GedPortalUser, folderFlag, gedErrorKey, reviewChip, writableFolders } from './ged-manage';
import { ApiError } from '../../services/api.service';

const grant = (over: Partial<GedPortalGrant> = {}): GedPortalGrant => ({
  GrantUUID: 'G', DossierUUID: 'D', DossierName: 'Pasta', PortalUserUUID: 'U', PortalUserName: 'Ana',
  CanRead: 1, CanWrite: 0, CanDelete: 0, CanReview: 0, Revision: 3, ...over,
});
const user = (Role: string, Status: number | boolean = 1): GedPortalUser => ({ PortalUserUUID: Role, Name: Role, Email: `${Role}@example.test`, Role, Status });
const off = { read: false, write: false, delete: false, review: false };

describe('grant flag mapping', () => {
  it('implies read when enabling an action and clears the actions when read is turned off', () => {
    expect(setGrantFlag(off, 'review', true)).toEqual({ read: true, write: false, delete: false, review: true });
    expect(setGrantFlag({ read: true, write: true, delete: true, review: true }, 'read', false)).toEqual(off);
    expect(setGrantFlag({ read: true, write: true, delete: false, review: false }, 'write', false)).toEqual({ read: true, write: false, delete: false, review: false });
  });
  it('normalizes API flags and no grant', () => {
    expect(grantDraft(undefined)).toEqual(off);
    expect(grantDraft(grant({ CanRead: 0, CanWrite: 1 }))).toEqual({ read: true, write: true, delete: false, review: false });
  });
  it('sends the grant revision only when a grant exists', () => {
    expect(grantBody({ ...off, read: true }, undefined)).toEqual({ read: true, write: false, delete: false, review: false });
    expect(grantBody({ ...off, read: true }, grant())).toEqual({ read: true, write: false, delete: false, review: false, revision: 3 });
  });
  it('finds a grant by folder and user', () => {
    expect(findGrant([grant()], 'D', 'U')).toBeDefined();
    expect(findGrant([grant()], 'D', 'X')).toBeUndefined();
    expect(matrixCellKey('D', 'U')).toBe('D:U');
  });
});

describe('matrix users', () => {
  it('lists active customer users for editing and owners/admins as full access', () => {
    const users = [user('CUSTOMER_OWNER'), user('CUSTOMER_ADMIN'), user('CUSTOMER_USER'), { ...user('CUSTOMER_USER'), PortalUserUUID: 'off', Status: 0 }];
    expect(customerUsers(users).map((u) => u.PortalUserUUID)).toEqual(['CUSTOMER_USER']);
    expect(fullAccessUsers(users)).toHaveLength(2);
  });
});

describe('review payload', () => {
  it('approves without notes and rejects only with notes', () => {
    expect(reviewBody({ Revision: 4 }, 'approved', '  ignored ')).toEqual({ state: 'approved', revision: 4 });
    expect(reviewBody({ Revision: 4 }, 'rejected', '   ')).toBeNull();
    expect(reviewBody({ Revision: 4 }, 'rejected', ' ilegível ')).toEqual({ state: 'rejected', notes: 'ilegível', revision: 4 });
  });
});

describe('visibility', () => {
  it('shows the areas only with the account flags', () => {
    expect(accessVisibility({ CanManageUsers: 1, CanReview: 0 })).toEqual({ permissions: true, approvals: false });
    expect(accessVisibility({})).toEqual({ permissions: false, approvals: false });
  });
  it('shows chips for pending and rejected documents only', () => {
    expect(reviewChip('pending')).toBe('pending');
    expect(reviewChip('rejected')).toBe('rejected');
    expect(reviewChip('approved')).toBeNull();
    expect(reviewChip('not-required')).toBeNull();
    expect(reviewChip(undefined)).toBeNull();
  });
  it('hides folder actions when the flag is 0 but keeps them when the API sends none', () => {
    expect(folderFlag(0)).toBe(false);
    expect(folderFlag(1)).toBe(true);
    expect(folderFlag(undefined)).toBe(true);
    const f = (DossierUUID: string, CanWrite?: number) => ({ DossierUUID, Name: DossierUUID, Status: 1, Revision: 1, IsInbox: 0, DocumentCount: 0, CanWrite });
    expect(writableFolders([f('a', 1), f('b', 0), f('c')]).map((d) => d.DossierUUID)).toEqual(['a', 'c']);
  });
});

describe('error keys', () => {
  it('translates the grant and review errors', () => {
    expect(gedErrorKey(new ApiError('x', 400, 'GED_GRANT_NOT_APPLICABLE')).key).toBe('ged.access.error.notApplicable');
    expect(gedErrorKey(new ApiError('x', 409, 'GED_REVIEW_OWN_DOCUMENT')).key).toBe('ged.review.error.own');
    expect(gedErrorKey(new ApiError('x', 409, 'GED_REVIEW_STATE_CONFLICT')).key).toBe('ged.review.error.state');
  });
});
