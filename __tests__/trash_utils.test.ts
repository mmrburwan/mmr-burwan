import { describe, it, expect } from 'vitest';
import {
  TRASH_RETENTION_DAYS,
  isDeletedAtMissingError,
  getTrashDaysRemaining,
  isTrashExpired,
} from '../utils/trashUtils';
import { applicationService } from '../services/application';
import { divorceApplicationService } from '../services/divorceApplication';

describe('Trash Utils & Soft-Delete Mapping', () => {
  it('uses a 30-day retention window', () => {
    expect(TRASH_RETENTION_DAYS).toBe(30);
  });

  it('detects missing deleted_at column errors accurately', () => {
    expect(
      isDeletedAtMissingError({
        code: '42703',
        message: 'column applications.deleted_at does not exist',
      })
    ).toBe(true);

    expect(
      isDeletedAtMissingError({
        code: 'PGRST204',
        message: "Could not find the 'deleted_at' column of 'applications' in the schema cache",
      })
    ).toBe(true);

    expect(
      isDeletedAtMissingError({
        code: '42703',
        message: 'column applications.other_col does not exist',
      })
    ).toBe(false);

    expect(isDeletedAtMissingError(null)).toBe(false);
  });

  it('calculates remaining days and expiration correctly', () => {
    const now = Date.now();
    const fiveDaysAgo = new Date(now - 5 * 24 * 60 * 60 * 1000).toISOString();
    const twentyNineDaysAgo = new Date(now - 29 * 24 * 60 * 60 * 1000).toISOString();
    const thirtyOneDaysAgo = new Date(now - 31 * 24 * 60 * 60 * 1000).toISOString();

    expect(getTrashDaysRemaining(fiveDaysAgo)).toBe(25);
    expect(isTrashExpired(fiveDaysAgo)).toBe(false);

    expect(getTrashDaysRemaining(twentyNineDaysAgo)).toBe(1);
    expect(isTrashExpired(twentyNineDaysAgo)).toBe(false);

    expect(getTrashDaysRemaining(thirtyOneDaysAgo)).toBe(0);
    expect(isTrashExpired(thirtyOneDaysAgo)).toBe(true);
  });

  it('maps deleted_at metadata on marriage and divorce applications', () => {
    const ts = '2026-12-20T10:00:00.000Z';
    const marriageApp = applicationService.mapApplication({
      id: 'm-1',
      user_id: 'u-1',
      status: 'submitted',
      deleted_at: ts,
      deleted_by: 'admin-1',
      deleted_by_name: 'Admin User',
      documents: [],
    });

    expect(marriageApp.deletedAt).toBe(ts);
    expect(marriageApp.deletedBy).toBe('admin-1');
    expect(marriageApp.deletedByName).toBe('Admin User');

    const divorceApp = divorceApplicationService.mapDivorceApplication({
      id: 'd-1',
      user_id: 'u-2',
      status: 'draft',
      deleted_at: ts,
      deleted_by: 'admin-2',
      deleted_by_name: 'Admin Two',
      documents: [],
    });

    expect(divorceApp.deletedAt).toBe(ts);
    expect(divorceApp.deletedBy).toBe('admin-2');
    expect(divorceApp.deletedByName).toBe('Admin Two');
  });
});
