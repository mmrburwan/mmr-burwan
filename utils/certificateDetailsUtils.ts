import { CertificateDetails } from '../types';

export const ROMAN_NUMERALS = [
  'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X',
  'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX',
] as const;

export const REGISTRAR_OPTIONS = [
  { value: 'minhajul_islam_khan', label: 'Minhajul Islam Khan' },
  { value: 'md_ismail_khan', label: 'MD Ismail Khan' },
] as const;

export const buildCertificateNumber = (details?: Partial<CertificateDetails> | null): string => {
  if (!details) return '';
  const {
    bookNumber,
    volumeNumber,
    volumeLetter,
    volumeYear,
    serialNumber,
    serialYear,
    pageNumber,
  } = details;

  if (!bookNumber || !volumeNumber || !serialNumber || !pageNumber) {
    return '';
  }

  return [
    'WBMSDBRW',
    String(bookNumber).trim().toUpperCase(),
    String(volumeNumber).trim().toUpperCase(),
    volumeLetter ? String(volumeLetter).trim().toUpperCase() : '',
    volumeYear ? String(volumeYear).trim() : '',
    String(serialNumber).trim().toUpperCase(),
    serialYear ? String(serialYear).trim() : '',
    String(pageNumber).trim(),
  ]
    .filter(Boolean)
    .join('')
    .toUpperCase();
};

export const hasPrefilledCertificateDetails = (app?: {
  verified?: boolean;
  certificateDetails?: Partial<CertificateDetails> | null;
  certificateNumber?: string | null;
} | null): boolean => {
  if (!app || app.verified) return false;
  const cd = app.certificateDetails;
  if (cd && cd.bookNumber && cd.volumeNumber && cd.serialNumber && cd.pageNumber) {
    return true;
  }
  return Boolean(app.certificateNumber && app.certificateNumber.startsWith('WBMSDBRW'));
};

export interface FieldChangeEntry {
  field: string;
  label: string;
  from: string;
  to: string;
}

const normalizeDisplayValue = (value: any): string => {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return String(value).trim() || '—';
};

/**
 * Computes field-level changes between two flat or nested objects for audit trails.
 */
export const computeObjectDiffs = (
  previous: Record<string, any> | null | undefined,
  next: Record<string, any> | null | undefined,
  sectionLabel: string,
  fieldLabels: Record<string, string>
): FieldChangeEntry[] => {
  const prevObj = previous || {};
  const nextObj = next || {};
  const keys = Object.keys(fieldLabels);
  const changes: FieldChangeEntry[] = [];

  for (const key of keys) {
    const prevVal = prevObj[key];
    const nextVal = nextObj[key];
    const normPrev = prevVal === null || prevVal === undefined ? '' : String(prevVal).trim();
    const normNext = nextVal === null || nextVal === undefined ? '' : String(nextVal).trim();
    if (normPrev !== normNext) {
      changes.push({
        field: `${sectionLabel}.${key}`,
        label: `${sectionLabel} ${fieldLabels[key]}`,
        from: normalizeDisplayValue(normPrev),
        to: normalizeDisplayValue(normNext),
      });
    }
  }

  return changes;
};

export const AGENT_EDIT_AUDIT_ACTIONS = [
  'agent_application_edited',
  'agent_divorce_application_edited',
  'agent_certificate_details_prefilled',
  'agent_divorce_certificate_details_prefilled',
] as const;

export const isAgentEditAuditAction = (action: string): boolean =>
  (AGENT_EDIT_AUDIT_ACTIONS as readonly string[]).includes(action);
