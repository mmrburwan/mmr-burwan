/**
 * Helpers for 30-day Trash (soft delete) retention on applications and divorce applications.
 */

export const TRASH_RETENTION_DAYS = 30;
export const TRASH_SETUP_ERROR_MESSAGE =
  'Trash feature requires database setup. Please run supabase/trash_applications.sql in your Supabase SQL Editor.';

export const isDeletedAtMissingError = (error: any): boolean => {
  if (!error) return false;
  const code = String(error.code || '');
  const message = String(error.message || '').toLowerCase();
  return (
    (code === '42703' || code === 'PGRST204' || message.includes('does not exist') || message.includes('schema cache')) &&
    message.includes('deleted_at')
  );
};

export const getTrashDaysRemaining = (deletedAt?: string | null): number => {
  if (!deletedAt) return TRASH_RETENTION_DAYS;
  const deletedTime = new Date(deletedAt).getTime();
  if (Number.isNaN(deletedTime)) return TRASH_RETENTION_DAYS;
  const msPerDay = 1000 * 60 * 60 * 24;
  const expiresAt = deletedTime + TRASH_RETENTION_DAYS * msPerDay;
  return Math.max(0, Math.ceil((expiresAt - Date.now()) / msPerDay));
};

export const isTrashExpired = (deletedAt?: string | null): boolean => {
  if (!deletedAt) return false;
  const deletedTime = new Date(deletedAt).getTime();
  if (Number.isNaN(deletedTime)) return false;
  const msPerDay = 1000 * 60 * 60 * 24;
  return Date.now() - deletedTime >= TRASH_RETENTION_DAYS * msPerDay;
};
