import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useNotification } from '../../contexts/NotificationContext';
import { applicationService } from '../../services/application';
import { agentService } from '../../services/agent';
import { documentService } from '../../services/documents';
import { Application, Document } from '../../types';
import { supabase } from '../../lib/supabase';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Input from '../../components/ui/Input';
import LoadingSpinner from '../../components/ui/LoadingSpinner';
import PreFillRegisterDetailsCard from '../../components/agent/PreFillRegisterDetailsCard';
import StateDistrictSelector from '../../components/StateDistrictSelector';
import {
  ArrowLeft,
  FileText,
  Eye,
  X,
  Printer,
  Calendar,
  User,
  MapPin,
  ExternalLink,
  ShieldCheck,
  AlertCircle,
  Download,
  Upload,
  Lock,
  FileCheck,
  MessageSquare,
  Edit2,
  Save,
  Sparkles,
} from 'lucide-react';
import { safeFormatDate, calculateDetailedAge } from '../../utils/dateUtils';
import { downloadFileFromUrl } from '../../utils/download';
import { formatAadhaar, handleAadhaarInput } from '../../utils/formatUtils';
import { hasPrefilledCertificateDetails } from '../../utils/certificateDetailsUtils';
import { certificateService } from '../../services/certificates';
import { Certificate } from '../../types';
import { downloadCertificate, viewCertificate } from '../../utils/certificateGenerator';
import ImageCropModal from '../../components/ui/ImageCropModal';

const AgentApplicationViewPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useNotification();

  const [application, setApplication] = useState<Application | null>(null);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [certificate, setCertificate] = useState<Certificate | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [previewDocument, setPreviewDocument] = useState<Document | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);

  // Unverified-only edit state
  const [isEditing, setIsEditing] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editForm, setEditForm] = useState<any>({});

  // Document Re-upload State
  const [reuploadingDoc, setReuploadingDoc] = useState<string | null>(null);
  const reuploadFileInputsRef = React.useRef<Map<string, HTMLInputElement>>(new Map());
  const [cropModalOpen, setCropModalOpen] = useState(false);
  const [pendingCropFile, setPendingCropFile] = useState<{ file: File; documentId: string } | null>(null);

  useEffect(() => {
    if (id) {
      loadApplicationData(id);
    }
  }, [id, user]);

  // Realtime subscription and focus auto-refresh for certificate updates
  useEffect(() => {
    if (!id) return;
    const channel = supabase
      .channel(`agent-application-${id}-realtime`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'certificates', filter: `application_id=eq.${id}` },
        () => {
          loadApplicationData(id);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'applications', filter: `id=eq.${id}` },
        () => {
          loadApplicationData(id);
        }
      )
      .subscribe();

    const handleFocus = () => {
      loadApplicationData(id);
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        loadApplicationData(id);
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [id]);

  const loadApplicationData = async (appId: string) => {
    setIsLoading(true);
    try {
      const app = await applicationService.getApplicationById(appId);
      if (!app) {
        showToast('Application not found', 'error');
        navigate('/agent/dashboard');
        return;
      }

      // Check authorization: Agent can only view their own applications (or admin)
      if (user && app.agentId && app.agentId !== user.id && user.role !== 'admin') {
        showToast('Unauthorized to view this application', 'error');
        navigate('/agent/dashboard');
        return;
      }

      setApplication(app);
      const docs = await documentService.getDocuments(appId);
      setDocuments(docs);

      try {
        const cert = await certificateService.getCertificateByApplicationId(appId);
        setCertificate(cert);
      } catch (certError) {
        console.error('Failed to load certificate:', certError);
        setCertificate(null);
      }
    } catch (error) {
      console.error('Failed to load application:', error);
      showToast('Error loading application details', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'approved': return 'bg-emerald-100 text-emerald-800 border-emerald-300';
      case 'rejected': return 'bg-rose-100 text-rose-800 border-rose-300';
      case 'under_review': return 'bg-blue-100 text-blue-800 border-blue-300';
      case 'submitted': return 'bg-amber-100 text-amber-800 border-amber-300';
      default: return 'bg-gray-100 text-gray-800 border-gray-300';
    }
  };

  const getDocumentTypeLabel = (type: string): string => {
    const labels: Record<string, string> = {
      aadhaar: 'Aadhaar Card',
      tenth_certificate: 'Madhyamik Admit Card',
      voter_id: 'Voter ID',
      id: 'ID Document',
      photo: 'Photograph',
      certificate: 'Certificate',
      other: 'Document',
    };
    return labels[type] || type;
  };

  const formatAddress = (address: any): string => {
    if (!address) return 'N/A';
    const parts = [];
    const village = address.villageStreet || address.street || '';
    if (village) parts.push(`Vill: ${village}`);
    const postOffice = address.postOffice || '';
    if (postOffice) parts.push(`P.O: ${postOffice}`);
    const policeStation = address.policeStation || '';
    if (policeStation) parts.push(`P.S: ${policeStation}`);
    const district = address.district || address.city || '';
    if (district) parts.push(`Dist: ${district}`);
    const state = address.state || '';
    if (state) parts.push(state);
    if (address.zipCode) parts.push(`PIN: ${address.zipCode}`);
    return parts.length > 0 ? parts.join(', ') : 'N/A';
  };

  const handlePreview = async (doc: Document) => {
    setPreviewDocument(doc);
    setIsLoadingPreview(true);
    setPreviewUrl(null);
    try {
      const signedUrl = await documentService.getSignedUrl(doc.id);
      setPreviewUrl(signedUrl);
    } catch (error) {
      console.error('Failed to get signed URL:', error);
      setPreviewUrl(doc.url);
    } finally {
      setIsLoadingPreview(false);
    }
  };

  const handleStartEdit = () => {
    if (!application || application.verified) return;
    const dec = (application.declarations as any) || {};
    setEditForm({
      marriageDate: dec.marriageDate || dec.marriageRegistrationDate || '',
      userDetails: { ...((application.userDetails as any) || {}) },
      partnerForm: { ...((application.partnerForm as any) || {}) },
      userAddress: { ...((application.userAddress as any) || {}) },
      userCurrentAddress: { ...((application.userCurrentAddress as any) || {}) },
      partnerAddress: { ...((application.partnerAddress as any) || {}) },
      partnerCurrentAddress: { ...((application.partnerCurrentAddress as any) || {}) },
    });
    setIsEditing(true);
  };

  const handleSaveEdit = async () => {
    if (!application || !user) return;
    setIsSavingEdit(true);
    try {
      const updated = await agentService.updateApplicationDetails(
        application.id,
        {
          userDetails: editForm.userDetails,
          partnerForm: editForm.partnerForm,
          userAddress: editForm.userAddress,
          userCurrentAddress: editForm.userCurrentAddress,
          partnerAddress: editForm.partnerAddress,
          partnerCurrentAddress: editForm.partnerCurrentAddress,
          declarations: {
            ...((application.declarations as any) || {}),
            marriageDate: editForm.marriageDate,
            marriageRegistrationDate: editForm.marriageDate,
          },
        },
        user.id,
        user.name || user.email || 'Agent'
      );
      setApplication(updated);
      setIsEditing(false);
      showToast('Application details updated and logged for admin review', 'success');
    } catch (err: any) {
      showToast(err.message || 'Failed to update application details', 'error');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handlePrintSlip = () => {
    if (application?.id) {
      window.open(`/print/application/${application.id}/acknowledgement`, '_blank', 'width=800,height=800');
    }
  };

  const handleReuploadDocument = async (documentId: string, file: File) => {
    if (!application) return;

    setReuploadingDoc(documentId);
    try {
      const targetDoc = documents.find(d => d.id === documentId);
      await documentService.uploadDocument(
        application.id,
        file,
        targetDoc?.type || 'aadhaar',
        targetDoc?.belongsTo || 'user',
        documentId
      );

      // Refresh documents list
      const updated = await documentService.getDocuments(application.id);
      setDocuments(updated);
      showToast('Document re-uploaded successfully', 'success');
    } catch (error: any) {
      console.error('Failed to re-upload document:', error);
      showToast(error.message || 'Failed to re-upload document', 'error');
    } finally {
      setReuploadingDoc(null);
    }
  };

  const handleReuploadFileSelect = (documentId: string, event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      // Check file size (250KB limit)
      const MAX_FILE_SIZE = 250 * 1024;
      if (file.size > MAX_FILE_SIZE) {
        showToast('File too large. Maximum size is 250KB. Please compress or resize before uploading.', 'error');
        event.target.value = '';
        return;
      }

      // Check if this is a joint photo
      const doc = documents.find(d => d.id === documentId);
      if (doc && doc.type === 'photo' && doc.belongsTo === 'joint') {
        setPendingCropFile({ file, documentId });
        setCropModalOpen(true);
        event.target.value = '';
        return;
      }

      handleReuploadDocument(documentId, file);
    }
    event.target.value = '';
  };

  const handleCropComplete = async (croppedFile: File) => {
    if (!pendingCropFile) return;

    const MAX_FILE_SIZE = 250 * 1024;
    if (croppedFile.size > MAX_FILE_SIZE) {
      showToast('Cropped file too large. Please try again with a smaller image.', 'error');
      setPendingCropFile(null);
      setCropModalOpen(false);
      return;
    }

    await handleReuploadDocument(pendingCropFile.documentId, croppedFile);
    setPendingCropFile(null);
    setCropModalOpen(false);
  };

  const handleCropSkip = async () => {
    if (!pendingCropFile) return;
    await handleReuploadDocument(pendingCropFile.documentId, pendingCropFile.file);
    setPendingCropFile(null);
    setCropModalOpen(false);
  };

  const isCertDownloadable = certificate !== null && certificate !== undefined
    ? Boolean(certificate.canDownload)
    : Boolean((application?.certificateDetails as any)?.canDownload);

  const handleViewCert = async () => {
    if (!application) return;
    try {
      const liveCert = await certificateService.getCertificateByApplicationId(application.id);
      const isAllowed = liveCert !== null && liveCert !== undefined
        ? Boolean(liveCert.canDownload)
        : Boolean((application.certificateDetails as any)?.canDownload);

      if (!isAllowed) {
        showToast('Certificate view/download is currently locked by administrator', 'error');
        if (liveCert) setCertificate(liveCert);
        return;
      }

      await viewCertificate(application);
    } catch (error) {
      console.error('Failed to view certificate:', error);
      showToast('Failed to open certificate preview', 'error');
    }
  };

  const handleDownloadCert = async () => {
    if (!application) return;
    try {
      const liveCert = await certificateService.getCertificateByApplicationId(application.id);
      const isAllowed = liveCert !== null && liveCert !== undefined
        ? Boolean(liveCert.canDownload)
        : Boolean((application.certificateDetails as any)?.canDownload);

      if (!isAllowed) {
        showToast('Certificate view/download is currently locked by administrator', 'error');
        if (liveCert) setCertificate(liveCert);
        return;
      }

      await downloadCertificate(application);
      showToast('Certificate downloaded successfully', 'success');
    } catch (error) {
      console.error('Failed to download certificate:', error);
      showToast('Failed to download certificate', 'error');
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <LoadingSpinner />
      </div>
    );
  }

  if (!application) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8">
        <Card className="p-8 text-center">
          <p className="text-gray-500 mb-4">Application not found</p>
          <Button variant="ghost" onClick={() => navigate('/agent/dashboard')}>
            <ArrowLeft size={16} className="mr-2" />
            Back to Dashboard
          </Button>
        </Card>
      </div>
    );
  }

  const userDetails = (application.userDetails as any) || {};
  const partnerForm = (application.partnerForm as any) || {};
  const userAddress = (application.userAddress as any) || {};
  const userCurrentAddress = (application.userCurrentAddress as any) || {};
  const partnerAddress = (application.partnerAddress as any) || {};
  const partnerCurrentAddress = (application.partnerCurrentAddress as any) || {};
  const declarations = (application.declarations as any) || {};

  const marriageDate = declarations?.marriageDate || declarations?.marriageRegistrationDate;
  const groomAge = userDetails.dateOfBirth ? calculateDetailedAge(userDetails.dateOfBirth, marriageDate || new Date()) : null;
  const brideAge = partnerForm.dateOfBirth ? calculateDetailedAge(partnerForm.dateOfBirth, marriageDate || new Date()) : null;
  const showRegisterReminder =
    !application.verified &&
    application.status !== 'draft' &&
    !hasPrefilledCertificateDetails(application);
  const remindHighlighted = searchParams.get('remindRegister') === '1';

  const renderAddressEditor = (
    label: string,
    key: 'userCurrentAddress' | 'userAddress' | 'partnerCurrentAddress' | 'partnerAddress'
  ) => {
    const addr = editForm[key] || {};
    const updateField = (field: string, value: string) => {
      setEditForm((prev: any) => ({
        ...prev,
        [key]: { ...(prev[key] || {}), [field]: value },
      }));
    };
    return (
      <div className="pt-2 border-t border-gray-100 space-y-2.5">
        <div className="flex items-center gap-1.5 text-gray-700 font-medium text-xs">
          <MapPin size={14} />
          <span>{label}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Input
            label="Village / Street"
            value={addr.villageStreet || addr.street || ''}
            onChange={(e) => updateField('villageStreet', e.target.value)}
          />
          <Input
            label="Post Office"
            value={addr.postOffice || ''}
            onChange={(e) => updateField('postOffice', e.target.value)}
          />
          <Input
            label="Police Station"
            value={addr.policeStation || ''}
            onChange={(e) => updateField('policeStation', e.target.value)}
          />
          <Input
            label="PIN Code"
            value={addr.zipCode || ''}
            onChange={(e) => updateField('zipCode', e.target.value.replace(/\D/g, '').slice(0, 6))}
          />
        </div>
        <StateDistrictSelector
          stateValue={addr.state || ''}
          districtValue={addr.district || addr.city || ''}
          onStateChange={(val) => updateField('state', val)}
          onDistrictChange={(val) => updateField('district', val)}
        />
      </div>
    );
  };

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-6 py-4 sm:py-6">
      {/* Top Navigation & Header */}
      <div className="mb-4 sm:mb-6">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate('/agent/clients')}
          className="mb-2 sm:mb-3 !text-xs sm:!text-sm !px-2 sm:!px-3"
        >
          <ArrowLeft size={14} className="sm:w-4 sm:h-4 mr-1 sm:mr-2" />
          Back to Clients / Applications
        </Button>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 bg-white p-4 sm:p-5 rounded-2xl border border-gray-200 border-l-2 border-l-gray-900 shadow-xs">
          <div>
            <div className="flex items-center gap-2.5 mb-1 flex-wrap">
              <h1 className="font-serif text-xl sm:text-2xl lg:text-3xl font-bold text-gray-900">
                Application Details
              </h1>
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wider border ${getStatusColor(application.verified ? 'approved' : application.status)}`}>
                {application.verified ? 'Verified' : application.status}
              </span>
              {!application.verified && hasPrefilledCertificateDetails(application) && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <Sparkles size={12} />
                  Ready to Verify
                </span>
              )}
            </div>
            <p className="text-xs text-gray-500">
              Application ID: <span className="font-mono text-gray-700">{application.id}</span>
              {application.proxyUserEmail && (
                <> • Client Email: <span className="font-medium text-gray-700">{application.proxyUserEmail}</span></>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {application.status === 'draft' ? (
              <Button
                variant="primary"
                size="sm"
                onClick={() => navigate(`/agent/create-application?resume=${application.id}`)}
                className="text-xs sm:text-sm"
              >
                Resume Application
              </Button>
            ) : (
              <>
                {!application.verified ? (
                  isEditing ? (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setIsEditing(false)}
                        disabled={isSavingEdit}
                        className="text-xs sm:text-sm"
                      >
                        <X size={15} className="mr-1" />
                        Cancel
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={handleSaveEdit}
                        disabled={isSavingEdit}
                        className="text-xs sm:text-sm"
                      >
                        <Save size={15} className="mr-1" />
                        {isSavingEdit ? 'Saving...' : 'Save Changes'}
                      </Button>
                    </>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleStartEdit}
                      className="text-xs sm:text-sm text-purple-700 border-purple-200 hover:bg-purple-50"
                    >
                      <Edit2 size={15} className="mr-1.5" />
                      Edit Details
                    </Button>
                  )
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-gray-600 bg-gray-100 border border-gray-200">
                    <Lock size={12} />
                    Editing Locked (Verified)
                  </span>
                )}

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => navigate('/agent/messages')}
                  className="text-xs sm:text-sm text-gold-800 border-gold-200 hover:bg-gold-50"
                >
                  <MessageSquare size={16} className="mr-1.5" />
                  Message Admin
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={handlePrintSlip}
                  className="text-xs sm:text-sm"
                >
                  <Printer size={16} className="mr-1.5" />
                  Print Acknowledgement Slip
                </Button>

                {isCertDownloadable ? (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleViewCert}
                      className="text-xs sm:text-sm text-blue-600 border-blue-200 hover:bg-blue-50"
                      title="View certificate preview"
                    >
                      <FileText size={16} className="mr-1.5" />
                      View Certificate
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={handleDownloadCert}
                      className="text-xs sm:text-sm bg-gold-600 hover:bg-gold-700 text-white"
                      title="Download certificate PDF"
                    >
                      <Download size={16} className="mr-1.5" />
                      Download Certificate
                    </Button>
                  </>
                ) : (application.verified || certificate) ? (
                  <span
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200"
                    title="Certificate download is currently locked by administrator"
                  >
                    <Lock size={13} className="text-amber-600" />
                    Certificate Locked by Admin
                  </span>
                ) : null}
              </>
            )}
          </div>
        </div>
      </div>

      <div className="space-y-6">
        {/* Optional Register Pre-Fill Reminder */}
        {showRegisterReminder && (
          <div className={`rounded-xl border p-4 flex items-start gap-3 ${
            remindHighlighted
              ? 'bg-amber-50 border-amber-300 shadow-sm'
              : 'bg-blue-50/70 border-blue-200'
          }`}>
            <AlertCircle size={18} className={remindHighlighted ? 'text-amber-600 mt-0.5 shrink-0' : 'text-blue-600 mt-0.5 shrink-0'} />
            <div className="text-xs sm:text-sm">
              <p className={`font-semibold ${remindHighlighted ? 'text-amber-900' : 'text-blue-900'}`}>
                Optional: Pre-fill Book, Volume, Serial &amp; Page Details
              </p>
              <p className={`mt-0.5 ${remindHighlighted ? 'text-amber-800' : 'text-blue-800'}`}>
                You can optionally enter the register details in the section below so the admin sees this application as <strong>Ready to Verify</strong> and can verify it faster. Only the admin can finalize verification and issue the certificate.
              </p>
            </div>
          </div>
        )}

        {/* Marriage Information */}
        <Card className="p-4 sm:p-6 bg-amber-50/40 border-amber-100">
          <div className="flex items-center gap-2 mb-3">
            <Calendar size={18} className="text-amber-700" />
            <h2 className="font-semibold text-sm sm:text-base text-gray-900">
              Marriage Information
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs sm:text-sm">
            <div>
              {isEditing ? (
                <Input
                  label="Date of Marriage"
                  type="date"
                  value={editForm.marriageDate || ''}
                  onChange={(e) => setEditForm((prev: any) => ({ ...prev, marriageDate: e.target.value }))}
                />
              ) : (
                <>
                  <p className="text-gray-500 text-xs mb-0.5">Date of Marriage</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium text-gray-900">
                      {marriageDate
                        ? safeFormatDate(marriageDate, 'dd-MM-yyyy')
                        : 'Not provided'}
                    </p>
                    {groomAge && (
                      <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        groomAge.years >= 21
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                      }`}>
                        Groom Age: {groomAge.text}
                      </span>
                    )}
                    {brideAge && (
                      <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        brideAge.years >= 18
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                      }`}>
                        Bride Age: {brideAge.text}
                      </span>
                    )}
                  </div>
                </>
              )}
            </div>
            <div>
              <p className="text-gray-500 text-xs mb-0.5">Application Submitted Date</p>
              <p className="font-medium text-gray-900">
                {application.submittedAt
                  ? safeFormatDate(application.submittedAt, 'dd-MM-yyyy, hh:mm a')
                  : safeFormatDate(application.lastUpdated, 'dd-MM-yyyy')}
              </p>
            </div>
          </div>
        </Card>

        {/* Groom & Bride Details Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Groom Details */}
          <Card className="p-4 sm:p-6">
            <div className="flex items-center gap-2 mb-4 pb-2 border-b border-gray-100">
              <User size={18} className="text-gray-700" />
              <h2 className="font-semibold text-sm sm:text-base text-gray-900">
                Groom (পাত্র) Details
              </h2>
            </div>
            {isEditing ? (
              <div className="space-y-3 text-xs sm:text-sm">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Input
                    label="First Name"
                    value={editForm.userDetails?.firstName || ''}
                    onChange={(e) => setEditForm((prev: any) => ({ ...prev, userDetails: { ...(prev.userDetails || {}), firstName: e.target.value } }))}
                  />
                  <Input
                    label="Last Name"
                    value={editForm.userDetails?.lastName || ''}
                    onChange={(e) => setEditForm((prev: any) => ({ ...prev, userDetails: { ...(prev.userDetails || {}), lastName: e.target.value } }))}
                  />
                </div>
                <Input
                  label="Father's Name"
                  value={editForm.userDetails?.fatherName || ''}
                  onChange={(e) => setEditForm((prev: any) => ({ ...prev, userDetails: { ...(prev.userDetails || {}), fatherName: e.target.value } }))}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Input
                    label="Date of Birth"
                    type="date"
                    value={editForm.userDetails?.dateOfBirth ? String(editForm.userDetails.dateOfBirth).split('T')[0] : ''}
                    onChange={(e) => setEditForm((prev: any) => ({ ...prev, userDetails: { ...(prev.userDetails || {}), dateOfBirth: e.target.value } }))}
                  />
                  <Input
                    label="Aadhaar Number"
                    value={formatAadhaar(editForm.userDetails?.aadhaarNumber || '')}
                    onChange={(e) => {
                      const raw = handleAadhaarInput(e.target.value).replace(/\s/g, '');
                      setEditForm((prev: any) => ({ ...prev, userDetails: { ...(prev.userDetails || {}), aadhaarNumber: raw } }));
                    }}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Input
                    label="Mobile Number"
                    value={editForm.userDetails?.mobileNumber || ''}
                    onChange={(e) => setEditForm((prev: any) => ({ ...prev, userDetails: { ...(prev.userDetails || {}), mobileNumber: e.target.value.replace(/\D/g, '').slice(0, 10) } }))}
                  />
                  <Input
                    label="Voter EPIC / Madhyamik Roll No"
                    value={editForm.userDetails?.voterOrRollNo || ''}
                    onChange={(e) => setEditForm((prev: any) => ({ ...prev, userDetails: { ...(prev.userDetails || {}), voterOrRollNo: e.target.value } }))}
                  />
                </div>
                {renderAddressEditor('Present Address', 'userCurrentAddress')}
                {renderAddressEditor('Permanent Address', 'userAddress')}
              </div>
            ) : (
            <div className="space-y-3 text-xs sm:text-sm">
              <div>
                <p className="text-gray-500 text-xs">Full Name</p>
                <p className="font-medium text-gray-900">{userDetails.firstName || '-'} {userDetails.lastName || ''}</p>
              </div>
              <div>
                <p className="text-gray-500 text-xs">Father's Name</p>
                <p className="font-medium text-gray-900">{userDetails.fatherName || '-'}</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <p className="text-gray-500 text-xs">Date of Birth</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium text-gray-900">
                      {userDetails.dateOfBirth ? safeFormatDate(userDetails.dateOfBirth, 'dd-MM-yyyy') : '-'}
                    </p>
                    {groomAge && (
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${
                        groomAge.years >= 21
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                      }`}>
                        Age: {groomAge.text}
                      </span>
                    )}
                  </div>
                </div>
                <div>
                  <p className="text-gray-500 text-xs">Aadhaar Number</p>
                  <p className="font-medium text-gray-900 font-mono">
                    {userDetails.aadhaarNumber ? formatAadhaar(userDetails.aadhaarNumber) : '-'}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <p className="text-gray-500 text-xs">Mobile Number</p>
                  <p className="font-medium text-gray-900">{userDetails.mobileNumber || '-'}</p>
                </div>
                <div>
                  <p className="text-gray-500 text-xs">Voter EPIC No OR Madhyamik ROLL No</p>
                  <p className="font-medium text-gray-900 font-mono">{userDetails.voterOrRollNo || '-'}</p>
                </div>
              </div>
              <div className="pt-2 border-t border-gray-100">
                <div className="flex items-center gap-1.5 text-gray-700 font-medium mb-1">
                  <MapPin size={14} />
                  <span>Present Address</span>
                </div>
                <p className="text-gray-600 text-xs">{formatAddress(userCurrentAddress)}</p>
              </div>
              <div>
                <div className="flex items-center gap-1.5 text-gray-700 font-medium mb-1">
                  <MapPin size={14} />
                  <span>Permanent Address</span>
                </div>
                <p className="text-gray-600 text-xs">{formatAddress(userAddress)}</p>
              </div>
            </div>
            )}
          </Card>

          {/* Bride Details */}
          <Card className="p-4 sm:p-6">
            <div className="flex items-center gap-2 mb-4 pb-2 border-b border-gray-100">
              <User size={18} className="text-gray-700" />
              <h2 className="font-semibold text-sm sm:text-base text-gray-900">
                Bride (পাত্রী) Details
              </h2>
            </div>
            {isEditing ? (
              <div className="space-y-3 text-xs sm:text-sm">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Input
                    label="First Name"
                    value={editForm.partnerForm?.firstName || ''}
                    onChange={(e) => setEditForm((prev: any) => ({ ...prev, partnerForm: { ...(prev.partnerForm || {}), firstName: e.target.value } }))}
                  />
                  <Input
                    label="Last Name"
                    value={editForm.partnerForm?.lastName || ''}
                    onChange={(e) => setEditForm((prev: any) => ({ ...prev, partnerForm: { ...(prev.partnerForm || {}), lastName: e.target.value } }))}
                  />
                </div>
                <Input
                  label="Father's Name"
                  value={editForm.partnerForm?.fatherName || ''}
                  onChange={(e) => setEditForm((prev: any) => ({ ...prev, partnerForm: { ...(prev.partnerForm || {}), fatherName: e.target.value } }))}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Input
                    label="Date of Birth"
                    type="date"
                    value={editForm.partnerForm?.dateOfBirth ? String(editForm.partnerForm.dateOfBirth).split('T')[0] : ''}
                    onChange={(e) => setEditForm((prev: any) => ({ ...prev, partnerForm: { ...(prev.partnerForm || {}), dateOfBirth: e.target.value } }))}
                  />
                  <Input
                    label="Aadhaar Number"
                    value={formatAadhaar(editForm.partnerForm?.aadhaarNumber || editForm.partnerForm?.idNumber || '')}
                    onChange={(e) => {
                      const raw = handleAadhaarInput(e.target.value).replace(/\s/g, '');
                      setEditForm((prev: any) => ({ ...prev, partnerForm: { ...(prev.partnerForm || {}), aadhaarNumber: raw, idNumber: raw } }));
                    }}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Input
                    label="Mobile Number"
                    value={editForm.partnerForm?.mobileNumber || ''}
                    onChange={(e) => setEditForm((prev: any) => ({ ...prev, partnerForm: { ...(prev.partnerForm || {}), mobileNumber: e.target.value.replace(/\D/g, '').slice(0, 10) } }))}
                  />
                  <Input
                    label="Voter EPIC / Madhyamik Roll No"
                    value={editForm.partnerForm?.voterOrRollNo || ''}
                    onChange={(e) => setEditForm((prev: any) => ({ ...prev, partnerForm: { ...(prev.partnerForm || {}), voterOrRollNo: e.target.value } }))}
                  />
                </div>
                {renderAddressEditor('Present Address', 'partnerCurrentAddress')}
                {renderAddressEditor('Permanent Address', 'partnerAddress')}
              </div>
            ) : (
            <div className="space-y-3 text-xs sm:text-sm">
              <div>
                <p className="text-gray-500 text-xs">Full Name</p>
                <p className="font-medium text-gray-900">{partnerForm.firstName || '-'} {partnerForm.lastName || ''}</p>
              </div>
              <div>
                <p className="text-gray-500 text-xs">Father's Name</p>
                <p className="font-medium text-gray-900">{partnerForm.fatherName || '-'}</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <p className="text-gray-500 text-xs">Date of Birth</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium text-gray-900">
                      {partnerForm.dateOfBirth ? safeFormatDate(partnerForm.dateOfBirth, 'dd-MM-yyyy') : '-'}
                    </p>
                    {brideAge && (
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${
                        brideAge.years >= 18
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                      }`}>
                        Age: {brideAge.text}
                      </span>
                    )}
                  </div>
                </div>
                <div>
                  <p className="text-gray-500 text-xs">Aadhaar Number</p>
                  <p className="font-medium text-gray-900 font-mono">
                    {partnerForm.aadhaarNumber || partnerForm.idNumber ? formatAadhaar(partnerForm.aadhaarNumber || partnerForm.idNumber) : '-'}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <p className="text-gray-500 text-xs">Mobile Number</p>
                  <p className="font-medium text-gray-900">{partnerForm.mobileNumber || '-'}</p>
                </div>
                <div>
                  <p className="text-gray-500 text-xs">Voter EPIC No OR Madhyamik ROLL No</p>
                  <p className="font-medium text-gray-900 font-mono">{(partnerForm as any).voterOrRollNo || '-'}</p>
                </div>
              </div>
              <div className="pt-2 border-t border-gray-100">
                <div className="flex items-center gap-1.5 text-gray-700 font-medium mb-1">
                  <MapPin size={14} />
                  <span>Present Address</span>
                </div>
                <p className="text-gray-600 text-xs">{formatAddress(partnerCurrentAddress)}</p>
              </div>
              <div>
                <div className="flex items-center gap-1.5 text-gray-700 font-medium mb-1">
                  <MapPin size={14} />
                  <span>Permanent Address</span>
                </div>
                <p className="text-gray-600 text-xs">{formatAddress(partnerAddress)}</p>
              </div>
            </div>
            )}
          </Card>
        </div>

        {/* Pre-fill Register / Certificate Details for Admin */}
        {application.status !== 'draft' && user && (
          <PreFillRegisterDetailsCard
            applicationType="marriage"
            applicationId={application.id}
            actorId={user.id}
            actorName={user.name || user.email || 'Agent'}
            verified={Boolean(application.verified)}
            initialCertificateDetails={application.certificateDetails}
            initialRegistrationDate={application.registrationDate}
            initialRegistrarName={application.registrarName}
            onSaved={(updated) => setApplication(updated)}
          />
        )}

        {/* Attached Documents */}
        <Card className="p-4 sm:p-6">
          <div className="flex items-center justify-between mb-4 pb-2 border-b border-gray-200">
            <div className="flex items-center gap-2">
              <FileText size={18} className="text-gray-700" />
              <h2 className="font-semibold text-sm sm:text-base text-gray-900">
                Uploaded Documents
              </h2>
            </div>
            <span className="text-xs text-gray-500">{documents.length} document(s)</span>
          </div>

          {documents.length > 0 ? (
            <div className="divide-y divide-gray-100">
              {documents.map((doc) => {
                const reuploaded = doc.status === 'pending' && doc.isReuploaded === true;
                return (
                  <div
                    key={doc.id}
                    className={`py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-2.5 rounded-lg transition-colors ${
                      reuploaded ? 'bg-blue-50/70 border border-blue-200' : 'hover:bg-gray-50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="p-2 bg-gray-100 rounded-lg text-gray-600 flex-shrink-0">
                        <FileText size={18} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-xs sm:text-sm font-medium text-gray-900 truncate">
                            {getDocumentTypeLabel(doc.type)}: <span className="text-gray-600 font-normal">{doc.name}</span>
                          </p>
                          {reuploaded && (
                            <Badge variant="info" size="sm" className="bg-blue-100 text-blue-700 border-blue-300 !text-[10px] flex-shrink-0">
                              Re-uploaded
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-[10px] sm:text-xs text-gray-400 mt-0.5">
                          <span className="capitalize">{doc.belongsTo || 'joint'}</span>
                          {doc.size ? <span>• {(doc.size / 1024).toFixed(1)} KB</span> : null}
                          {doc.uploadedAt ? <span>• {safeFormatDate(doc.uploadedAt, 'MMM d, yyyy')}</span> : null}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-auto flex-shrink-0">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                        doc.status === 'approved' ? 'bg-emerald-100 text-emerald-800' :
                        doc.status === 'rejected' ? 'bg-rose-100 text-rose-800' :
                        'bg-gray-100 text-gray-700'
                      }`}>
                        {doc.status}
                      </span>

                      <Button
                        variant="outline"
                        size="sm"
                        className="!py-1 !px-2.5 text-xs"
                        onClick={() => handlePreview(doc)}
                      >
                        <Eye size={14} className="mr-1" />
                        Preview
                      </Button>

                      {/* Re-upload button for Agent (locked once verified) */}
                      {!application.verified && (
                        <>
                          <input
                            type="file"
                            accept={doc.type === 'photo' ? 'image/*' : 'image/*,.pdf'}
                            onChange={(e) => handleReuploadFileSelect(doc.id, e)}
                            className="hidden"
                            id={`agent-reupload-${doc.id}`}
                            ref={(el) => {
                              if (el) {
                                reuploadFileInputsRef.current.set(doc.id, el);
                              } else {
                                reuploadFileInputsRef.current.delete(doc.id);
                              }
                            }}
                          />
                          <Button
                            variant="outline"
                            size="sm"
                            className="!py-1 !px-2.5 text-xs text-blue-600 border-blue-200 hover:bg-blue-50"
                            onClick={() => {
                              const input = reuploadFileInputsRef.current.get(doc.id);
                              if (input) {
                                input.click();
                              }
                            }}
                            disabled={reuploadingDoc === doc.id}
                            title="Re-upload document"
                          >
                            {reuploadingDoc === doc.id ? (
                              <div className="animate-spin rounded-full h-3 w-3 border-t-2 border-b-2 border-blue-600 mr-1"></div>
                            ) : (
                              <Upload size={14} className="mr-1" />
                            )}
                            Re-upload
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-xs sm:text-sm text-gray-400 italic py-4 text-center">
              No documents uploaded yet.
            </p>
          )}
        </Card>
      </div>

      {/* Document Preview Modal */}
      {previewDocument && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-6 animate-fadeIn">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 sm:px-6 py-3.5 border-b border-gray-200 flex items-center justify-between">
              <div className="min-w-0 flex-1 pr-4">
                <h3 className="font-semibold text-sm sm:text-base text-gray-900 truncate">
                  {getDocumentTypeLabel(previewDocument.type)}
                </h3>
                <p className="text-xs text-gray-500 truncate">{previewDocument.name}</p>
              </div>
              <div className="flex items-center gap-2">
                {(previewUrl || previewDocument.url) && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="!p-1.5 text-gray-600 hover:text-gray-900"
                    onClick={async () => {
                      const target = previewUrl || previewDocument.url;
                      if (target) {
                        await downloadFileFromUrl(target, previewDocument.name || 'document');
                      }
                    }}
                    title="Download document"
                  >
                    <Download size={18} />
                  </Button>
                )}
                {previewUrl && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="!p-1.5"
                    onClick={() => window.open(previewUrl, '_blank')}
                    title="Open in new tab"
                  >
                    <ExternalLink size={18} />
                  </Button>
                )}
                <button
                  onClick={() => {
                    setPreviewDocument(null);
                    setPreviewUrl(null);
                  }}
                  className="p-1.5 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100 transition-colors"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-4 flex items-center justify-center bg-gray-50 min-h-[300px]">
              {isLoadingPreview ? (
                <LoadingSpinner />
              ) : previewUrl ? (
                previewDocument.type === 'photo' || previewUrl.match(/\.(jpg|jpeg|png|gif|webp)(\?.*)?$/i) ? (
                  <img
                    src={previewUrl}
                    alt={previewDocument.name}
                    className="max-h-[70vh] max-w-full object-contain rounded-lg shadow-sm"
                  />
                ) : (
                  <iframe
                    src={previewUrl}
                    className="w-full h-[70vh] rounded-lg border border-gray-200 shadow-sm"
                    title={previewDocument.name}
                  />
                )
              ) : (
                <div className="text-center py-8 text-gray-500">
                  <AlertCircle size={32} className="mx-auto text-gray-400 mb-2" />
                  <p>Unable to load document preview</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Image Crop Modal for Joint Photograph */}
      {cropModalOpen && pendingCropFile && (
        <ImageCropModal
          isOpen={cropModalOpen}
          onClose={() => {
            setCropModalOpen(false);
            setPendingCropFile(null);
          }}
          imageFile={pendingCropFile.file}
          onCropComplete={handleCropComplete}
          onSkip={handleCropSkip}
        />
      )}
    </div>
  );
};

export default AgentApplicationViewPage;
