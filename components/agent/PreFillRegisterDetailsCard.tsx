import React, { useState, useEffect, useMemo } from 'react';
import { agentService } from '../../services/agent';
import { CertificateDetails } from '../../types';
import {
  ROMAN_NUMERALS,
  REGISTRAR_OPTIONS,
  buildCertificateNumber,
} from '../../utils/certificateDetailsUtils';
import { isTripleTalaq } from '../../utils/divorceUtils';
import { useDebounce } from '../../hooks/useDebounce';
import { useNotification } from '../../contexts/NotificationContext';
import Card from '../ui/Card';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Badge from '../ui/Badge';
import {
  BookOpen,
  AlertTriangle,
  CheckCircle2,
  Lock,
  Save,
  Loader2,
  Sparkles,
} from 'lucide-react';

interface PreFillRegisterDetailsCardProps {
  applicationType: 'marriage' | 'divorce';
  applicationId: string;
  actorId: string;
  actorName: string;
  verified?: boolean;
  initialCertificateDetails?: Partial<CertificateDetails> | null;
  initialRegistrationDate?: string;
  initialRegistrarName?: string;
  divorceType?: string;
  initialDivorceDate?: string;
  initialTalaqDate1?: string;
  initialTalaqDate2?: string;
  initialTalaqDate3?: string;
  onSaved?: (updated: any) => void;
  title?: string;
  subtitle?: string;
}

const PreFillRegisterDetailsCard: React.FC<PreFillRegisterDetailsCardProps> = ({
  applicationType,
  applicationId,
  actorId,
  actorName,
  verified = false,
  initialCertificateDetails,
  initialRegistrationDate,
  initialRegistrarName,
  divorceType,
  initialDivorceDate,
  initialTalaqDate1,
  initialTalaqDate2,
  initialTalaqDate3,
  onSaved,
  title = 'Register / Certificate Details (Pre-fill for Admin)',
  subtitle = 'Optional: Pre-fill Book, Volume, Serial & Page details. Only admin can finalize verification and issue the certificate.',
}) => {
  const { showToast } = useNotification();
  const [bookNumber, setBookNumber] = useState(initialCertificateDetails?.bookNumber || 'I');
  const [volumeNumber, setVolumeNumber] = useState(initialCertificateDetails?.volumeNumber || '');
  const [volumeLetter, setVolumeLetter] = useState(initialCertificateDetails?.volumeLetter || '');
  const [volumeYear, setVolumeYear] = useState(initialCertificateDetails?.volumeYear || '');
  const [serialNumber, setSerialNumber] = useState(initialCertificateDetails?.serialNumber || '');
  const [serialYear, setSerialYear] = useState(initialCertificateDetails?.serialYear || '');
  const [pageNumber, setPageNumber] = useState(initialCertificateDetails?.pageNumber || '');
  const [registrationDate, setRegistrationDate] = useState(initialRegistrationDate || '');
  const [registrarName, setRegistrarName] = useState(initialRegistrarName || 'minhajul_islam_khan');

  const isDivorce = applicationType === 'divorce';
  const isHusbandTalaq = isDivorce && isTripleTalaq(divorceType);

  const [divorceDate, setDivorceDate] = useState(initialDivorceDate || '');
  const [talaqDate1, setTalaqDate1] = useState(initialTalaqDate1 || initialDivorceDate || '');
  const [talaqDate2, setTalaqDate2] = useState(initialTalaqDate2 || '');
  const [talaqDate3, setTalaqDate3] = useState(initialTalaqDate3 || '');

  const [isSaving, setIsSaving] = useState(false);
  const [isCheckingDuplicate, setIsCheckingDuplicate] = useState(false);
  const [duplicateError, setDuplicateError] = useState<string | null>(null);
  const [isAvailable, setIsAvailable] = useState<boolean>(false);

  // Sync when props change after refresh
  useEffect(() => {
    setBookNumber(initialCertificateDetails?.bookNumber || 'I');
    setVolumeNumber(initialCertificateDetails?.volumeNumber || '');
    setVolumeLetter(initialCertificateDetails?.volumeLetter || '');
    setVolumeYear(initialCertificateDetails?.volumeYear || '');
    setSerialNumber(initialCertificateDetails?.serialNumber || '');
    setSerialYear(initialCertificateDetails?.serialYear || '');
    setPageNumber(initialCertificateDetails?.pageNumber || '');
    setRegistrationDate(initialRegistrationDate || '');
    setRegistrarName(initialRegistrarName || 'minhajul_islam_khan');
    setDivorceDate(initialDivorceDate || '');
    setTalaqDate1(initialTalaqDate1 || initialDivorceDate || '');
    setTalaqDate2(initialTalaqDate2 || '');
    setTalaqDate3(initialTalaqDate3 || '');
  }, [
    initialCertificateDetails,
    initialRegistrationDate,
    initialRegistrarName,
    initialDivorceDate,
    initialTalaqDate1,
    initialTalaqDate2,
    initialTalaqDate3,
  ]);

  const previewCertNumber = useMemo(
    () =>
      buildCertificateNumber({
        bookNumber,
        volumeNumber,
        volumeLetter,
        volumeYear,
        serialNumber,
        serialYear,
        pageNumber,
      }),
    [bookNumber, volumeNumber, volumeLetter, volumeYear, serialNumber, serialYear, pageNumber]
  );

  const debouncedCertNumber = useDebounce(previewCertNumber, 400);

  useEffect(() => {
    if (verified) return;
    if (!debouncedCertNumber) {
      setDuplicateError(null);
      setIsAvailable(false);
      return;
    }

    let cancelled = false;
    const check = async () => {
      setIsCheckingDuplicate(true);
      try {
        const res = await agentService.checkCertificateNumberAvailable(
          debouncedCertNumber,
          applicationId
        );
        if (cancelled) return;
        if (!res.available) {
          setDuplicateError(res.reason || `Certificate number ${debouncedCertNumber} already exists.`);
          setIsAvailable(false);
        } else {
          setDuplicateError(null);
          setIsAvailable(true);
        }
      } catch {
        if (!cancelled) {
          setDuplicateError(null);
          setIsAvailable(false);
        }
      } finally {
        if (!cancelled) setIsCheckingDuplicate(false);
      }
    };
    check();
    return () => {
      cancelled = true;
    };
  }, [debouncedCertNumber, applicationId, verified]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (verified) return;

    if (!previewCertNumber) {
      showToast('Please fill Book, Volume Number, Serial Number, and Page Number.', 'error');
      return;
    }
    if (duplicateError) {
      showToast(duplicateError, 'error');
      return;
    }

    setIsSaving(true);
    try {
      const updated = await agentService.savePreFilledCertificateDetails(
        applicationType,
        applicationId,
        {
          certificateDetails: {
            bookNumber,
            volumeNumber,
            volumeLetter,
            volumeYear,
            serialNumber,
            serialYear,
            pageNumber,
          },
          registrationDate,
          registrarName,
          ...(isHusbandTalaq
            ? { talaqDates: { talaqDate1, talaqDate2, talaqDate3 } }
            : isDivorce
            ? { divorceDate }
            : {}),
        },
        actorId,
        actorName
      );
      showToast('Register details saved! Application is now marked Ready to Verify for Admin.', 'success');
      if (onSaved) onSaved(updated);
    } catch (err: any) {
      showToast(err.message || 'Failed to save register details', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card className={`p-4 sm:p-6 ${verified ? 'bg-gray-50/80 border-gray-200' : 'bg-indigo-50/40 border-indigo-200'}`}>
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 mb-4 pb-3 border-b border-indigo-100">
        <div className="flex items-start gap-2.5">
          <div className={`p-2 rounded-lg shrink-0 ${verified ? 'bg-gray-200 text-gray-600' : 'bg-indigo-100 text-indigo-700'}`}>
            {verified ? <Lock size={18} /> : <BookOpen size={18} />}
          </div>
          <div>
            <h2 className="font-semibold text-sm sm:text-base text-gray-900">{title}</h2>
            <p className="text-xs text-gray-600 mt-0.5">
              {verified
                ? 'This application has been verified by Admin. Register details are locked.'
                : subtitle}
            </p>
          </div>
        </div>
        {verified ? (
          <Badge variant="success" className="shrink-0">
            Verified &amp; Locked
          </Badge>
        ) : previewCertNumber && !duplicateError && isAvailable ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
            <Sparkles size={12} />
            Ready to Verify
          </span>
        ) : null}
      </div>

      {/* Live Preview & Duplicate Check */}
      {previewCertNumber && (
        <div
          className={`mb-4 rounded-xl border p-3 ${
            duplicateError
              ? 'bg-rose-50 border-rose-300'
              : isAvailable && !verified
              ? 'bg-emerald-50 border-emerald-200'
              : 'bg-white border-indigo-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-gray-600">
              Certificate Number Preview
            </span>
            {!verified && (
              isCheckingDuplicate ? (
                <span className="inline-flex items-center gap-1 text-xs text-gray-500">
                  <Loader2 size={12} className="animate-spin" />
                  Checking...
                </span>
              ) : duplicateError ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700">
                  <AlertTriangle size={13} />
                  Duplicate Found
                </span>
              ) : isAvailable ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 size={13} />
                  Available
                </span>
              ) : null
            )}
          </div>
          <p className="font-mono text-sm sm:text-base font-bold text-gray-900 break-all">
            {previewCertNumber}
          </p>
          {duplicateError && (
            <p className="text-xs font-medium text-rose-700 mt-1.5 flex items-start gap-1.5">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" />
              <span>{duplicateError} You must edit these details before saving.</span>
            </p>
          )}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          {/* Book Number */}
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Book Number *</label>
            <select
              value={bookNumber}
              onChange={(e) => setBookNumber(e.target.value)}
              disabled={verified || isSaving}
              className="w-full px-3 py-2 text-xs sm:text-sm border border-gray-300 rounded-lg bg-white focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 disabled:bg-gray-100 disabled:cursor-not-allowed"
            >
              {ROMAN_NUMERALS.map((roman, idx) => (
                <option key={roman} value={roman}>
                  {roman} ({idx + 1})
                </option>
              ))}
            </select>
          </div>

          {/* Registration Date */}
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Registration Date</label>
            <Input
              type="date"
              value={registrationDate}
              onChange={(e) => setRegistrationDate(e.target.value)}
              disabled={verified || isSaving}
            />
          </div>

          {/* Registrar */}
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Registrar</label>
            <select
              value={registrarName}
              onChange={(e) => setRegistrarName(e.target.value)}
              disabled={verified || isSaving}
              className="w-full px-3 py-2 text-xs sm:text-sm border border-gray-300 rounded-lg bg-white focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 disabled:bg-gray-100 disabled:cursor-not-allowed"
            >
              {REGISTRAR_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Volume */}
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">Volume Details</label>
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <div>
              <Input
                value={volumeNumber}
                onChange={(e) => setVolumeNumber(e.target.value.toUpperCase())}
                placeholder="e.g. 1"
                disabled={verified || isSaving}
                className="text-center"
              />
              <p className="text-[10px] text-gray-500 mt-0.5 text-center">Volume No *</p>
            </div>
            <div>
              <Input
                value={volumeLetter}
                onChange={(e) => setVolumeLetter(e.target.value.toUpperCase())}
                placeholder="e.g. A"
                disabled={verified || isSaving}
                className="text-center"
              />
              <p className="text-[10px] text-gray-500 mt-0.5 text-center">Letter (Opt)</p>
            </div>
            <div>
              <Input
                value={volumeYear}
                onChange={(e) => setVolumeYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="e.g. 2026"
                disabled={verified || isSaving}
                className="text-center"
              />
              <p className="text-[10px] text-gray-500 mt-0.5 text-center">Year (Opt)</p>
            </div>
          </div>
        </div>

        {/* Serial & Page */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <div>
            <Input
              value={serialNumber}
              onChange={(e) => setSerialNumber(e.target.value.toUpperCase())}
              placeholder="e.g. 12"
              disabled={verified || isSaving}
              className="text-center"
            />
            <p className="text-[10px] text-gray-500 mt-0.5 text-center">Serial No *</p>
          </div>
          <div>
            <Input
              value={serialYear}
              onChange={(e) => setSerialYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="e.g. 2026"
              disabled={verified || isSaving}
              className="text-center"
            />
            <p className="text-[10px] text-gray-500 mt-0.5 text-center">Serial Year (Opt)</p>
          </div>
          <div>
            <Input
              value={pageNumber}
              onChange={(e) => setPageNumber(e.target.value)}
              placeholder="e.g. 45"
              disabled={verified || isSaving}
              className="text-center"
            />
            <p className="text-[10px] text-gray-500 mt-0.5 text-center">Page No *</p>
          </div>
        </div>

        {/* Divorce Date(s) */}
        {isDivorce && (
          isHusbandTalaq ? (
            <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-3">
              <p className="text-[11px] font-semibold text-amber-900 mb-2">
                Talaq Pronouncement Dates (Talaq by Husband - Register B)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] text-gray-700 mb-0.5">1st Talaq Date</label>
                  <Input type="date" value={talaqDate1} onChange={(e) => setTalaqDate1(e.target.value)} disabled={verified || isSaving} />
                </div>
                <div>
                  <label className="block text-[11px] text-gray-700 mb-0.5">2nd Talaq Date</label>
                  <Input type="date" value={talaqDate2} onChange={(e) => setTalaqDate2(e.target.value)} disabled={verified || isSaving} />
                </div>
                <div>
                  <label className="block text-[11px] text-gray-700 mb-0.5">3rd Talaq Date</label>
                  <Input type="date" value={talaqDate3} onChange={(e) => setTalaqDate3(e.target.value)} disabled={verified || isSaving} />
                </div>
              </div>
            </div>
          ) : (
            <div className="max-w-xs">
              <label className="block text-xs font-medium text-gray-700 mb-1">Date of Divorce</label>
              <Input type="date" value={divorceDate} onChange={(e) => setDivorceDate(e.target.value)} disabled={verified || isSaving} />
            </div>
          )
        )}

        {!verified && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-indigo-100">
            <p className="text-[11px] text-gray-500">
              Admin will review and finalize verification using these pre-filled details.
            </p>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isLoading={isSaving}
              disabled={isSaving || isCheckingDuplicate || !previewCertNumber || Boolean(duplicateError)}
              className="!bg-indigo-600 hover:!bg-indigo-700 !border-indigo-600 shrink-0"
            >
              <Save size={14} className="mr-1.5" />
              Save Register Details
            </Button>
          </div>
        )}
      </form>
    </Card>
  );
};

export default PreFillRegisterDetailsCard;
