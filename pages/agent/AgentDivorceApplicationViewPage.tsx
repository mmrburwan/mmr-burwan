import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useNotification } from '../../contexts/NotificationContext';
import { divorceApplicationService } from '../../services/divorceApplication';
import { divorceCertificateService } from '../../services/divorceCertificates';
import { documentService } from '../../services/documents';
import { agentService } from '../../services/agent';
import { DivorceApplication, DivorceCertificate, Document } from '../../types';
import { supabase } from '../../lib/supabase';
import { isTripleTalaq, formatDivorceTypeDisplay, DIVORCE_TYPES } from '../../utils/divorceUtils';
import { hasPrefilledCertificateDetails } from '../../utils/certificateDetailsUtils';
import { viewDivorceCertificate, downloadDivorceCertificate } from '../../utils/divorceCertificateGenerator';
import { safeFormatDate } from '../../utils/dateUtils';
import { formatAadhaar, handleAadhaarInput } from '../../utils/formatUtils';
import { downloadFileFromUrl } from '../../utils/download';
import PreFillRegisterDetailsCard from '../../components/agent/PreFillRegisterDetailsCard';
import StateDistrictSelector from '../../components/StateDistrictSelector';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Input from '../../components/ui/Input';
import LoadingSpinner from '../../components/ui/LoadingSpinner';
import {
  ArrowLeft,
  FileX,
  FileText,
  Eye,
  Download,
  Upload,
  Lock,
  Edit2,
  Save,
  X,
  User,
  MapPin,
  Calendar,
  ExternalLink,
  AlertCircle,
  MessageSquare,
  Sparkles,
} from 'lucide-react';

const AgentDivorceApplicationViewPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useNotification();

  const [application, setApplication] = useState<DivorceApplication | null>(null);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [certificate, setCertificate] = useState<DivorceCertificate | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const [isEditing, setIsEditing] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editForm, setEditForm] = useState<any>({});

  const [previewDocument, setPreviewDocument] = useState<Document | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [reuploadingDoc, setReuploadingDoc] = useState<string | null>(null);
  const reuploadFileInputsRef = useRef<Map<string, HTMLInputElement>>(new Map());

  const loadData = async (appId: string) => {
    setIsLoading(true);
    try {
      const app = await divorceApplicationService.getDivorceApplicationById(appId);
      if (!app) {
        showToast('Divorce application not found', 'error');
        navigate('/agent/clients?tab=divorce');
        return;
      }

      if (user && app.agentId && app.agentId !== user.id && user.role !== 'admin') {
        showToast('Unauthorized to view this divorce application', 'error');
        navigate('/agent/clients?tab=divorce');
        return;
      }

      setApplication(app);
      const docs = await documentService.getDivorceDocuments(appId);
      setDocuments(docs);

      try {
        const cert = await divorceCertificateService.getDivorceCertificateByApplicationId(appId);
        setCertificate(cert);
      } catch {
        setCertificate(null);
      }
    } catch (err) {
      console.error('Failed to load divorce application:', err);
      showToast('Failed to load divorce application details', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (id) loadData(id);
  }, [id, user]);

  useEffect(() => {
    if (!id) return;
    const channel = supabase
      .channel(`agent-divorce-${id}-realtime`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'divorce_certificates', filter: `divorce_application_id=eq.${id}` }, () => loadData(id))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'divorce_applications', filter: `id=eq.${id}` }, () => loadData(id))
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [id]);

  const handleStartEdit = () => {
    if (!application || application.verified) return;
    setEditForm({
      userDetails: { ...(application.userDetails || {}) },
      partnerForm: { ...(application.partnerForm || {}) },
      userAddress: { ...(application.userAddress || {}) },
      userCurrentAddress: { ...(application.userCurrentAddress || {}) },
      partnerAddress: { ...(application.partnerAddress || {}) },
      partnerCurrentAddress: { ...(application.partnerCurrentAddress || {}) },
      divorceType: formatDivorceTypeDisplay(application.divorceType),
      divorceDate: application.divorceDate || '',
      divorceReason: application.divorceReason || '',
      marriageCertificateNumber: application.marriageCertificateNumber || '',
      talaqDate1: (application.certificateDetails as any)?.talaqDate1 || application.talaqDate1 || (application.declarations as any)?.talaqDate1 || application.divorceDate || '',
      talaqDate2: (application.certificateDetails as any)?.talaqDate2 || application.talaqDate2 || (application.declarations as any)?.talaqDate2 || '',
      talaqDate3: (application.certificateDetails as any)?.talaqDate3 || application.talaqDate3 || (application.declarations as any)?.talaqDate3 || '',
    });
    setIsEditing(true);
  };

  const handleSaveEdit = async () => {
    if (!application || !user) return;
    setIsSavingEdit(true);
    try {
      const updated = await agentService.updateDivorceApplicationDetails(
        application.id,
        {
          userDetails: editForm.userDetails,
          partnerForm: editForm.partnerForm,
          userAddress: editForm.userAddress,
          userCurrentAddress: editForm.userCurrentAddress,
          partnerAddress: editForm.partnerAddress,
          partnerCurrentAddress: editForm.partnerCurrentAddress,
          divorceType: editForm.divorceType,
          divorceDate: isTripleTalaq(editForm.divorceType)
            ? (editForm.talaqDate3 || editForm.talaqDate1 || editForm.divorceDate)
            : editForm.divorceDate,
          divorceReason: editForm.divorceReason,
          marriageCertificateNumber: editForm.marriageCertificateNumber,
          talaqDate1: editForm.talaqDate1,
          talaqDate2: editForm.talaqDate2,
          talaqDate3: editForm.talaqDate3,
        },
        user.id,
        user.name || user.email || 'Agent'
      );
      setApplication(updated);
      setIsEditing(false);
      showToast('Divorce application updated and logged for admin review', 'success');
    } catch (err: any) {
      showToast(err.message || 'Failed to update divorce application', 'error');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handlePreview = async (doc: Document) => {
    setPreviewDocument(doc);
    setIsLoadingPreview(true);
    setPreviewUrl(null);
    try {
      const url = await documentService.getDivorceSignedUrl(doc.id);
      setPreviewUrl(url);
    } catch {
      setPreviewUrl(doc.url);
    } finally {
      setIsLoadingPreview(false);
    }
  };

  const handleReupload = async (documentId: string, file: File) => {
    if (!application) return;
    if (file.size > 250 * 1024) {
      showToast('File size exceeds 250KB limit.', 'error');
      return;
    }
    setReuploadingDoc(documentId);
    try {
      const target = documents.find((d) => d.id === documentId);
      await documentService.uploadDivorceDocument(
        application.id,
        file,
        target?.type || 'aadhaar',
        target?.belongsTo || 'user',
        documentId
      );
      const updatedDocs = await documentService.getDivorceDocuments(application.id);
      setDocuments(updatedDocs);
      showToast('Document re-uploaded successfully', 'success');
    } catch (err: any) {
      showToast(err.message || 'Failed to re-upload document', 'error');
    } finally {
      setReuploadingDoc(null);
    }
  };

  const isCertDownloadable = certificate !== null && certificate !== undefined
    ? Boolean(certificate.canDownload)
    : Boolean((application?.certificateDetails as any)?.canDownload);

  const handleViewCert = async () => {
    if (!application) return;
    const liveCert = await divorceCertificateService.getDivorceCertificateByApplicationId(application.id);
    const allowed = liveCert !== null && liveCert !== undefined
      ? Boolean(liveCert.canDownload)
      : Boolean((application.certificateDetails as any)?.canDownload);
    if (!allowed) {
      showToast('Divorce certificate download is currently locked by administrator', 'error');
      if (liveCert) setCertificate(liveCert);
      return;
    }
    await viewDivorceCertificate(application);
  };

  const handleDownloadCert = async () => {
    if (!application) return;
    const liveCert = await divorceCertificateService.getDivorceCertificateByApplicationId(application.id);
    const allowed = liveCert !== null && liveCert !== undefined
      ? Boolean(liveCert.canDownload)
      : Boolean((application.certificateDetails as any)?.canDownload);
    if (!allowed) {
      showToast('Divorce certificate download is currently locked by administrator', 'error');
      if (liveCert) setCertificate(liveCert);
      return;
    }
    await downloadDivorceCertificate(application);
    showToast('Divorce certificate downloaded', 'success');
  };

  const formatAddress = (address: any): string => {
    if (!address) return 'N/A';
    const parts = [];
    if (address.villageStreet || address.street) parts.push(`Vill: ${address.villageStreet || address.street}`);
    if (address.postOffice) parts.push(`P.O: ${address.postOffice}`);
    if (address.policeStation) parts.push(`P.S: ${address.policeStation}`);
    if (address.district || address.city) parts.push(`Dist: ${address.district || address.city}`);
    if (address.state) parts.push(address.state);
    if (address.zipCode) parts.push(`PIN: ${address.zipCode}`);
    return parts.length > 0 ? parts.join(', ') : 'N/A';
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <LoadingSpinner />
      </div>
    );
  }

  if (!application) return null;

  const userDetails: any = application.userDetails || {};
  const partnerForm: any = application.partnerForm || {};
  const isReady = hasPrefilledCertificateDetails(application);
  const remindRegister = searchParams.get('remindRegister') === '1';

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-6">
      {/* Header */}
      <div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate('/agent/clients?tab=divorce')}
          className="mb-3 text-xs sm:text-sm"
        >
          <ArrowLeft size={16} className="mr-1.5" />
          Back to Divorce Applications
        </Button>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 bg-white p-4 sm:p-5 rounded-2xl border border-gray-200 border-l-2 border-l-gray-900 shadow-xs">
          <div>
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <FileX size={20} className="text-rose-600" />
              <h1 className="font-serif text-xl sm:text-2xl lg:text-3xl font-bold text-gray-900">
                Divorce Application Details
              </h1>
              <Badge variant={application.verified ? 'success' : 'info'}>
                {application.verified ? 'Verified' : application.status}
              </Badge>
              {isReady && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <Sparkles size={12} />
                  Ready to Verify
                </span>
              )}
            </div>
            <p className="text-xs text-gray-500">
              ID: <span className="font-mono text-gray-700">{application.id}</span>
              {application.proxyUserEmail && (
                <> • Client: <span className="font-medium text-gray-700">{application.proxyUserEmail}</span></>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {application.status === 'draft' && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => navigate(`/agent/create-application?type=divorce&resume=${application.id}`)}
              >
                Resume Draft
              </Button>
            )}

            {!application.verified ? (
              !isEditing ? (
                <Button variant="outline" size="sm" onClick={handleStartEdit}>
                  <Edit2 size={15} className="mr-1.5" />
                  Edit Details
                </Button>
              ) : (
                <>
                  <Button variant="primary" size="sm" onClick={handleSaveEdit} isLoading={isSavingEdit}>
                    <Save size={15} className="mr-1.5" />
                    Save Changes
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setIsEditing(false)} disabled={isSavingEdit}>
                    <X size={15} className="mr-1.5" />
                    Cancel
                  </Button>
                </>
              )
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-gray-600 bg-gray-100 border border-gray-200">
                <Lock size={13} />
                Locked (Verified)
              </span>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/agent/messages')}
              className="text-gold-800 border-gold-200 hover:bg-gold-50"
            >
              <MessageSquare size={15} className="mr-1.5" />
              Message Admin
            </Button>

            {isCertDownloadable ? (
              <>
                <Button variant="outline" size="sm" onClick={handleViewCert} className="text-blue-600 border-blue-200">
                  <FileText size={15} className="mr-1.5" />
                  View Cert
                </Button>
                <Button variant="primary" size="sm" onClick={handleDownloadCert} className="bg-gold-600 hover:bg-gold-700 text-white">
                  <Download size={15} className="mr-1.5" />
                  Download PDF
                </Button>
              </>
            ) : application.verified ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200">
                <Lock size={13} className="text-amber-600" />
                Certificate Locked by Admin
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {/* Optional Register Pre-fill Reminder */}
      {!application.verified && !isReady && (
        <div className={`rounded-xl border p-3.5 text-xs sm:text-sm flex items-start gap-2.5 ${remindRegister ? 'bg-amber-50 border-amber-300 text-amber-900' : 'bg-blue-50/70 border-blue-200 text-blue-900'}`}>
          <AlertCircle size={18} className={`${remindRegister ? 'text-amber-600' : 'text-blue-600'} shrink-0 mt-0.5`} />
          <div>
            <p className="font-semibold">
              Reminder: Pre-fill Register / Certificate Details (Optional)
            </p>
            <p className="text-xs mt-0.5">
              You can enter the Book, Volume, Serial &amp; Page numbers below so Admin can directly verify this divorce certificate. Only Admin can finalize verification.
            </p>
          </div>
        </div>
      )}

      {/* Pre-fill Register Details Card */}
      {user && (
        <PreFillRegisterDetailsCard
          applicationType="divorce"
          applicationId={application.id}
          actorId={user.id}
          actorName={user.name || user.email || 'Agent'}
          verified={Boolean(application.verified)}
          initialCertificateDetails={application.certificateDetails}
          initialRegistrationDate={application.registrationDate}
          initialRegistrarName={application.registrarName}
          divorceType={application.divorceType}
          initialDivorceDate={application.divorceDate}
          initialTalaqDate1={(application.certificateDetails as any)?.talaqDate1 || application.talaqDate1 || (application.declarations as any)?.talaqDate1}
          initialTalaqDate2={(application.certificateDetails as any)?.talaqDate2 || application.talaqDate2 || (application.declarations as any)?.talaqDate2}
          initialTalaqDate3={(application.certificateDetails as any)?.talaqDate3 || application.talaqDate3 || (application.declarations as any)?.talaqDate3}
          onSaved={(updated) => setApplication(updated)}
        />
      )}

      {/* Divorce Particulars */}
      <Card className="p-4 sm:p-6 bg-rose-50/30 border-rose-100">
        <div className="flex items-center gap-2 mb-3">
          <Calendar size={18} className="text-rose-700" />
          <h2 className="font-semibold text-sm sm:text-base text-gray-900">Divorce Particulars</h2>
        </div>

        {!isEditing ? (
          <div className="space-y-2 text-xs sm:text-sm">
            <div>
              <span className="text-gray-500">Type of Divorce: </span>
              <span className="font-bold text-rose-800 uppercase">{formatDivorceTypeDisplay(application.divorceType)}</span>
            </div>
            {isTripleTalaq(application.divorceType) ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div>
                  <span className="text-gray-500 block text-xs">Date of 1st Talaq</span>
                  <span className="font-semibold">
                    {((application.certificateDetails as any)?.talaqDate1 || application.talaqDate1 || (application.declarations as any)?.talaqDate1)
                      ? safeFormatDate((application.certificateDetails as any)?.talaqDate1 || application.talaqDate1 || (application.declarations as any)?.talaqDate1, 'dd-MM-yyyy')
                      : 'N/A'}
                  </span>
                </div>
                <div>
                  <span className="text-gray-500 block text-xs">Date of 2nd Talaq</span>
                  <span className="font-semibold">
                    {((application.certificateDetails as any)?.talaqDate2 || application.talaqDate2 || (application.declarations as any)?.talaqDate2)
                      ? safeFormatDate((application.certificateDetails as any)?.talaqDate2 || application.talaqDate2 || (application.declarations as any)?.talaqDate2, 'dd-MM-yyyy')
                      : 'N/A'}
                  </span>
                </div>
                <div>
                  <span className="text-gray-500 block text-xs">Date of 3rd Talaq</span>
                  <span className="font-semibold">
                    {((application.certificateDetails as any)?.talaqDate3 || application.talaqDate3 || (application.declarations as any)?.talaqDate3)
                      ? safeFormatDate((application.certificateDetails as any)?.talaqDate3 || application.talaqDate3 || (application.declarations as any)?.talaqDate3, 'dd-MM-yyyy')
                      : 'N/A'}
                  </span>
                </div>
              </div>
            ) : (
              <div>
                <span className="text-gray-500">Date of Divorce: </span>
                <span className="font-semibold">{application.divorceDate ? safeFormatDate(application.divorceDate, 'dd-MM-yyyy') : 'N/A'}</span>
              </div>
            )}
            {application.marriageCertificateNumber && (
              <div>
                <span className="text-gray-500">Marriage Certificate Ref: </span>
                <span className="font-mono font-medium">{application.marriageCertificateNumber}</span>
              </div>
            )}
            {application.divorceReason && (
              <div>
                <span className="text-gray-500">Reason: </span>
                <span className="text-gray-800">{application.divorceReason}</span>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Type of Divorce</label>
                <select
                  value={editForm.divorceType}
                  onChange={(e) => setEditForm({ ...editForm, divorceType: e.target.value })}
                  className="w-full px-3 py-2 text-xs sm:text-sm border border-gray-300 rounded-lg bg-white"
                >
                  {DIVORCE_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Marriage Certificate Ref</label>
                <Input
                  value={editForm.marriageCertificateNumber || ''}
                  onChange={(e) => setEditForm({ ...editForm, marriageCertificateNumber: e.target.value })}
                />
              </div>
            </div>

            {isTripleTalaq(editForm.divorceType) ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-amber-50/70 border border-amber-200 rounded-lg p-3">
                <Input label="1st Talaq Date" type="date" value={editForm.talaqDate1 || ''} onChange={(e) => setEditForm({ ...editForm, talaqDate1: e.target.value })} />
                <Input label="2nd Talaq Date" type="date" value={editForm.talaqDate2 || ''} onChange={(e) => setEditForm({ ...editForm, talaqDate2: e.target.value })} />
                <Input label="3rd Talaq Date" type="date" value={editForm.talaqDate3 || ''} onChange={(e) => setEditForm({ ...editForm, talaqDate3: e.target.value })} />
              </div>
            ) : (
              <div className="max-w-xs">
                <Input label="Date of Divorce" type="date" value={editForm.divorceDate || ''} onChange={(e) => setEditForm({ ...editForm, divorceDate: e.target.value })} />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Divorce Reason / Notes</label>
              <textarea
                value={editForm.divorceReason || ''}
                onChange={(e) => setEditForm({ ...editForm, divorceReason: e.target.value })}
                className="w-full px-3 py-2 text-xs sm:text-sm border border-gray-300 rounded-lg"
                rows={2}
              />
            </div>
          </div>
        )}
      </Card>

      {/* Husband & Wife Details */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Husband */}
        <Card className="p-4 sm:p-6">
          <div className="flex items-center gap-2 mb-4 pb-2 border-b border-gray-100">
            <User size={18} className="text-gray-700" />
            <h2 className="font-semibold text-sm sm:text-base text-gray-900">Husband Details</h2>
          </div>
          {!isEditing ? (
            <div className="space-y-3 text-xs sm:text-sm">
              <div><span className="text-gray-500 text-xs block">Full Name</span><span className="font-medium">{userDetails.firstName || '-'} {userDetails.lastName || ''}</span></div>
              <div><span className="text-gray-500 text-xs block">Father&apos;s Name</span><span className="font-medium">{userDetails.fatherName || '-'}</span></div>
              <div className="grid grid-cols-2 gap-2">
                <div><span className="text-gray-500 text-xs block">DOB</span><span className="font-medium">{userDetails.dateOfBirth ? safeFormatDate(userDetails.dateOfBirth, 'dd-MM-yyyy') : '-'}</span></div>
                <div><span className="text-gray-500 text-xs block">Aadhaar</span><span className="font-mono font-medium">{userDetails.aadhaarNumber ? formatAadhaar(userDetails.aadhaarNumber) : '-'}</span></div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div><span className="text-gray-500 text-xs block">Mobile</span><span className="font-medium">{userDetails.mobileNumber || '-'}</span></div>
                <div><span className="text-gray-500 text-xs block">Voter/Roll</span><span className="font-mono font-medium">{userDetails.voterOrRollNo || '-'}</span></div>
              </div>
              <div className="pt-2 border-t border-gray-100">
                <div className="flex items-center gap-1 text-gray-700 font-medium mb-1"><MapPin size={13} /> Permanent Address</div>
                <p className="text-gray-600 text-xs">{formatAddress(application.userAddress)}</p>
              </div>
              <div>
                <div className="flex items-center gap-1 text-gray-700 font-medium mb-1"><MapPin size={13} /> Present Address</div>
                <p className="text-gray-600 text-xs">{formatAddress(application.userCurrentAddress)}</p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <Input label="First Name" value={editForm.userDetails?.firstName || ''} onChange={(e) => setEditForm({ ...editForm, userDetails: { ...editForm.userDetails, firstName: e.target.value } })} />
                <Input label="Last Name" value={editForm.userDetails?.lastName || ''} onChange={(e) => setEditForm({ ...editForm, userDetails: { ...editForm.userDetails, lastName: e.target.value } })} />
              </div>
              <Input label="Father's Name" value={editForm.userDetails?.fatherName || ''} onChange={(e) => setEditForm({ ...editForm, userDetails: { ...editForm.userDetails, fatherName: e.target.value } })} />
              <div className="grid grid-cols-2 gap-2">
                <Input label="DOB" type="date" value={editForm.userDetails?.dateOfBirth || ''} onChange={(e) => setEditForm({ ...editForm, userDetails: { ...editForm.userDetails, dateOfBirth: e.target.value } })} />
                <Input label="Aadhaar" value={editForm.userDetails?.aadhaarNumber ? formatAadhaar(editForm.userDetails.aadhaarNumber) : ''} onChange={(e) => setEditForm({ ...editForm, userDetails: { ...editForm.userDetails, aadhaarNumber: handleAadhaarInput(e.target.value).replace(/\s/g, '') } })} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Input label="Mobile" value={editForm.userDetails?.mobileNumber || ''} onChange={(e) => setEditForm({ ...editForm, userDetails: { ...editForm.userDetails, mobileNumber: e.target.value.replace(/\D/g, '').slice(0, 10) } })} />
                <Input label="Voter/Roll No" value={editForm.userDetails?.voterOrRollNo || ''} onChange={(e) => setEditForm({ ...editForm, userDetails: { ...editForm.userDetails, voterOrRollNo: e.target.value } })} />
              </div>
              <div className="pt-2 border-t border-gray-100 space-y-2">
                <p className="text-xs font-semibold text-gray-700">Permanent Address</p>
                <Input label="Village / Street" value={editForm.userAddress?.villageStreet || ''} onChange={(e) => setEditForm({ ...editForm, userAddress: { ...editForm.userAddress, villageStreet: e.target.value } })} />
                <div className="grid grid-cols-2 gap-2">
                  <Input label="Post Office" value={editForm.userAddress?.postOffice || ''} onChange={(e) => setEditForm({ ...editForm, userAddress: { ...editForm.userAddress, postOffice: e.target.value } })} />
                  <Input label="Police Station" value={editForm.userAddress?.policeStation || ''} onChange={(e) => setEditForm({ ...editForm, userAddress: { ...editForm.userAddress, policeStation: e.target.value } })} />
                </div>
                <StateDistrictSelector
                  selectedState={editForm.userAddress?.state || ''}
                  selectedDistrict={editForm.userAddress?.district || ''}
                  onStateChange={(state) => setEditForm((prev: any) => ({ ...prev, userAddress: { ...prev.userAddress, state } }))}
                  onDistrictChange={(district) => setEditForm((prev: any) => ({ ...prev, userAddress: { ...prev.userAddress, district } }))}
                  required={false}
                />
                <Input label="PIN Code" value={editForm.userAddress?.zipCode || ''} onChange={(e) => setEditForm({ ...editForm, userAddress: { ...editForm.userAddress, zipCode: e.target.value.replace(/\D/g, '').slice(0, 6) } })} />
              </div>
              <div className="pt-2 border-t border-gray-100 space-y-2">
                <p className="text-xs font-semibold text-gray-700">Present Address</p>
                <Input label="Village / Street" value={editForm.userCurrentAddress?.villageStreet || ''} onChange={(e) => setEditForm({ ...editForm, userCurrentAddress: { ...editForm.userCurrentAddress, villageStreet: e.target.value } })} />
                <div className="grid grid-cols-2 gap-2">
                  <Input label="Post Office" value={editForm.userCurrentAddress?.postOffice || ''} onChange={(e) => setEditForm({ ...editForm, userCurrentAddress: { ...editForm.userCurrentAddress, postOffice: e.target.value } })} />
                  <Input label="Police Station" value={editForm.userCurrentAddress?.policeStation || ''} onChange={(e) => setEditForm({ ...editForm, userCurrentAddress: { ...editForm.userCurrentAddress, policeStation: e.target.value } })} />
                </div>
                <StateDistrictSelector
                  selectedState={editForm.userCurrentAddress?.state || ''}
                  selectedDistrict={editForm.userCurrentAddress?.district || ''}
                  onStateChange={(state) => setEditForm((prev: any) => ({ ...prev, userCurrentAddress: { ...prev.userCurrentAddress, state } }))}
                  onDistrictChange={(district) => setEditForm((prev: any) => ({ ...prev, userCurrentAddress: { ...prev.userCurrentAddress, district } }))}
                  required={false}
                />
                <Input label="PIN Code" value={editForm.userCurrentAddress?.zipCode || ''} onChange={(e) => setEditForm({ ...editForm, userCurrentAddress: { ...editForm.userCurrentAddress, zipCode: e.target.value.replace(/\D/g, '').slice(0, 6) } })} />
              </div>
            </div>
          )}
        </Card>

        {/* Wife */}
        <Card className="p-4 sm:p-6">
          <div className="flex items-center gap-2 mb-4 pb-2 border-b border-gray-100">
            <User size={18} className="text-gray-700" />
            <h2 className="font-semibold text-sm sm:text-base text-gray-900">Wife Details</h2>
          </div>
          {!isEditing ? (
            <div className="space-y-3 text-xs sm:text-sm">
              <div><span className="text-gray-500 text-xs block">Full Name</span><span className="font-medium">{partnerForm.firstName || '-'} {partnerForm.lastName || ''}</span></div>
              <div><span className="text-gray-500 text-xs block">Father&apos;s Name</span><span className="font-medium">{partnerForm.fatherName || '-'}</span></div>
              <div className="grid grid-cols-2 gap-2">
                <div><span className="text-gray-500 text-xs block">DOB</span><span className="font-medium">{partnerForm.dateOfBirth ? safeFormatDate(partnerForm.dateOfBirth, 'dd-MM-yyyy') : '-'}</span></div>
                <div><span className="text-gray-500 text-xs block">Aadhaar</span><span className="font-mono font-medium">{(partnerForm.aadhaarNumber || partnerForm.idNumber) ? formatAadhaar(partnerForm.aadhaarNumber || partnerForm.idNumber) : '-'}</span></div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div><span className="text-gray-500 text-xs block">Mobile</span><span className="font-medium">{partnerForm.mobileNumber || '-'}</span></div>
                <div><span className="text-gray-500 text-xs block">Voter/Roll</span><span className="font-mono font-medium">{partnerForm.voterOrRollNo || '-'}</span></div>
              </div>
              <div className="pt-2 border-t border-gray-100">
                <div className="flex items-center gap-1 text-gray-700 font-medium mb-1"><MapPin size={13} /> Permanent Address</div>
                <p className="text-gray-600 text-xs">{formatAddress(application.partnerAddress)}</p>
              </div>
              <div>
                <div className="flex items-center gap-1 text-gray-700 font-medium mb-1"><MapPin size={13} /> Present Address</div>
                <p className="text-gray-600 text-xs">{formatAddress(application.partnerCurrentAddress)}</p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <Input label="First Name" value={editForm.partnerForm?.firstName || ''} onChange={(e) => setEditForm({ ...editForm, partnerForm: { ...editForm.partnerForm, firstName: e.target.value } })} />
                <Input label="Last Name" value={editForm.partnerForm?.lastName || ''} onChange={(e) => setEditForm({ ...editForm, partnerForm: { ...editForm.partnerForm, lastName: e.target.value } })} />
              </div>
              <Input label="Father's Name" value={editForm.partnerForm?.fatherName || ''} onChange={(e) => setEditForm({ ...editForm, partnerForm: { ...editForm.partnerForm, fatherName: e.target.value } })} />
              <div className="grid grid-cols-2 gap-2">
                <Input label="DOB" type="date" value={editForm.partnerForm?.dateOfBirth || ''} onChange={(e) => setEditForm({ ...editForm, partnerForm: { ...editForm.partnerForm, dateOfBirth: e.target.value } })} />
                <Input label="Aadhaar" value={(editForm.partnerForm?.aadhaarNumber || editForm.partnerForm?.idNumber) ? formatAadhaar(editForm.partnerForm.aadhaarNumber || editForm.partnerForm.idNumber) : ''} onChange={(e) => {
                  const raw = handleAadhaarInput(e.target.value).replace(/\s/g, '');
                  setEditForm({ ...editForm, partnerForm: { ...editForm.partnerForm, aadhaarNumber: raw, idNumber: raw } });
                }} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Input label="Mobile" value={editForm.partnerForm?.mobileNumber || ''} onChange={(e) => setEditForm({ ...editForm, partnerForm: { ...editForm.partnerForm, mobileNumber: e.target.value.replace(/\D/g, '').slice(0, 10) } })} />
                <Input label="Voter/Roll No" value={editForm.partnerForm?.voterOrRollNo || ''} onChange={(e) => setEditForm({ ...editForm, partnerForm: { ...editForm.partnerForm, voterOrRollNo: e.target.value } })} />
              </div>
              <div className="pt-2 border-t border-gray-100 space-y-2">
                <p className="text-xs font-semibold text-gray-700">Permanent Address</p>
                <Input label="Village / Street" value={editForm.partnerAddress?.villageStreet || ''} onChange={(e) => setEditForm({ ...editForm, partnerAddress: { ...editForm.partnerAddress, villageStreet: e.target.value } })} />
                <div className="grid grid-cols-2 gap-2">
                  <Input label="Post Office" value={editForm.partnerAddress?.postOffice || ''} onChange={(e) => setEditForm({ ...editForm, partnerAddress: { ...editForm.partnerAddress, postOffice: e.target.value } })} />
                  <Input label="Police Station" value={editForm.partnerAddress?.policeStation || ''} onChange={(e) => setEditForm({ ...editForm, partnerAddress: { ...editForm.partnerAddress, policeStation: e.target.value } })} />
                </div>
                <StateDistrictSelector
                  selectedState={editForm.partnerAddress?.state || ''}
                  selectedDistrict={editForm.partnerAddress?.district || ''}
                  onStateChange={(state) => setEditForm((prev: any) => ({ ...prev, partnerAddress: { ...prev.partnerAddress, state } }))}
                  onDistrictChange={(district) => setEditForm((prev: any) => ({ ...prev, partnerAddress: { ...prev.partnerAddress, district } }))}
                  required={false}
                />
                <Input label="PIN Code" value={editForm.partnerAddress?.zipCode || ''} onChange={(e) => setEditForm({ ...editForm, partnerAddress: { ...editForm.partnerAddress, zipCode: e.target.value.replace(/\D/g, '').slice(0, 6) } })} />
              </div>
              <div className="pt-2 border-t border-gray-100 space-y-2">
                <p className="text-xs font-semibold text-gray-700">Present Address</p>
                <Input label="Village / Street" value={editForm.partnerCurrentAddress?.villageStreet || ''} onChange={(e) => setEditForm({ ...editForm, partnerCurrentAddress: { ...editForm.partnerCurrentAddress, villageStreet: e.target.value } })} />
                <div className="grid grid-cols-2 gap-2">
                  <Input label="Post Office" value={editForm.partnerCurrentAddress?.postOffice || ''} onChange={(e) => setEditForm({ ...editForm, partnerCurrentAddress: { ...editForm.partnerCurrentAddress, postOffice: e.target.value } })} />
                  <Input label="Police Station" value={editForm.partnerCurrentAddress?.policeStation || ''} onChange={(e) => setEditForm({ ...editForm, partnerCurrentAddress: { ...editForm.partnerCurrentAddress, policeStation: e.target.value } })} />
                </div>
                <StateDistrictSelector
                  selectedState={editForm.partnerCurrentAddress?.state || ''}
                  selectedDistrict={editForm.partnerCurrentAddress?.district || ''}
                  onStateChange={(state) => setEditForm((prev: any) => ({ ...prev, partnerCurrentAddress: { ...prev.partnerCurrentAddress, state } }))}
                  onDistrictChange={(district) => setEditForm((prev: any) => ({ ...prev, partnerCurrentAddress: { ...prev.partnerCurrentAddress, district } }))}
                  required={false}
                />
                <Input label="PIN Code" value={editForm.partnerCurrentAddress?.zipCode || ''} onChange={(e) => setEditForm({ ...editForm, partnerCurrentAddress: { ...editForm.partnerCurrentAddress, zipCode: e.target.value.replace(/\D/g, '').slice(0, 6) } })} />
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Documents */}
      <Card className="p-4 sm:p-6">
        <div className="flex items-center justify-between mb-4 pb-2 border-b border-gray-200">
          <div className="flex items-center gap-2">
            <FileText size={18} className="text-gray-700" />
            <h2 className="font-semibold text-sm sm:text-base text-gray-900">Uploaded Documents</h2>
          </div>
          <span className="text-xs text-gray-500">{documents.length} document(s)</span>
        </div>

        {documents.length > 0 ? (
          <div className="divide-y divide-gray-100">
            {documents.map((doc) => (
              <div key={doc.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-medium text-gray-900 truncate">{doc.name}</p>
                  <p className="text-[11px] text-gray-500 capitalize">{doc.belongsTo || 'joint'} • {doc.type.replace(/_/g, ' ')}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge variant={doc.status === 'approved' ? 'success' : doc.status === 'rejected' ? 'error' : 'default'}>
                    {doc.status}
                  </Badge>
                  <Button variant="outline" size="sm" onClick={() => handlePreview(doc)} className="!py-1 !px-2.5 text-xs">
                    <Eye size={14} className="mr-1" /> Preview
                  </Button>
                  {!application.verified && (
                    <>
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        className="hidden"
                        ref={(el) => {
                          if (el) reuploadFileInputsRef.current.set(doc.id, el);
                          else reuploadFileInputsRef.current.delete(doc.id);
                        }}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleReupload(doc.id, file);
                          e.target.value = '';
                        }}
                      />
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={reuploadingDoc === doc.id}
                        onClick={() => reuploadFileInputsRef.current.get(doc.id)?.click()}
                        className="!py-1 !px-2.5 text-xs text-blue-600 border-blue-200"
                      >
                        <Upload size={14} className="mr-1" /> Re-upload
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs sm:text-sm text-gray-400 italic text-center py-4">No documents uploaded yet.</p>
        )}
      </Card>

      {/* Preview Modal */}
      {previewDocument && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-6">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between gap-2">
              <p className="font-semibold text-sm truncate">{previewDocument.name}</p>
              <div className="flex items-center gap-1.5">
                {(previewUrl || previewDocument.url) && (
                  <Button variant="ghost" size="sm" onClick={() => downloadFileFromUrl(previewUrl || previewDocument.url, previewDocument.name)}>
                    <Download size={16} />
                  </Button>
                )}
                {previewUrl && (
                  <Button variant="ghost" size="sm" onClick={() => window.open(previewUrl, '_blank')}>
                    <ExternalLink size={16} />
                  </Button>
                )}
                <Button variant="ghost" size="sm" onClick={() => { setPreviewDocument(null); setPreviewUrl(null); }}>
                  <X size={18} />
                </Button>
              </div>
            </div>
            <div className="p-4 flex-1 overflow-auto flex items-center justify-center bg-gray-100">
              {isLoadingPreview ? (
                <LoadingSpinner />
              ) : previewUrl ? (
                previewDocument.mimeType?.startsWith('image/') ? (
                  <img src={previewUrl} alt={previewDocument.name} className="max-h-[70vh] object-contain rounded shadow" />
                ) : (
                  <iframe src={previewUrl} title={previewDocument.name} className="w-full h-[70vh] bg-white rounded" />
                )
              ) : (
                <p className="text-sm text-gray-500">Preview unavailable</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AgentDivorceApplicationViewPage;
