import { describe, it, expect } from 'vitest';
import {
  buildCertificateNumber,
  hasPrefilledCertificateDetails,
  computeObjectDiffs,
  isAgentEditAuditAction,
} from '../utils/certificateDetailsUtils';

describe('certificateDetailsUtils', () => {
  describe('buildCertificateNumber', () => {
    it('builds full WBMSDBRW certificate number when required fields are present', () => {
      const num = buildCertificateNumber({
        bookNumber: 'iii',
        volumeNumber: '1',
        volumeLetter: 'a',
        volumeYear: '2026',
        serialNumber: '12',
        serialYear: '2026',
        pageNumber: '45',
      });
      expect(num).toBe('WBMSDBRWIII1A202612202645');
    });

    it('omits optional volumeLetter and years cleanly', () => {
      const num = buildCertificateNumber({
        bookNumber: 'I',
        volumeNumber: '2',
        serialNumber: '5',
        pageNumber: '10',
      });
      expect(num).toBe('WBMSDBRWI2510');
    });

    it('returns empty string if any required part is missing', () => {
      expect(buildCertificateNumber(null)).toBe('');
      expect(buildCertificateNumber({ bookNumber: 'I', volumeNumber: '1', serialNumber: '2' })).toBe('');
      expect(buildCertificateNumber({ bookNumber: '', volumeNumber: '1', serialNumber: '2', pageNumber: '3' })).toBe('');
    });
  });

  describe('hasPrefilledCertificateDetails', () => {
    it('returns true for unverified app with complete register details', () => {
      expect(
        hasPrefilledCertificateDetails({
          verified: false,
          certificateDetails: {
            bookNumber: 'II',
            volumeNumber: '3',
            serialNumber: '8',
            pageNumber: '19',
          },
        })
      ).toBe(true);
    });

    it('returns true for unverified app with WBMSDBRW certificate number', () => {
      expect(
        hasPrefilledCertificateDetails({
          verified: false,
          certificateNumber: 'WBMSDBRWII3819',
        })
      ).toBe(true);
    });

    it('returns false when already verified or missing details', () => {
      expect(
        hasPrefilledCertificateDetails({
          verified: true,
          certificateNumber: 'WBMSDBRWII3819',
        })
      ).toBe(false);
      expect(hasPrefilledCertificateDetails({ verified: false, certificateDetails: { bookNumber: 'I' } })).toBe(false);
      expect(hasPrefilledCertificateDetails(null)).toBe(false);
    });
  });

  describe('computeObjectDiffs', () => {
    it('returns only changed fields with normalized display values', () => {
      const diffs = computeObjectDiffs(
        { firstName: 'Rahim', lastName: 'Mia', fatherName: '' },
        { firstName: 'Rahim', lastName: 'Khan', fatherName: 'Karim' },
        'Groom',
        { firstName: 'First Name', lastName: 'Last Name', fatherName: "Father's Name" }
      );
      expect(diffs).toEqual([
        { field: 'Groom.lastName', label: 'Groom Last Name', from: 'Mia', to: 'Khan' },
        { field: 'Groom.fatherName', label: "Groom Father's Name", from: '—', to: 'Karim' },
      ]);
    });

    it('ignores whitespace-only differences', () => {
      const diffs = computeObjectDiffs(
        { firstName: '  Rahim ' },
        { firstName: 'Rahim' },
        'Bride',
        { firstName: 'First Name' }
      );
      expect(diffs).toEqual([]);
    });
  });

  describe('isAgentEditAuditAction', () => {
    it('matches all agent edit and pre-fill audit action names', () => {
      expect(isAgentEditAuditAction('agent_application_edited')).toBe(true);
      expect(isAgentEditAuditAction('agent_divorce_application_edited')).toBe(true);
      expect(isAgentEditAuditAction('agent_certificate_details_prefilled')).toBe(true);
      expect(isAgentEditAuditAction('agent_divorce_certificate_details_prefilled')).toBe(true);
      expect(isAgentEditAuditAction('admin_verified_application')).toBe(false);
    });
  });
});
