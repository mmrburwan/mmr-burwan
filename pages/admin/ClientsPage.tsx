import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useNotification } from '../../contexts/NotificationContext';
import { adminService, TrashedApplicationItem } from '../../services/admin';
import { certificateService } from '../../services/certificates';
import { Application, CertificateDetails, Certificate, DivorceApplication } from '../../types';
import { AgentMap, buildAgentMap, formatAgentNameWithNickname } from '../../utils/agentUtils';
import { hasPrefilledCertificateDetails } from '../../utils/certificateDetailsUtils';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Input from '../../components/ui/Input';
import VerifyApplicationModal from '../../components/admin/VerifyApplicationModal';
import DeleteApplicationModal from '../../components/admin/DeleteApplicationModal';
import VerifyDivorceApplicationModal from '../../components/admin/VerifyDivorceApplicationModal';
import { downloadDivorceCertificate, viewDivorceCertificate } from '../../utils/divorceCertificateGenerator';
import { Users, Search, Eye, MessageSquare, FileCheck, CheckCircle, XCircle, ArrowLeft, FileText, Trash2, StickyNote, ChevronLeft, ChevronRight, Loader2, ShieldCheck, Briefcase, UserCheck, Layers, FileX, RotateCcw, AlertTriangle, Lock, Clock, Sparkles } from 'lucide-react';
import { safeFormatDateObject } from '../../utils/dateUtils';
import { useDebounce } from '../../hooks/useDebounce';
import { downloadCertificate, viewCertificate } from '../../utils/certificateGenerator';


const CircularProgress = ({
  progress,
  size = 48,
  strokeWidth = 3,
  children
}: {
  progress: number;
  size?: number;
  strokeWidth?: number;
  children: React.ReactNode;
}) => {
  const radius = (size - strokeWidth) / 2;
  const circumference = radius * 2 * Math.PI;
  const offset = circumference - (progress / 100) * circumference;

  return (
    <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
      <svg className="absolute w-full h-full transform -rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="#E5E7EB"
          strokeWidth={strokeWidth}
          fill="none"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="#D4AF37"
          strokeWidth={strokeWidth}
          fill="none"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="transition-all duration-300 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center p-1">
        {children}
      </div>
    </div>
  );
};

interface ClientWithApplication {
  userId: string;
  email: string;
  application: Application | null;
}

const ClientsPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useNotification();
  const navigate = useNavigate();
  type CreatorTabType = 'admin' | 'agent' | 'user' | 'all' | 'divorce' | 'trash';
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') as CreatorTabType;
  const [creatorFilter, setCreatorFilter] = useState<CreatorTabType>(
    initialTab === 'divorce' || initialTab === 'trash' ? initialTab : 'admin'
  );
  const [divorceCount, setDivorceCount] = useState<number>(0);
  const [trashCount, setTrashCount] = useState<number>(0);
  const [trashItems, setTrashItems] = useState<TrashedApplicationItem[]>([]);
  const [trashTypeFilter, setTrashTypeFilter] = useState<'all' | 'marriage' | 'divorce'>('all');
  const [trashSchemaMissing, setTrashSchemaMissing] = useState<boolean>(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const hasPurgedTrashRef = React.useRef(false);
  const [creatorCounts, setCreatorCounts] = useState<{
    all: number;
    admin: number;
    agent: number;
    user: number;
  }>({ all: 0, admin: 0, agent: 0, user: 0 });
  const [agentsMap, setAgentsMap] = useState<AgentMap>({});

  const handleTabChange = (tabId: CreatorTabType) => {
    setCreatorFilter(tabId);
    if (tabId === 'divorce' || tabId === 'trash') {
      setSearchParams({ tab: tabId });
    } else {
      setSearchParams({});
    }
  };
  const [clients, setClients] = useState<ClientWithApplication[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearchTerm = useDebounce(searchTerm, 400);
  const [verifiedFilter, setVerifiedFilter] = useState<string>('all'); // 'all', 'verified', 'unverified', 'rejected', 'draft'
  const [isLoading, setIsLoading] = useState(true);
  const [isFetching, setIsFetching] = useState(false);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [totalCount, setTotalCount] = useState(0);
  const [certificatesMap, setCertificatesMap] = useState<Record<string, Certificate | null>>({});
  const [generatingCert, setGeneratingCert] = useState<string | null>(null);
  const [verifyModalState, setVerifyModalState] = useState<{
    isOpen: boolean;
    applicationId: string;
    certificateNumber?: string;
    registrationDate?: string;
    registrarName?: string;
    certificateDetails?: CertificateDetails;
    marriageDate?: string;
    groomDob?: string;
    brideDob?: string;
  }>({
    isOpen: false,
    applicationId: '',
  });

  const [deleteModalState, setDeleteModalState] = useState<{
    isOpen: boolean;
    applicationId: string;
    groomName?: string;
    brideName?: string;
    status?: string;
    applicationType?: 'marriage' | 'divorce';
    mode?: 'trash' | 'permanent';
  }>({
    isOpen: false,
    applicationId: '',
  });

  const [divorceApplications, setDivorceApplications] = useState<DivorceApplication[]>([]);
  const [verifyDivorceModalState, setVerifyDivorceModalState] = useState<{
    isOpen: boolean;
    applicationId: string;
    certificateNumber?: string;
    registrationDate?: string;
    registrarName?: string;
    certificateDetails?: CertificateDetails;
    divorceDate?: string;
    divorceType?: string;
    talaqDate1?: string;
    talaqDate2?: string;
    talaqDate3?: string;
  }>({
    isOpen: false,
    applicationId: '',
  });

  const [commentModalState, setCommentModalState] = useState<{
    isOpen: boolean;
    applicationId: string;
    comment: string;
  }>({
    isOpen: false,
    applicationId: '',
    comment: '',
  });

  const loadClients = useCallback(async (
    targetPage: number = page,
    targetLimit: number = limit,
    targetCreator: CreatorTabType = creatorFilter
  ) => {
    if (targetCreator === 'trash') {
      setIsFetching(true);
      try {
        if (!hasPurgedTrashRef.current && user) {
          hasPurgedTrashRef.current = true;
          const purged = await adminService
            .purgeExpiredTrashedApplications(user.id, user.name || user.email || 'Admin')
            .catch(() => ({ purgedMarriage: 0, purgedDivorce: 0 }));
          const totalPurged = purged.purgedMarriage + purged.purgedDivorce;
          if (totalPurged > 0) {
            showToast(`Auto-removed ${totalPurged} expired application(s) older than 30 days from Trash.`, 'info');
          }
        }
        const { data: trashed, count, schemaMissing } = await adminService.getTrashedApplications(
          targetPage,
          targetLimit,
          { search: debouncedSearchTerm, type: trashTypeFilter }
        );
        setTrashItems(trashed);
        setTotalCount(count);
        setTrashSchemaMissing(Boolean(schemaMissing));
      } catch (error) {
        console.error('Failed to load trashed applications:', error);
        showToast('Failed to load trashed applications', 'error');
      } finally {
        setIsLoading(false);
        setIsFetching(false);
      }
      return;
    }
    if (targetCreator === 'divorce') {
      setIsFetching(true);
      try {
        const { data: dApps, count } = await adminService.getDivorceApplications(targetPage, targetLimit, {
          search: debouncedSearchTerm,
          verified: verifiedFilter,
        });
        setDivorceApplications(dApps);
        setTotalCount(count);
      } catch (error) {
        console.error('Failed to load divorce applications:', error);
        showToast('Failed to load divorce applications', 'error');
      } finally {
        setIsLoading(false);
        setIsFetching(false);
      }
      return;
    }
    setIsFetching(true);
    try {
      const { data: applications, count } = await adminService.getApplications(targetPage, targetLimit, {
        search: debouncedSearchTerm,
        verified: verifiedFilter,
        creatorType: targetCreator,
      });

      setTotalCount(count);

      // Get unique user IDs from currently loaded applications
      const userIds = [...new Set(applications.map(app => app.userId))];

      // Fetch user emails in batch
      const emailMap = userIds.length > 0 ? await adminService.getUserEmails(userIds) : {};

      // Create client entries for EACH application
      const clientsData: ClientWithApplication[] = applications.map((application) => ({
        userId: application.userId,
        email: emailMap[application.userId] || application.proxyUserEmail || 'N/A',
        application,
      }));

      setClients(clientsData);

      // Fetch certificates for verified applications in 1 single batch query
      const verifiedAppIds = clientsData
        .filter(client => client.application?.verified && client.application?.id)
        .map(client => client.application!.id);

      if (verifiedAppIds.length > 0) {
        const certMap = await certificateService.getCertificatesByApplicationIds(verifiedAppIds);
        setCertificatesMap(certMap);
      } else {
        setCertificatesMap({});
      }
    } catch (error) {
      console.error('Failed to load clients:', error);
      showToast('Failed to load clients', 'error');
    } finally {
      setIsLoading(false);
      setIsFetching(false);
    }
  }, [page, limit, debouncedSearchTerm, verifiedFilter, creatorFilter, trashTypeFilter, user, showToast]);

  const loadCreatorCounts = useCallback(async () => {
    try {
      const counts = await adminService.getApplicationCreatorCounts();
      setCreatorCounts(counts);
      const [divorceStats, trashCounts, agentsList] = await Promise.all([
        adminService.getDivorceApplicationStats().catch(() => ({ total: 0 })),
        adminService.getTrashCounts().catch(() => ({ marriage: 0, divorce: 0, total: 0, schemaMissing: false })),
        adminService.getAgents().catch(() => []),
      ]);
      setDivorceCount(divorceStats.total || 0);
      setTrashCount(trashCounts.total || 0);
      setAgentsMap(buildAgentMap(agentsList));
      if (trashCounts.schemaMissing !== undefined) {
        setTrashSchemaMissing(Boolean(trashCounts.schemaMissing));
      }
    } catch (error) {
      console.error('Failed to load creator counts:', error);
    }
  }, []);

  // Reset page to 1 whenever search, verifiedFilter, creatorFilter, or trashTypeFilter changes
  useEffect(() => {
    setPage(1);
  }, [debouncedSearchTerm, verifiedFilter, creatorFilter, trashTypeFilter]);

  // Load clients when page, limit, debouncedSearchTerm, verifiedFilter, creatorFilter, or trashTypeFilter changes
  useEffect(() => {
    loadClients(page, limit, creatorFilter);
  }, [page, limit, debouncedSearchTerm, verifiedFilter, creatorFilter, trashTypeFilter, loadClients]);

  // Load creator counts initially
  useEffect(() => {
    loadCreatorCounts();
  }, [loadCreatorCounts]);

  const handleVerifyDivorce = async (
    certificateNumber: string,
    registrationDate: string,
    registrarName: string,
    certificateDetails: CertificateDetails,
    talaqDates?: { talaqDate1?: string; talaqDate2?: string; talaqDate3?: string },
    divorceDate?: string
  ) => {
    if (!user) return;
    try {
      await adminService.verifyDivorceApplication(
        verifyDivorceModalState.applicationId,
        user.id,
        user.name || user.email,
        certificateNumber,
        registrationDate,
        registrarName,
        certificateDetails,
        talaqDates,
        divorceDate
      );
      showToast('Divorce application verified successfully', 'success');
      setVerifyDivorceModalState({ isOpen: false, applicationId: '' });
      await loadClients(page, limit, 'divorce');
      await loadCreatorCounts();
    } catch (error: any) {
      showToast(error.message || 'Failed to verify divorce application', 'error');
      throw error;
    }
  };

  const handleUnverifyDivorce = async (applicationId: string) => {
    if (!user) return;
    try {
      await adminService.unverifyDivorceApplication(
        applicationId,
        user.id,
        user.name || user.email || 'Admin User'
      );
      showToast('Divorce application unverified', 'success');
      await loadClients(page, limit, 'divorce');
      await loadCreatorCounts();
    } catch (error) {
      showToast('Failed to unverify divorce application', 'error');
      console.error('Failed to unverify divorce:', error);
    }
  };

  const handleViewDivorceCert = async (app: DivorceApplication) => {
    try {
      await viewDivorceCertificate(app);
    } catch (error) {
      console.error('Failed to view divorce certificate:', error);
      showToast('Failed to view certificate preview', 'error');
    }
  };

  const handleDownloadDivorceCert = async (app: DivorceApplication) => {
    try {
      await downloadDivorceCertificate(app);
      showToast('Divorce certificate downloaded successfully', 'success');
    } catch (error) {
      console.error('Failed to download divorce certificate:', error);
      showToast('Failed to download certificate', 'error');
    }
  };

  const handleUpdateComment = async () => {
    if (!user) return;
    try {
      const trimmedComment = commentModalState.comment.trim();
      if (creatorFilter === 'divorce') {
        await adminService.updateDivorceApplicationComment(
          commentModalState.applicationId,
          trimmedComment,
          user.id,
          user.name || user.email
        );
        setDivorceApplications(prev => prev.map(a => a.id === commentModalState.applicationId ? { ...a, adminComment: trimmedComment || undefined } : a));
      } else {
        await adminService.updateApplicationComment(
          commentModalState.applicationId,
          trimmedComment,
          user.id,
          user.name || user.email
        );
        setClients(prev => prev.map(c => {
          if (c.application?.id === commentModalState.applicationId) {
            return {
              ...c,
              application: {
                ...c.application,
                adminComment: trimmedComment || undefined,
              },
            };
          }
          return c;
        }));
      }
      showToast('Note updated successfully', 'success');

      setCommentModalState({ isOpen: false, applicationId: '', comment: '' });
      if (verifiedFilter === 'noted' && !trimmedComment) {
        await loadClients(page, limit, creatorFilter);
      }
    } catch (error: any) {
      showToast(error.message || 'Failed to update note', 'error');
    }
  };

  const handleVerify = async (certificateNumber: string, registrationDate: string, registrarName: string, certificateDetails: CertificateDetails) => {
    if (!user) return;

    try {
      await adminService.verifyApplication(
        verifyModalState.applicationId,
        user.id,
        user.name || user.email,
        certificateNumber,
        registrationDate,
        registrarName,
        certificateDetails
      );
      showToast('Application verified successfully', 'success');
      setVerifyModalState({ isOpen: false, applicationId: '' });
      await loadClients(page, limit, creatorFilter);
      await loadCreatorCounts();
    } catch (error: any) {
      showToast(error.message || 'Failed to verify application', 'error');
      throw error;
    }
  };

  const handleUnverify = async (applicationId: string) => {
    if (!user) return;
    try {
      await adminService.unverifyApplication(
        applicationId,
        user.id,
        user.name || user.email || 'Admin User'
      );
      showToast('Application unverified', 'success');
      await loadClients(page, limit, creatorFilter);
      await loadCreatorCounts();
    } catch (error) {
      showToast('Failed to unverify application', 'error');
      console.error('Failed to unverify:', error);
    }
  };

  const handleGenerateCertificate = async (applicationId: string) => {
    if (!user) return;
    setGeneratingCert(applicationId);
    try {
      await adminService.generateCertificate(
        applicationId,
        user.id,
        user.name || user.email
      );
      showToast('Certificate generated successfully', 'success');
      const cert = await certificateService.getCertificateByApplicationId(applicationId);
      setCertificatesMap(prev => ({
        ...prev,
        [applicationId]: cert || null,
      }));
    } catch (error: any) {
      showToast(error.message || 'Failed to generate certificate', 'error');
    } finally {
      setGeneratingCert(null);
    }
  };

  const handleViewCertificate = async (application: Application) => {
    try {
      await viewCertificate(application);
    } catch (error) {
      console.error('Failed to open certificate:', error);
      showToast('Failed to open certificate preview', 'error');
    }
  };

  const handleDownloadCertificate = async (application: Application) => {
    try {
      await downloadCertificate(application);
      showToast('Certificate downloaded successfully', 'success');
    } catch (error) {
      console.error('Failed to download certificate:', error);
      showToast('Failed to download certificate', 'error');
    }
  };

  const handleDeleteApplication = async (applicationId: string) => {
    if (!user) return;

    const targetType = deleteModalState.applicationType || (creatorFilter === 'divorce' ? 'divorce' : 'marriage');
    const isPermanent = deleteModalState.mode === 'permanent';

    try {
      if (isPermanent) {
        if (targetType === 'divorce') {
          await adminService.permanentlyDeleteDivorceApplication(applicationId, user.id, user.name || user.email);
        } else {
          await adminService.permanentlyDeleteApplication(applicationId, user.id, user.name || user.email);
        }
        showToast('Application permanently deleted', 'success');
      } else {
        if (targetType === 'divorce') {
          await adminService.moveDivorceApplicationToTrash(applicationId, user.id, user.name || user.email);
        } else {
          await adminService.moveApplicationToTrash(applicationId, user.id, user.name || user.email);
        }
        showToast('Application moved to Trash (kept for 30 days)', 'success');
      }
      setDeleteModalState(prev => ({ ...prev, isOpen: false }));
      await loadClients(page, limit, creatorFilter);
      await loadCreatorCounts();
    } catch (error: any) {
      showToast(error.message || 'Failed to delete application', 'error');
      throw error;
    }
  };

  const handleRestoreApplication = async (item: TrashedApplicationItem) => {
    if (!user) return;
    setRestoringId(item.id);
    try {
      if (item.kind === 'divorce') {
        await adminService.restoreDivorceApplication(item.id, user.id, user.name || user.email);
      } else {
        await adminService.restoreApplication(item.id, user.id, user.name || user.email);
      }
      showToast('Application restored successfully', 'success');
      await loadClients(page, limit, 'trash');
      await loadCreatorCounts();
    } catch (error: any) {
      showToast(error.message || 'Failed to restore application', 'error');
    } finally {
      setRestoringId(null);
    }
  };

  const handleBlockedDelete = () => {
    showToast('Cannot delete a verified application. Please unverify it first.', 'error');
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / limit));

  const getPageNumbers = () => {
    const pages: (number | string)[] = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      if (page <= 4) {
        pages.push(1, 2, 3, 4, 5, '...', totalPages);
      } else if (page >= totalPages - 3) {
        pages.push(1, '...', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages);
      } else {
        pages.push(1, '...', page - 1, page, page + 1, '...', totalPages);
      }
    }
    return pages;
  };

  const getStatusBadge = (status: string) => {
    const variants: Record<string, 'success' | 'warning' | 'error' | 'info'> = {
      approved: 'success',
      submitted: 'info',
      under_review: 'warning',
      rejected: 'error',
      draft: 'warning',
    };
    return <Badge variant={variants[status] || 'info'}>{status}</Badge>;
  };

  const getCreatorBadge = (application: Application | null) => {
    if (!application) {
      return <Badge variant="default" className="!text-[10px]">Unknown</Badge>;
    }
    if (application.isAgentApplication || application.agentId) {
      const agentInfo = application.agentId ? agentsMap[application.agentId] : undefined;
      const realName = agentInfo?.name || application.agentName;
      const nickname = agentInfo?.nickname || undefined;
      const fullLabel = formatAgentNameWithNickname(realName, nickname);
      return (
        <div className="flex flex-col items-start gap-1">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200">
            <Briefcase size={11} className="flex-shrink-0" />
            Agent
          </span>
          {(realName || nickname) && (
            <div className="flex flex-col items-start gap-0.5 max-w-[260px]" title={fullLabel}>
              {realName && (
                <span className="text-[20px] leading-tight text-purple-700 font-bold break-words">
                  {realName}
                </span>
              )}
              {nickname && (
                <span className="text-[20px] leading-tight text-purple-900 bg-purple-100 border border-purple-200 px-2 py-0.5 rounded-md font-bold break-words">
                  ({nickname})
                </span>
              )}
            </div>
          )}
        </div>
      );
    }
    if (application.isProxyApplication || application.createdByAdminId) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
          <ShieldCheck size={11} className="flex-shrink-0" />
          Admin
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
        <UserCheck size={11} className="flex-shrink-0" />
        Direct Citizen
      </span>
    );
  };

  const tabs: Array<{
    id: CreatorTabType;
    label: string;
    icon: React.ReactNode;
    count: number;
    badgeColor: string;
    description: string;
  }> = [
      {
        id: 'admin',
        label: 'Admin Created',
        icon: <ShieldCheck size={16} className={creatorFilter === 'admin' ? 'text-blue-600' : 'text-gray-400'} />,
        count: creatorCounts.admin,
        badgeColor: creatorFilter === 'admin' ? 'bg-blue-100 text-blue-800 border border-blue-200' : 'bg-gray-200/70 text-gray-700',
        description: 'Applications created directly by Administrator on behalf of clients (Proxy)',
      },
      {
        id: 'agent',
        label: 'Agent Created',
        icon: <Briefcase size={16} className={creatorFilter === 'agent' ? 'text-purple-600' : 'text-gray-400'} />,
        count: creatorCounts.agent,
        badgeColor: creatorFilter === 'agent' ? 'bg-purple-100 text-purple-800 border border-purple-200' : 'bg-gray-200/70 text-gray-700',
        description: 'Applications submitted and managed by registered field agents',
      },
      {
        id: 'user',
        label: 'Direct Users',
        icon: <UserCheck size={16} className={creatorFilter === 'user' ? 'text-emerald-600' : 'text-gray-400'} />,
        count: creatorCounts.user,
        badgeColor: creatorFilter === 'user' ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : 'bg-gray-200/70 text-gray-700',
        description: 'Applications registered and submitted directly by citizens online',
      },
      {
        id: 'all',
        label: 'All Applications',
        icon: <Layers size={16} className={creatorFilter === 'all' ? 'text-gold-600' : 'text-gray-400'} />,
        count: creatorCounts.all,
        badgeColor: creatorFilter === 'all' ? 'bg-gold-100 text-gold-800 border border-gold-200' : 'bg-gray-200/70 text-gray-700',
        description: 'Consolidated overview of all applications across all sources',
      },
      {
        id: 'divorce',
        label: 'Divorce Applications',
        icon: <FileX size={16} className={creatorFilter === 'divorce' ? 'text-rose-600' : 'text-gray-400'} />,
        count: divorceCount,
        badgeColor: creatorFilter === 'divorce' ? 'bg-rose-100 text-rose-800 border border-rose-200' : 'bg-gray-200/70 text-gray-700',
        description: 'Applications registered for divorce verification and certificate issuance',
      },
      {
        id: 'trash',
        label: 'Trash',
        icon: <Trash2 size={16} className={creatorFilter === 'trash' ? 'text-red-600' : 'text-gray-400'} />,
        count: trashCount,
        badgeColor: creatorFilter === 'trash' ? 'bg-red-100 text-red-800 border border-red-200' : 'bg-gray-200/70 text-gray-700',
        description: 'Deleted applications stored for 30 days before permanent deletion',
      },
    ];

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-gold-500"></div>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 sm:mb-6 lg:mb-8">
        <div className="flex items-center gap-2 sm:gap-4 mb-2 sm:mb-3 lg:mb-4">
          <Button
            variant="ghost"
            onClick={() => navigate('/admin')}
            className="flex-shrink-0 !text-xs sm:!text-sm !px-2 sm:!px-3"
            size="sm"
          >
            <ArrowLeft size={14} className="sm:w-4 sm:h-4 mr-1 sm:mr-2" />
            Back
          </Button>
        </div>
        <h1 className="font-serif text-xl sm:text-2xl lg:text-3xl xl:text-4xl font-bold text-gray-900 mb-1 sm:mb-2">Clients/ Applications</h1>
        <p className="text-xs sm:text-sm text-gray-600">Unified registry for marriage clients and divorce applications</p>
      </div>

      {/* Browser Tab Filter System */}
      <div className="mb-4 sm:mb-6">
        {/* Browser Tabs Header Bar */}
        <div className="bg-slate-100/90 border border-slate-200/90 rounded-t-2xl px-2 sm:px-3 pt-2 pb-0 flex items-end justify-between overflow-x-auto no-scrollbar shadow-xs">
          <div className="flex items-end gap-1 sm:gap-2 min-w-max">
            {tabs.map((tab) => {
              const isActive = creatorFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleTabChange(tab.id)}
                  className={`group relative flex items-center gap-2 sm:gap-2.5 px-3.5 sm:px-5 py-2.5 sm:py-3 rounded-t-xl transition-all duration-150 select-none text-xs sm:text-sm font-medium ${isActive
                    ? 'bg-white text-gray-900 border-t-2 border-t-gold-500 border-x border-slate-200/90 shadow-[0_-2px_8px_rgba(0,0,0,0.04)] font-semibold z-10 -mb-[1px]'
                    : 'bg-slate-200/50 hover:bg-slate-200/90 text-gray-600 hover:text-gray-900 border border-transparent'
                    }`}
                >
                  <span className="flex-shrink-0">{tab.icon}</span>
                  <span className="truncate">{tab.label}</span>
                  <span
                    className={`ml-0.5 text-[10px] sm:text-xs font-bold px-2 py-0.5 rounded-full transition-colors ${tab.badgeColor}`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Browser Toolbar / Filter Controls */}
        <div className="bg-white border border-slate-200/90 border-t-0 rounded-b-2xl p-3 sm:p-4 lg:p-5 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-gray-100">
            <div className="flex items-center gap-2">
              <span className={`w-2 h-2 rounded-full ${creatorFilter === 'trash' ? 'bg-red-500' : creatorFilter === 'divorce' ? 'bg-rose-500' : 'bg-gold-500'} animate-pulse`}></span>
              <p className="text-xs text-gray-600 font-medium">
                {tabs.find(t => t.id === creatorFilter)?.description}
              </p>
            </div>
            <div className="text-[11px] sm:text-xs text-gray-500">
              Filtered View:{' '}
              <span className="font-semibold text-gray-800">
                {tabs.find(t => t.id === creatorFilter)?.label} ({totalCount})
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 sm:gap-3 lg:gap-4 mt-3">
            <div className="flex-1 min-w-0">
              <Input
                placeholder={
                  creatorFilter === 'trash'
                    ? "Search trashed applications by name, email, phone, ID or note..."
                    : creatorFilter === 'divorce'
                    ? "Search by husband/wife name, email, phone or certificate..."
                    : "Search by groom/bride name, email or phone..."
                }
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                leftIcon={<Search size={16} className="sm:w-5 sm:h-5" />}
              />
            </div>
            {creatorFilter === 'trash' ? (
              <select
                value={trashTypeFilter}
                onChange={(e) => setTrashTypeFilter(e.target.value as 'all' | 'marriage' | 'divorce')}
                className="px-3 sm:px-4 py-2 sm:py-2.5 lg:py-3 rounded-lg sm:rounded-xl border border-gray-200 focus:border-gold-500 focus:ring-2 focus:ring-gold-500 focus:outline-none text-xs sm:text-sm w-full sm:w-auto bg-white"
              >
                <option value="all">All Deleted</option>
                <option value="marriage">Marriage Applications</option>
                <option value="divorce">Divorce Applications</option>
              </select>
            ) : (
              <select
                value={verifiedFilter}
                onChange={(e) => setVerifiedFilter(e.target.value)}
                className="px-3 sm:px-4 py-2 sm:py-2.5 lg:py-3 rounded-lg sm:rounded-xl border border-gray-200 focus:border-gold-500 focus:ring-2 focus:ring-gold-500 focus:outline-none text-xs sm:text-sm w-full sm:w-auto bg-white"
              >
                <option value="all">All Verification</option>
                <option value="verified">Verified</option>
                <option value="unverified">Unverified</option>
                {creatorFilter !== 'divorce' && <option value="rejected">Rejected Documents</option>}
                <option value="draft">Draft</option>
                <option value="noted">Noted</option>
              </select>
            )}
          </div>
        </div>
      </div>

      <Card className="p-3 sm:p-4 lg:p-6">
        {creatorFilter === 'trash' && (
          <div className={`mb-4 rounded-xl border p-3 sm:p-4 text-xs sm:text-sm ${trashSchemaMissing ? 'bg-amber-50 border-amber-300 text-amber-900' : 'bg-red-50/70 border-red-200 text-red-900'}`}>
            <div className="flex items-start gap-2.5">
              <AlertTriangle size={18} className={`${trashSchemaMissing ? 'text-amber-600' : 'text-red-600'} shrink-0 mt-0.5`} />
              <div className="space-y-1">
                {trashSchemaMissing ? (
                  <>
                    <p className="font-semibold">Database setup required for 30-day Trash</p>
                    <p className="text-xs leading-relaxed">
                      Please run the SQL migration file <code className="px-1.5 py-0.5 bg-amber-100 rounded font-mono">supabase/trash_applications.sql</code> in your Supabase SQL Editor to enable moving deleted applications to Trash, restoring them, and automatic 30-day retention.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-semibold">30-Day Trash Retention Policy</p>
                    <p className="text-xs leading-relaxed">
                      Deleted unverified applications are stored here for <strong>30 days</strong> before automatic permanent removal. You can restore an application anytime within 30 days or permanently delete it using captcha verification.
                    </p>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
        {isFetching && (
          <div className="flex items-center justify-center py-2 mb-3 text-xs text-gold-700 bg-gold-50/80 rounded-lg animate-pulse">
            <Loader2 size={14} className="animate-spin mr-1.5" />
            Loading applications...
          </div>
        )}
        {/* Mobile Card View */}
        <div className={`block sm:hidden space-y-3 transition-opacity ${isFetching ? 'opacity-60' : ''}`}>
          {creatorFilter === 'trash' ? (
            trashItems.map((item) => {
              const isExpiringSoon = item.daysRemaining <= 7;
              return (
                <Card key={`${item.kind}-${item.id}`} className="p-4 border border-red-100 bg-red-50/20 shadow-sm space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-col gap-1">
                      <span className={`inline-flex items-center gap-1 w-fit px-2 py-0.5 rounded-full text-[10px] font-semibold border ${item.kind === 'divorce' ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-blue-50 text-blue-700 border-blue-200'}`}>
                        {item.kind === 'divorce' ? <FileX size={11} /> : <FileText size={11} />}
                        {item.kind === 'divorce' ? 'Divorce' : 'Marriage'}
                      </span>
                      {getStatusBadge(item.status)}
                      {item.kind === 'marriage' && (item.application as Application).agentId && (
                        <span className="text-[20px] leading-tight font-bold text-purple-700 break-words mt-1">
                          {formatAgentNameWithNickname(
                            agentsMap[(item.application as Application).agentId!]?.name || (item.application as Application).agentName,
                            agentsMap[(item.application as Application).agentId!]?.nickname
                          )}
                        </span>
                      )}
                    </div>
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${isExpiringSoon ? 'bg-red-100 text-red-700 border-red-300' : 'bg-amber-50 text-amber-800 border-amber-200'}`}>
                      <Clock size={11} />
                      {item.daysRemaining === 0 ? 'Expires today' : `${item.daysRemaining}d left`}
                    </span>
                  </div>

                  {item.adminComment && (
                    <div className="bg-amber-50 border border-amber-200/60 rounded-xl p-2.5">
                      <div className="flex items-start gap-2">
                        <StickyNote size={12} className="text-amber-700 fill-amber-300/50 mt-0.5 shrink-0" />
                        <p className="text-xs text-amber-900 font-medium">{item.adminComment}</p>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2 bg-white rounded-xl p-2.5 border border-gray-100">
                    <div className="min-w-0">
                      <p className="text-[9px] text-gray-500 uppercase tracking-wide mb-0.5">{item.kind === 'divorce' ? 'Husband' : 'Groom'}</p>
                      <p className="text-xs font-semibold text-gray-900 truncate">🤵 {item.primaryName}</p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[9px] text-gray-500 uppercase tracking-wide mb-0.5">{item.kind === 'divorce' ? 'Wife' : 'Bride'}</p>
                      <p className="text-xs font-semibold text-gray-900 truncate">👰 {item.secondaryName}</p>
                    </div>
                  </div>

                  <div className="text-[11px] text-gray-600 space-y-1 bg-white/80 rounded-lg p-2.5 border border-gray-100">
                    <p className="truncate"><span className="text-gray-400">Email:</span> {item.email}</p>
                    <p><span className="text-gray-400">Deleted:</span> {safeFormatDateObject(new Date(item.deletedAt), 'dd-MM-yyyy hh:mm a')}</p>
                    {item.deletedByName && (
                      <p><span className="text-gray-400">By:</span> {item.deletedByName}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2 pt-2 border-t border-gray-100">
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={restoringId === item.id}
                      isLoading={restoringId === item.id}
                      className="!text-[11px] !px-3 !py-1.5 !rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 flex-1"
                      onClick={() => handleRestoreApplication(item)}
                    >
                      <RotateCcw size={14} className="mr-1" />
                      Restore
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="!text-[11px] !px-3 !py-1.5 !rounded-lg bg-red-50 hover:bg-red-100 text-red-600 flex-1"
                      onClick={() => {
                        setDeleteModalState({
                          isOpen: true,
                          applicationId: item.id,
                          groomName: item.primaryName,
                          brideName: item.secondaryName,
                          status: item.status,
                          applicationType: item.kind,
                          mode: 'permanent',
                        });
                      }}
                    >
                      <Trash2 size={14} className="mr-1" />
                      Delete Forever
                    </Button>
                  </div>
                </Card>
              );
            })
          ) : creatorFilter === 'divorce' ? (
            divorceApplications.map((app) => {
              const husbandName = app.userDetails
                ? `${app.userDetails.firstName}${app.userDetails.lastName ? ' ' + app.userDetails.lastName : ''}`
                : '-';
              const wifeName = app.partnerForm
                ? `${app.partnerForm.firstName}${app.partnerForm.lastName ? ' ' + app.partnerForm.lastName : ''}`
                : '-';
              const husbandPhone = app.userDetails?.mobileNumber || '-';
              const wifePhone = app.partnerForm?.mobileNumber || '-';
              const userEmail = app.proxyUserEmail || app.userDetails?.email || '-';

              return (
                <Card key={app.id} className="p-4 border border-gray-100 shadow-sm hover:shadow-md transition-shadow duration-200">
                  <div className="space-y-3">
                    {/* Header with Status Badge */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <CircularProgress
                          progress={app.progress || 100}
                          size={52}
                        >
                          <div className="w-full h-full rounded-full bg-gradient-to-br from-rose-100 to-rose-200 flex items-center justify-center shadow-sm">
                            <Users size={18} className="text-rose-600" />
                          </div>
                        </CircularProgress>
                        <div>
                          <p className="text-[10px] font-medium text-rose-600 uppercase tracking-wide">Couple</p>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        {getStatusBadge(app.status)}
                        {(app.isAgentApplication || app.agentId) ? (
                          <div className="flex flex-col items-end gap-0.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-purple-50 text-purple-700 border border-purple-200">
                              <Briefcase size={10} />
                              Agent
                            </span>
                            {(agentsMap[app.agentId || '']?.name || app.agentName) && (
                              <span className="text-[20px] leading-tight text-purple-700 font-bold text-right">
                                {agentsMap[app.agentId || '']?.name || app.agentName}
                              </span>
                            )}
                            {agentsMap[app.agentId || '']?.nickname && (
                              <span className="text-[20px] leading-tight text-purple-900 bg-purple-100 border border-purple-200 px-2 py-0.5 rounded-md font-bold">
                                ({agentsMap[app.agentId || '']?.nickname})
                              </span>
                            )}
                          </div>
                        ) : null}
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 uppercase">
                          {app.divorceType || 'Talaq'}
                        </span>
                        {!app.verified && hasPrefilledCertificateDetails(app) && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <Sparkles size={10} />
                            Ready to Verify
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Husband & Wife Names */}
                    {app.adminComment && (
                      <div className="mb-2 bg-amber-50 border border-amber-200/60 rounded-xl p-2.5 shadow-sm">
                        <div className="flex items-start gap-2.5">
                          <div className="bg-amber-100 p-1 rounded-md mt-0.5">
                            <StickyNote size={12} className="text-amber-700 fill-amber-300/50" />
                          </div>
                          <p className="text-xs text-amber-900 leading-relaxed font-medium">
                            {app.adminComment}
                          </p>
                        </div>
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-2 bg-gray-50/80 rounded-xl p-2.5">
                      <div className="min-w-0">
                        <p className="text-[9px] text-gray-500 uppercase tracking-wide mb-0.5">Husband</p>
                        <p className="text-xs font-semibold text-gray-900 truncate">🤵 {husbandName}</p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[9px] text-gray-500 uppercase tracking-wide mb-0.5">Wife</p>
                        <p className="text-xs font-semibold text-gray-900 truncate">👰 {wifeName}</p>
                      </div>
                    </div>

                    {/* Contact Info */}
                    <div className="space-y-1.5">
                      <div className="grid grid-cols-2 gap-2">
                        <div className="bg-gray-50/50 rounded-lg p-2">
                          <p className="text-[9px] text-gray-500 uppercase tracking-wide mb-0.5">Husband Phone</p>
                          <p className="text-xs font-medium text-gray-800">{husbandPhone}</p>
                        </div>
                        <div className="bg-gray-50/50 rounded-lg p-2">
                          <p className="text-[9px] text-gray-500 uppercase tracking-wide mb-0.5">Wife Phone</p>
                          <p className="text-xs font-medium text-gray-800">{wifePhone}</p>
                        </div>
                      </div>
                      <div className="bg-gray-50/50 rounded-lg p-2">
                        <p className="text-[9px] text-gray-500 uppercase tracking-wide mb-0.5">Email</p>
                        <p className="text-xs font-medium text-gray-800 truncate">{userEmail}</p>
                      </div>
                    </div>

                    {/* Status Info Row */}
                    <div className="grid grid-cols-1 gap-2">
                      <div className="text-center p-2 bg-gray-50 rounded-lg">
                        <p className="text-[9px] text-gray-500 uppercase tracking-wide mb-1">Updated</p>
                        <p className="text-[10px] font-medium text-gray-700">
                          {app.lastUpdated
                            ? safeFormatDateObject(new Date(app.lastUpdated), 'dd-MM-yyyy')
                            : '-'
                          }
                        </p>
                      </div>
                    </div>

                    {/* Status with Verification */}
                    <div className="bg-gray-50 rounded-lg p-2">
                      <p className="text-[9px] text-gray-500 uppercase tracking-wide mb-1.5">Status</p>
                      <div className="flex items-center justify-center gap-2">
                        {getStatusBadge(app.status)}
                        <Badge variant={app.verified ? 'success' : 'default'} className="!text-[9px] !px-1.5">
                          {app.verified ? '✓ Verified' : 'Unverified'}
                        </Badge>
                      </div>
                    </div>

                    {/* Action buttons */}
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-gray-100">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="!text-[11px] !px-3 !py-1.5 !rounded-lg bg-gold-50 hover:bg-gold-100 text-gold-700 flex-1"
                        onClick={() => navigate(`/admin/divorce/applications/${app.id}`)}
                      >
                        <Eye size={14} className="mr-1" />
                        View
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className={`!text-[11px] !px-3 !py-1.5 !rounded-lg ${app.adminComment ? 'bg-amber-50 text-amber-700 hover:bg-amber-100' : 'bg-gray-50 text-gray-700 hover:bg-gray-100'} flex-1`}
                        onClick={() => {
                          setCommentModalState({
                            isOpen: true,
                            applicationId: app.id,
                            comment: app.adminComment || '',
                          });
                        }}
                      >
                        <StickyNote size={14} className={`mr-1 ${app.adminComment ? 'fill-current' : ''}`} />
                        {app.adminComment ? 'Edit Note' : 'Add Note'}
                      </Button>
                      {app.verified ? (
                        <>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="!text-[11px] !px-3 !py-1.5 !rounded-lg bg-red-50 hover:bg-red-100 text-red-600 flex-1"
                            onClick={() => handleUnverifyDivorce(app.id)}
                          >
                            <XCircle size={14} className="mr-1" />
                            Unverify
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="!text-[11px] !px-3 !py-1.5 !rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 flex-1"
                            onClick={() => handleViewDivorceCert(app)}
                          >
                            <FileText size={14} className="mr-1" />
                            View Cert
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="!text-[11px] !px-3 !py-1.5 !rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 flex-1"
                            onClick={() => handleDownloadDivorceCert(app)}
                          >
                            <FileCheck size={14} className="mr-1" />
                            Download
                          </Button>
                        </>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="!text-[11px] !px-3 !py-1.5 !rounded-lg bg-green-50 hover:bg-green-100 text-green-700 flex-1"
                          onClick={() => {
                            setVerifyDivorceModalState({
                              isOpen: true,
                              applicationId: app.id,
                              certificateNumber: app.certificateNumber,
                              registrationDate: app.registrationDate,
                              registrarName: app.registrarName,
                              certificateDetails: app.certificateDetails,
                              divorceDate: app.divorceDate,
                              divorceType: app.divorceType,
                              talaqDate1: app.talaqDate1 || (app.declarations as any)?.talaqDate1,
                              talaqDate2: app.talaqDate2 || (app.declarations as any)?.talaqDate2,
                              talaqDate3: app.talaqDate3 || (app.declarations as any)?.talaqDate3,
                            });
                          }}
                        >
                          <CheckCircle size={14} className="mr-1" />
                          Verify
                        </Button>
                      )}
                      {!app.verified ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="!text-[11px] !px-3 !py-1.5 !rounded-lg bg-red-50 hover:bg-red-100 text-red-600 flex-1"
                          onClick={() => {
                            setDeleteModalState({
                              isOpen: true,
                              applicationId: app.id,
                              groomName: husbandName,
                              brideName: wifeName,
                              status: app.status,
                              applicationType: 'divorce',
                              mode: 'trash',
                            });
                          }}
                        >
                          <Trash2 size={14} className="mr-1" />
                          Delete
                        </Button>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="!text-[11px] !px-3 !py-1.5 !rounded-lg bg-gray-100 text-gray-400 hover:bg-gray-200/70 flex-1"
                          onClick={handleBlockedDelete}
                          title="Unverify this application first before deleting"
                        >
                          <Lock size={13} className="mr-1" />
                          Delete
                        </Button>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })
          ) : (
            clients.map((client) => {
              const groomName = client.application?.userDetails
                ? `${client.application.userDetails.firstName}${client.application.userDetails.lastName ? ' ' + client.application.userDetails.lastName : ''}`
                : '-';
              const brideName = client.application?.partnerForm
                ? `${client.application.partnerForm.firstName}${client.application.partnerForm.lastName ? ' ' + client.application.partnerForm.lastName : ''}`
                : '-';
              const groomPhone = client.application?.userDetails?.mobileNumber || '-';
              const bridePhone = client.application?.partnerForm?.mobileNumber || '-';
              const userEmail = client.email || '-';

              return (
                <Card key={client.application?.id || client.userId} className="p-4 border border-gray-100 shadow-sm hover:shadow-md transition-shadow duration-200">
                  <div className="space-y-3">
                    {/* Header with Status Badge */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <CircularProgress
                          progress={client.application?.progress || 0}
                          size={52}
                        >
                          <div className="w-full h-full rounded-full bg-gradient-to-br from-gold-100 to-gold-200 flex items-center justify-center shadow-sm">
                            <Users size={18} className="text-gold-600" />
                          </div>
                        </CircularProgress>
                        <div>
                          <p className="text-[10px] font-medium text-gold-600 uppercase tracking-wide">Couple</p>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        {client.application
                          ? getStatusBadge(client.application.status)
                          : <Badge variant="default" className="!text-[10px]">No App</Badge>
                        }
                        {getCreatorBadge(client.application)}
                      </div>
                    </div>

                    {/* Groom & Bride Names */}
                    {client.application?.adminComment && (
                      <div className="mb-2 bg-amber-50 border border-amber-200/60 rounded-xl p-2.5 shadow-sm">
                        <div className="flex items-start gap-2.5">
                          <div className="bg-amber-100 p-1 rounded-md mt-0.5">
                            <StickyNote size={12} className="text-amber-700 fill-amber-300/50" />
                          </div>
                          <p className="text-xs text-amber-900 leading-relaxed font-medium">
                            {client.application.adminComment}
                          </p>
                        </div>
                      </div>
                    )}
                    <div className="bg-gray-50 rounded-xl p-3 space-y-2">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
                          <span className="text-xs">🤵</span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-[10px] text-gray-500 uppercase tracking-wide">Groom</p>
                          <p className="font-semibold text-sm text-gray-900 truncate">{groomName}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-full bg-pink-100 flex items-center justify-center flex-shrink-0">
                          <span className="text-xs">👰</span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-[10px] text-gray-500 uppercase tracking-wide">Bride</p>
                          <p className="font-semibold text-sm text-gray-900 truncate">{brideName}</p>
                        </div>
                      </div>
                    </div>

                    {/* Phone & Email */}
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <div className="bg-blue-50/50 rounded-lg p-2">
                          <p className="text-[9px] text-gray-500 uppercase tracking-wide mb-0.5">Groom Phone</p>
                          <p className="text-xs font-medium text-gray-800">{groomPhone}</p>
                        </div>
                        <div className="bg-pink-50/50 rounded-lg p-2">
                          <p className="text-[9px] text-gray-500 uppercase tracking-wide mb-0.5">Bride Phone</p>
                          <p className="text-xs font-medium text-gray-800">{bridePhone}</p>
                        </div>
                      </div>
                      <div className="bg-gray-50/50 rounded-lg p-2">
                        <p className="text-[9px] text-gray-500 uppercase tracking-wide mb-0.5">Email</p>
                        <p className="text-xs font-medium text-gray-800 truncate">{userEmail}</p>
                      </div>
                    </div>

                    {/* Status Info Row */}
                    <div className="grid grid-cols-1 gap-2">
                      <div className="text-center p-2 bg-gray-50 rounded-lg">
                        <p className="text-[9px] text-gray-500 uppercase tracking-wide mb-1">Updated</p>
                        <p className="text-[10px] font-medium text-gray-700">
                          {client.application?.lastUpdated
                            ? safeFormatDateObject(new Date(client.application.lastUpdated), 'dd-MM-yyyy')
                            : '-'
                          }
                        </p>
                      </div>
                    </div>

                    {/* Status with Verification */}
                    <div className="bg-gray-50 rounded-lg p-2">
                      <p className="text-[9px] text-gray-500 uppercase tracking-wide mb-1.5">Status</p>
                      <div className="flex items-center justify-center gap-2">
                        {client.application
                          ? getStatusBadge(client.application.status)
                          : <Badge variant="default" className="!text-[10px]">No App</Badge>
                        }
                        {client.application?.verified !== undefined && (
                          <Badge variant={client.application.verified ? 'success' : 'default'} className="!text-[9px] !px-1.5">
                            {client.application.verified ? '✓ Verified' : 'Unverified'}
                          </Badge>
                        )}
                        {client.application && !client.application.verified && hasPrefilledCertificateDetails(client.application) && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <Sparkles size={9} />
                            Ready to Verify
                          </span>
                        )}
                      </div>
                    </div>


                    <div className="flex flex-wrap gap-2 pt-2 border-t border-gray-100">
                      {client.application && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="!text-[11px] !px-3 !py-1.5 !rounded-lg bg-gold-50 hover:bg-gold-100 text-gold-700 flex-1"
                          onClick={() => {
                            navigate(`/admin/applications/${client.application!.id}`);
                          }}
                        >
                          <Eye size={14} className="mr-1" />
                          View
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        className="!text-[11px] !px-3 !py-1.5 !rounded-lg bg-gray-50 hover:bg-gray-100 text-gray-700 flex-1"
                        onClick={() => navigate(`/admin/chat?userId=${client.userId}`)}
                      >
                        <MessageSquare size={14} className="mr-1" />
                        Message
                      </Button>
                      {client.application && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className={`!text-[11px] !px-3 !py-1.5 !rounded-lg ${client.application.adminComment ? 'bg-amber-50 text-amber-700 hover:bg-amber-100' : 'bg-gray-50 text-gray-700 hover:bg-gray-100'} flex-1`}
                          onClick={() => {
                            setCommentModalState({
                              isOpen: true,
                              applicationId: client.application!.id,
                              comment: client.application!.adminComment || '',
                            });
                          }}
                        >
                          <StickyNote size={14} className={`mr-1 ${client.application.adminComment ? 'fill-current' : ''}`} />
                          {client.application.adminComment ? 'Edit Note' : 'Add Note'}
                        </Button>
                      )}
                      {client.application && client.application.status === 'submitted' && (
                        <>
                          {client.application.verified ? (
                            <>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="!text-[11px] !px-3 !py-1.5 !rounded-lg bg-red-50 hover:bg-red-100 text-red-600 flex-1"
                                onClick={() => handleUnverify(client.application!.id)}
                              >
                                <XCircle size={14} className="mr-1" />
                                Unverify
                              </Button>
                              {!certificatesMap[client.application.id] ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="!text-[11px] !px-3 !py-1.5 !rounded-lg bg-green-50 hover:bg-green-100 text-green-700 flex-1"
                                  disabled={generatingCert === client.application.id}
                                  onClick={() => handleGenerateCertificate(client.application!.id)}
                                >
                                  <FileText size={14} className="mr-1" />
                                  {generatingCert === client.application.id ? 'Generating...' : 'Generate'}
                                </Button>
                              ) : (
                                <>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="!text-[11px] !px-3 !py-1.5 !rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 flex-1"
                                    onClick={() => handleViewCertificate(client.application!)}
                                  >
                                    <FileText size={14} className="mr-1" />
                                    View Cert
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="!text-[11px] !px-3 !py-1.5 !rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 flex-1"
                                    onClick={() => handleDownloadCertificate(client.application!)}
                                  >
                                    <FileCheck size={14} className="mr-1" />
                                    Download
                                  </Button>
                                </>
                              )}
                            </>
                          ) : (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="!text-[11px] !px-3 !py-1.5 !rounded-lg bg-green-50 hover:bg-green-100 text-green-700 flex-1"
                              onClick={() => {
                                setVerifyModalState({
                                  isOpen: true,
                                  applicationId: client.application!.id,
                                  certificateNumber: client.application?.certificateNumber,
                                  registrationDate: client.application?.registrationDate,
                                  registrarName: client.application?.registrarName,
                                  certificateDetails: client.application?.certificateDetails,
                                  marriageDate: (client.application?.declarations as any)?.marriageDate || (client.application?.declarations as any)?.marriageRegistrationDate,
                                  groomDob: (client.application?.userDetails as any)?.dateOfBirth,
                                  brideDob: (client.application?.partnerForm as any)?.dateOfBirth,
                                });
                              }}
                            >
                              <CheckCircle size={14} className="mr-1" />
                              Verify
                            </Button>
                          )}
                        </>
                      )}
                      {client.application && (!client.application.verified ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="!text-[11px] !px-3 !py-1.5 !rounded-lg bg-red-50 hover:bg-red-100 text-red-600 flex-1"
                          onClick={() => {
                            const gName = client.application?.userDetails
                              ? `${client.application.userDetails.firstName}${client.application.userDetails.lastName ? ' ' + client.application.userDetails.lastName : ''}`
                              : undefined;
                            const bName = client.application?.partnerForm
                              ? `${client.application.partnerForm.firstName}${client.application.partnerForm.lastName ? ' ' + client.application.partnerForm.lastName : ''}`
                              : undefined;

                            setDeleteModalState({
                              isOpen: true,
                              applicationId: client.application!.id,
                              groomName: gName,
                              brideName: bName,
                              status: client.application!.status,
                              applicationType: 'marriage',
                              mode: 'trash',
                            });
                          }}
                        >
                          <Trash2 size={14} className="mr-1" />
                          Delete
                        </Button>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="!text-[11px] !px-3 !py-1.5 !rounded-lg bg-gray-100 text-gray-400 hover:bg-gray-200/70 flex-1"
                          onClick={handleBlockedDelete}
                          title="Unverify this application first before deleting"
                        >
                          <Lock size={13} className="mr-1" />
                          Delete
                        </Button>
                      ))}
                    </div>
                  </div>
                </Card>
              );
            })
          )}
        </div>

        {/* Desktop Table View */}
        <div className={`hidden sm:block overflow-x-auto transition-opacity ${isFetching ? 'opacity-60' : ''}`}>
          <table className="w-full">
            <thead>
              {creatorFilter === 'trash' ? (
                <tr className="border-b border-gray-200">
                  <th className="text-left py-2 sm:py-3 px-2 sm:px-4 text-[10px] sm:text-xs lg:text-sm font-semibold text-gray-700">Applicant Details</th>
                  <th className="text-left py-2 sm:py-3 px-2 sm:px-4 text-[10px] sm:text-xs lg:text-sm font-semibold text-gray-700">Phone & Email</th>
                  <th className="text-left py-2 sm:py-3 px-2 sm:px-4 text-[10px] sm:text-xs lg:text-sm font-semibold text-gray-700">Type & Status</th>
                  <th className="text-left py-2 sm:py-3 px-2 sm:px-4 text-[10px] sm:text-xs lg:text-sm font-semibold text-gray-700">Deleted On</th>
                  <th className="text-left py-2 sm:py-3 px-2 sm:px-4 text-[10px] sm:text-xs lg:text-sm font-semibold text-gray-700">Expires In</th>
                  <th className="text-left py-2 sm:py-3 px-2 sm:px-4 text-[10px] sm:text-xs lg:text-sm font-semibold text-gray-700">Actions</th>
                </tr>
              ) : (
                <tr className="border-b border-gray-200">
                  <th className="text-left py-2 sm:py-3 px-2 sm:px-4 text-[10px] sm:text-xs lg:text-sm font-semibold text-gray-700">{creatorFilter === 'divorce' ? 'Husband & Wife' : 'Groom & Bride'}</th>
                  <th className="text-left py-2 sm:py-3 px-2 sm:px-4 text-[10px] sm:text-xs lg:text-sm font-semibold text-gray-700">Phone & Email</th>
                  <th className="text-left py-2 sm:py-3 px-2 sm:px-4 text-[10px] sm:text-xs lg:text-sm font-semibold text-gray-700">Source</th>
                  <th className="text-left py-2 sm:py-3 px-2 sm:px-4 text-[10px] sm:text-xs lg:text-sm font-semibold text-gray-700">Status</th>
                  <th className="text-left py-2 sm:py-3 px-2 sm:px-4 text-[10px] sm:text-xs lg:text-sm font-semibold text-gray-700">Actions</th>
                  <th className="text-left py-2 sm:py-3 px-2 sm:px-4 text-[10px] sm:text-xs lg:text-sm font-semibold text-gray-700">Last Updated</th>
                </tr>
              )}
            </thead>
            <tbody>
              {creatorFilter === 'trash' ? (
                trashItems.map((item) => {
                  const isExpiringSoon = item.daysRemaining <= 7;
                  return (
                    <tr key={`${item.kind}-${item.id}`} className="border-b border-gray-100 hover:bg-red-50/30">
                      <td className="py-2 sm:py-3 lg:py-4 px-2 sm:px-4">
                        <div className="flex flex-col">
                          {item.adminComment && (
                            <div className="mb-1.5 flex items-start gap-1.5 p-1.5 bg-amber-50/80 border border-amber-200/60 rounded-md shadow-sm w-fit max-w-[240px]">
                              <StickyNote size={11} className="mt-0.5 text-amber-600 fill-amber-100 flex-shrink-0" />
                              <span className="text-[10px] text-amber-900 font-medium line-clamp-2 leading-tight" title={item.adminComment}>
                                {item.adminComment}
                              </span>
                            </div>
                          )}
                          <span className="font-medium text-[10px] sm:text-xs lg:text-sm text-gray-900 truncate">🤵 {item.primaryName}</span>
                          <span className="font-medium text-[10px] sm:text-xs lg:text-sm text-gray-900 truncate">👰 {item.secondaryName}</span>
                          <span className="text-[9px] font-mono text-gray-400 mt-0.5 truncate max-w-[220px]" title={item.id}>{item.id}</span>
                        </div>
                      </td>
                      <td className="py-2 sm:py-3 lg:py-4 px-2 sm:px-4">
                        <div className="flex flex-col text-[10px] sm:text-xs lg:text-sm text-gray-600 gap-1">
                          <span className="font-medium">🤵 {item.primaryPhone}</span>
                          <span className="font-medium">👰 {item.secondaryPhone}</span>
                          <span className="truncate text-[9px] sm:text-[10px] lg:text-xs text-gray-500">📧 {item.email}</span>
                        </div>
                      </td>
                      <td className="py-2 sm:py-3 lg:py-4 px-2 sm:px-4">
                        <div className="flex flex-col items-start gap-1.5">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-semibold border ${item.kind === 'divorce' ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-blue-50 text-blue-700 border-blue-200'}`}>
                            {item.kind === 'divorce' ? <FileX size={11} /> : <FileText size={11} />}
                            {item.kind === 'divorce' ? 'Divorce' : 'Marriage'}
                          </span>
                          {getStatusBadge(item.status)}
                          {item.kind === 'marriage' && (item.application as Application).agentId && (
                            <span className="text-[20px] leading-tight font-bold text-purple-700 break-words max-w-[260px]">
                              {formatAgentNameWithNickname(
                                agentsMap[(item.application as Application).agentId!]?.name || (item.application as Application).agentName,
                                agentsMap[(item.application as Application).agentId!]?.nickname
                              )}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2 sm:py-3 lg:py-4 px-2 sm:px-4 text-[10px] sm:text-xs text-gray-600">
                        <div className="flex flex-col gap-0.5">
                          <span className="font-medium text-gray-800">
                            {safeFormatDateObject(new Date(item.deletedAt), 'dd-MM-yyyy')}
                          </span>
                          <span className="text-[10px] text-gray-500">
                            {safeFormatDateObject(new Date(item.deletedAt), 'hh:mm a')}
                          </span>
                          {item.deletedByName && (
                            <span className="text-[10px] text-gray-500 truncate max-w-[140px]" title={item.deletedByName}>
                              by {item.deletedByName}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2 sm:py-3 lg:py-4 px-2 sm:px-4">
                        <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] sm:text-xs font-semibold border ${isExpiringSoon ? 'bg-red-100 text-red-700 border-red-300' : 'bg-amber-50 text-amber-800 border-amber-200'}`}>
                          <Clock size={12} />
                          {item.daysRemaining === 0 ? 'Expires today' : `${item.daysRemaining} day${item.daysRemaining === 1 ? '' : 's'} left`}
                        </span>
                      </td>
                      <td className="py-2 sm:py-3 lg:py-4 px-2 sm:px-4">
                        <div className="flex flex-wrap gap-1.5">
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={restoringId === item.id}
                            isLoading={restoringId === item.id}
                            className="!text-[10px] sm:!text-xs !px-2 text-emerald-700 hover:bg-emerald-50 border border-emerald-200/70"
                            onClick={() => handleRestoreApplication(item)}
                          >
                            <RotateCcw size={12} className="sm:w-4 sm:h-4 mr-1" />
                            Restore
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="!text-[10px] sm:!text-xs !px-2 text-red-600 hover:bg-red-50 border border-red-200/70"
                            onClick={() => {
                              setDeleteModalState({
                                isOpen: true,
                                applicationId: item.id,
                                groomName: item.primaryName,
                                brideName: item.secondaryName,
                                status: item.status,
                                applicationType: item.kind,
                                mode: 'permanent',
                              });
                            }}
                          >
                            <Trash2 size={12} className="sm:w-4 sm:h-4 mr-1" />
                            Delete Forever
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : creatorFilter === 'divorce' ? (
                divorceApplications.map((app) => {
                  const husbandName = app.userDetails
                    ? `${app.userDetails.firstName}${app.userDetails.lastName ? ' ' + app.userDetails.lastName : ''}`
                    : '-';
                  const wifeName = app.partnerForm
                    ? `${app.partnerForm.firstName}${app.partnerForm.lastName ? ' ' + app.partnerForm.lastName : ''}`
                    : '-';
                  const husbandPhone = app.userDetails?.mobileNumber || '-';
                  const wifePhone = app.partnerForm?.mobileNumber || '-';
                  const userEmail = app.proxyUserEmail || app.userDetails?.email || '-';

                  return (
                    <tr key={app.id} className="border-b border-gray-100 hover:bg-gray-50">
                      <td className="py-2 sm:py-3 lg:py-4 px-2 sm:px-4">
                        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                          <CircularProgress
                            progress={app.progress || 100}
                            size={46}
                          >
                            <div className="w-full h-full rounded-full bg-rose-100 flex items-center justify-center flex-shrink-0">
                              <Users size={16} className="text-rose-600" />
                            </div>
                          </CircularProgress>
                          <div className="flex flex-col">
                            {app.adminComment && (
                              <div className="mb-1.5 flex items-start gap-1.5 p-1.5 bg-amber-50/80 border border-amber-200/60 rounded-md shadow-sm w-fit max-w-[240px]">
                                <StickyNote size={11} className="mt-0.5 text-amber-600 fill-amber-100 flex-shrink-0" />
                                <span className="text-[10px] text-amber-900 font-medium line-clamp-2 leading-tight" title={app.adminComment}>
                                  {app.adminComment}
                                </span>
                              </div>
                            )}
                            <span className="font-medium text-[10px] sm:text-xs lg:text-sm text-gray-900 truncate">🤵 {husbandName}</span>
                            <span className="font-medium text-[10px] sm:text-xs lg:text-sm text-gray-900 truncate">👰 {wifeName}</span>
                          </div>
                        </div>
                      </td>
                      <td className="py-2 sm:py-3 lg:py-4 px-2 sm:px-4">
                        <div className="flex flex-col text-[10px] sm:text-xs lg:text-sm text-gray-600 gap-2">
                          <div>
                            <span className="font-medium truncate">🤵 {husbandPhone}</span>
                          </div>
                          <div>
                            <span className="font-medium truncate">👰 {wifePhone}</span>
                          </div>
                          <div>
                            <span className="truncate text-[9px] sm:text-[10px] lg:text-xs text-gray-500">📧 {userEmail}</span>
                          </div>
                        </div>
                      </td>
                      <td className="py-2 sm:py-3 lg:py-4 px-2 sm:px-4">
                        <div className="flex flex-col items-start gap-1">
                          {(app.isAgentApplication || app.agentId) ? (
                            <div className="flex flex-col items-start gap-1">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200">
                                <Briefcase size={11} className="flex-shrink-0" />
                                Agent
                              </span>
                              {(agentsMap[app.agentId || '']?.name || app.agentName) && (
                                <span className="text-[20px] leading-tight text-purple-700 font-bold break-words max-w-[260px]">
                                  {agentsMap[app.agentId || '']?.name || app.agentName}
                                </span>
                              )}
                              {agentsMap[app.agentId || '']?.nickname && (
                                <span className="text-[20px] leading-tight text-purple-900 bg-purple-100 border border-purple-200 px-2 py-0.5 rounded-md font-bold break-words max-w-[260px]">
                                  ({agentsMap[app.agentId || '']?.nickname})
                                </span>
                              )}
                            </div>
                          ) : app.isProxyApplication ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                              <ShieldCheck size={11} className="flex-shrink-0" />
                              Admin
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <UserCheck size={11} className="flex-shrink-0" />
                              Direct Citizen
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 uppercase">
                            {app.divorceType || 'Talaq'}
                          </span>
                        </div>
                      </td>
                      <td className="py-2 sm:py-3 lg:py-4 px-2 sm:px-4">
                        <div className="flex flex-col gap-1.5 items-start">
                          {getStatusBadge(app.status)}
                          <Badge variant={app.verified ? 'success' : 'default'} className="!text-[10px] sm:text-xs">
                            {app.verified ? '✓ Verified' : 'Unverified'}
                          </Badge>
                          {!app.verified && hasPrefilledCertificateDetails(app) && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <Sparkles size={10} />
                              Ready to Verify
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2 sm:py-3 lg:py-4 px-2 sm:px-4">
                        <div className="flex flex-wrap gap-1 sm:gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="!text-[10px] sm:!text-xs !px-1.5 sm:!px-2"
                            onClick={() => navigate(`/admin/divorce/applications/${app.id}`)}
                          >
                            <Eye size={12} className="sm:w-4 sm:h-4 mr-0.5 sm:mr-1" />
                            <span className="hidden sm:inline">View</span>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className={`!text-[10px] sm:!text-xs !px-1.5 sm:!px-2 ${app.adminComment ? 'text-amber-700 hover:bg-amber-50' : ''}`}
                            onClick={() => {
                              setCommentModalState({
                                isOpen: true,
                                applicationId: app.id,
                                comment: app.adminComment || '',
                              });
                            }}
                            title={app.adminComment}
                          >
                            <StickyNote size={12} className={`sm:w-4 sm:h-4 mr-0.5 sm:mr-1 ${app.adminComment ? 'fill-current' : ''}`} />
                            <span className="hidden sm:inline">Note</span>
                          </Button>
                          {app.verified ? (
                            <>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="!text-[10px] sm:!text-xs !px-1.5 sm:!px-2"
                                onClick={() => handleUnverifyDivorce(app.id)}
                              >
                                <XCircle size={12} className="sm:w-4 sm:h-4 mr-0.5 sm:mr-1" />
                                <span className="hidden sm:inline">Unverify</span>
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="!text-[10px] sm:!text-xs !px-1.5 sm:!px-2 text-blue-600 hover:bg-blue-50"
                                onClick={() => handleViewDivorceCert(app)}
                              >
                                <FileText size={12} className="sm:w-4 sm:h-4 mr-0.5 sm:mr-1" />
                                <span className="hidden sm:inline">View</span>
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="!text-[10px] sm:!text-xs !px-1.5 sm:!px-2 text-indigo-600 hover:bg-indigo-50"
                                onClick={() => handleDownloadDivorceCert(app)}
                              >
                                <FileCheck size={12} className="sm:w-4 sm:h-4 mr-0.5 sm:mr-1" />
                                <span className="hidden sm:inline">Download</span>
                              </Button>
                            </>
                          ) : (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="!text-[10px] sm:!text-xs !px-1.5 sm:!px-2"
                              onClick={() => {
                                setVerifyDivorceModalState({
                                  isOpen: true,
                                  applicationId: app.id,
                                  certificateNumber: app.certificateNumber,
                                  registrationDate: app.registrationDate,
                                  registrarName: app.registrarName,
                                  certificateDetails: app.certificateDetails,
                                  divorceDate: app.divorceDate,
                                  divorceType: app.divorceType,
                                  talaqDate1: app.talaqDate1 || (app.declarations as any)?.talaqDate1,
                                  talaqDate2: app.talaqDate2 || (app.declarations as any)?.talaqDate2,
                                  talaqDate3: app.talaqDate3 || (app.declarations as any)?.talaqDate3,
                                });
                              }}
                            >
                              <CheckCircle size={12} className="sm:w-4 sm:h-4 mr-0.5 sm:mr-1" />
                              <span className="hidden sm:inline">Verify</span>
                            </Button>
                          )}
                          {!app.verified ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="!text-[10px] sm:!text-xs !px-1.5 sm:!px-2 text-red-600 hover:bg-red-50"
                              onClick={() => {
                                setDeleteModalState({
                                  isOpen: true,
                                  applicationId: app.id,
                                  groomName: husbandName,
                                  brideName: wifeName,
                                  status: app.status,
                                  applicationType: 'divorce',
                                  mode: 'trash',
                                });
                              }}
                              title="Move to Trash (30 days)"
                            >
                              <Trash2 size={12} className="sm:w-4 sm:h-4 mr-0.5 sm:mr-1" />
                              <span className="hidden sm:inline">Delete</span>
                            </Button>
                          ) : (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="!text-[10px] sm:!text-xs !px-1.5 sm:!px-2 text-gray-400 hover:bg-gray-100"
                              onClick={handleBlockedDelete}
                              title="Unverify this application first before deleting"
                            >
                              <Lock size={12} className="sm:w-3.5 sm:h-3.5 mr-0.5 sm:mr-1" />
                              <span className="hidden sm:inline">Delete</span>
                            </Button>
                          )}
                        </div>
                      </td>
                      <td className="py-2 sm:py-3 lg:py-4 px-2 sm:px-4 text-[10px] sm:text-xs lg:text-sm text-gray-600">
                        {app.lastUpdated
                          ? safeFormatDateObject(new Date(app.lastUpdated), 'dd-MM-yyyy')
                          : '-'
                        }
                      </td>
                    </tr>
                  );
                })
              ) : (
                clients.map((client) => {
                  const groomName = client.application?.userDetails
                    ? `${client.application.userDetails.firstName}${client.application.userDetails.lastName ? ' ' + client.application.userDetails.lastName : ''}`
                    : '-';
                  const brideName = client.application?.partnerForm
                    ? `${client.application.partnerForm.firstName}${client.application.partnerForm.lastName ? ' ' + client.application.partnerForm.lastName : ''}`
                    : '-';
                  const groomPhone = client.application?.userDetails?.mobileNumber || '-';
                  const bridePhone = client.application?.partnerForm?.mobileNumber || '-';
                  const userEmail = client.email || '-';

                  return (
                    <tr key={client.application?.id || client.userId} className="border-b border-gray-100 hover:bg-gray-50">
                      <td className="py-2 sm:py-3 lg:py-4 px-2 sm:px-4">
                        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                          <CircularProgress
                            progress={client.application?.progress || 0}
                            size={46}
                          >
                            <div className="w-full h-full rounded-full bg-gold-100 flex items-center justify-center flex-shrink-0">
                              <Users size={16} className="text-gold-600" />
                            </div>
                          </CircularProgress>
                          <div className="flex flex-col">
                            {client.application?.adminComment && (
                              <div className="mb-1.5 flex items-start gap-1.5 p-1.5 bg-amber-50/80 border border-amber-200/60 rounded-md shadow-sm w-fit max-w-[240px]">
                                <StickyNote size={11} className="mt-0.5 text-amber-600 fill-amber-100 flex-shrink-0" />
                                <span className="text-[10px] text-amber-900 font-medium line-clamp-2 leading-tight" title={client.application.adminComment}>
                                  {client.application.adminComment}
                                </span>
                              </div>
                            )}
                            <span className="font-medium text-[10px] sm:text-xs lg:text-sm text-gray-900 truncate">🤵 {groomName}</span>
                            <span className="font-medium text-[10px] sm:text-xs lg:text-sm text-gray-900 truncate">👰 {brideName}</span>
                          </div>
                        </div>
                      </td>
                      <td className="py-2 sm:py-3 lg:py-4 px-2 sm:px-4">
                        <div className="flex flex-col text-[10px] sm:text-xs lg:text-sm text-gray-600 gap-2">
                          <div>
                            <span className="font-medium truncate">🤵 {groomPhone}</span>
                          </div>
                          <div>
                            <span className="font-medium truncate">👰 {bridePhone}</span>
                          </div>
                          <div>
                            <span className="truncate text-[9px] sm:text-[10px] lg:text-xs text-gray-500">📧 {userEmail}</span>
                          </div>
                        </div>
                      </td>
                      <td className="py-2 sm:py-3 lg:py-4 px-2 sm:px-4">
                        {getCreatorBadge(client.application)}
                      </td>
                      <td className="py-2 sm:py-3 lg:py-4 px-2 sm:px-4">
                        <div className="flex flex-col gap-1.5 items-start">
                          {client.application
                            ? getStatusBadge(client.application.status)
                            : <Badge variant="default" className="!text-[10px] sm:!text-xs">No Application</Badge>
                          }
                          {client.application?.verified !== undefined && (
                            <Badge variant={client.application.verified ? 'success' : 'default'} className="!text-[10px] sm:!text-xs">
                              {client.application.verified ? '✓ Verified' : 'Unverified'}
                            </Badge>
                          )}
                          {client.application && !client.application.verified && hasPrefilledCertificateDetails(client.application) && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <Sparkles size={10} />
                              Ready to Verify
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2 sm:py-3 lg:py-4 px-2 sm:px-4">
                        <div className="flex flex-wrap gap-1 sm:gap-2">
                          {client.application && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="!text-[10px] sm:!text-xs !px-1.5 sm:!px-2"
                              onClick={() => {
                                navigate(`/admin/applications/${client.application!.id}`);
                              }}
                            >
                              <Eye size={12} className="sm:w-4 sm:h-4 mr-0.5 sm:mr-1" />
                              <span className="hidden sm:inline">View</span>
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            className="!text-[10px] sm:!text-xs !px-1.5 sm:!px-2"
                            onClick={() => navigate(`/admin/chat?userId=${client.userId}`)}
                          >
                            <MessageSquare size={12} className="sm:w-4 sm:h-4 mr-0.5 sm:mr-1" />
                            <span className="hidden sm:inline">Message</span>
                          </Button>
                          {client.application && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className={`!text-[10px] sm:!text-xs !px-1.5 sm:!px-2 ${client.application.adminComment ? 'text-amber-700 hover:bg-amber-50' : ''}`}
                              onClick={() => {
                                setCommentModalState({
                                  isOpen: true,
                                  applicationId: client.application!.id,
                                  comment: client.application!.adminComment || '',
                                });
                              }}
                              title={client.application.adminComment}
                            >
                              <StickyNote size={12} className={`sm:w-4 sm:h-4 mr-0.5 sm:mr-1 ${client.application.adminComment ? 'fill-current' : ''}`} />
                              <span className="hidden sm:inline">{client.application.adminComment ? 'Note' : 'Note'}</span>
                            </Button>
                          )}
                          {client.application && client.application.status === 'submitted' && (
                            <>
                              {client.application.verified ? (
                                <>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="!text-[10px] sm:!text-xs !px-1.5 sm:!px-2"
                                    onClick={() => handleUnverify(client.application!.id)}
                                  >
                                    <XCircle size={12} className="sm:w-4 sm:h-4 mr-0.5 sm:mr-1" />
                                    <span className="hidden sm:inline">Unverify</span>
                                  </Button>
                                  {!certificatesMap[client.application.id] ? (
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="!text-[10px] sm:!text-xs !px-1.5 sm:!px-2"
                                      disabled={generatingCert === client.application.id}
                                      onClick={() => handleGenerateCertificate(client.application!.id)}
                                    >
                                      <FileText size={12} className="sm:w-4 sm:h-4 mr-0.5 sm:mr-1" />
                                      <span className="hidden sm:inline">
                                        {generatingCert === client.application.id ? 'Generating...' : 'Generate Cert'}
                                      </span>
                                    </Button>
                                  ) : (
                                    <>
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        className="!text-[10px] sm:!text-xs !px-1.5 sm:!px-2 text-blue-600 hover:bg-blue-50"
                                        onClick={() => handleViewCertificate(client.application!)}
                                      >
                                        <FileText size={12} className="sm:w-4 sm:h-4 mr-0.5 sm:mr-1" />
                                        <span className="hidden sm:inline">View</span>
                                      </Button>
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        className="!text-[10px] sm:!text-xs !px-1.5 sm:!px-2 text-indigo-600 hover:bg-indigo-50"
                                        onClick={() => handleDownloadCertificate(client.application!)}
                                      >
                                        <FileCheck size={12} className="sm:w-4 sm:h-4 mr-0.5 sm:mr-1" />
                                        <span className="hidden sm:inline">Download</span>
                                      </Button>
                                    </>
                                  )}
                                </>
                              ) : (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="!text-[10px] sm:!text-xs !px-1.5 sm:!px-2"
                                  onClick={() => {
                                    setVerifyModalState({
                                      isOpen: true,
                                      applicationId: client.application!.id,
                                      certificateNumber: client.application?.certificateNumber,
                                      registrationDate: client.application?.registrationDate,
                                      registrarName: client.application?.registrarName,
                                      certificateDetails: client.application?.certificateDetails,
                                      marriageDate: (client.application?.declarations as any)?.marriageDate || (client.application?.declarations as any)?.marriageRegistrationDate,
                                      groomDob: (client.application?.userDetails as any)?.dateOfBirth,
                                      brideDob: (client.application?.partnerForm as any)?.dateOfBirth,
                                    });
                                  }}
                                >
                                  <CheckCircle size={12} className="sm:w-4 sm:h-4 mr-0.5 sm:mr-1" />
                                  <span className="hidden sm:inline">Verify</span>
                                </Button>
                              )}
                            </>
                          )}
                          {client.application && (!client.application.verified ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="!text-[10px] sm:!text-xs !px-1.5 sm:!px-2 text-red-600 hover:bg-red-50"
                              onClick={() => {
                                const gName = client.application?.userDetails
                                  ? `${client.application.userDetails.firstName}${client.application.userDetails.lastName ? ' ' + client.application.userDetails.lastName : ''}`
                                  : undefined;
                                const bName = client.application?.partnerForm
                                  ? `${client.application.partnerForm.firstName}${client.application.partnerForm.lastName ? ' ' + client.application.partnerForm.lastName : ''}`
                                  : undefined;

                                setDeleteModalState({
                                  isOpen: true,
                                  applicationId: client.application!.id,
                                  groomName: gName,
                                  brideName: bName,
                                  status: client.application!.status,
                                  applicationType: 'marriage',
                                  mode: 'trash',
                                });
                              }}
                              title="Move to Trash (30 days)"
                            >
                              <Trash2 size={12} className="sm:w-4 sm:h-4 mr-0.5 sm:mr-1" />
                              <span className="hidden sm:inline">Delete</span>
                            </Button>
                          ) : (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="!text-[10px] sm:!text-xs !px-1.5 sm:!px-2 text-gray-400 hover:bg-gray-100"
                              onClick={handleBlockedDelete}
                              title="Unverify this application first before deleting"
                            >
                              <Lock size={12} className="sm:w-3.5 sm:h-3.5 mr-0.5 sm:mr-1" />
                              <span className="hidden sm:inline">Delete</span>
                            </Button>
                          ))}
                        </div>
                      </td>

                      <td className="py-2 sm:py-3 lg:py-4 px-2 sm:px-4 text-[10px] sm:text-xs lg:text-sm text-gray-600">
                        {client.application?.lastUpdated
                          ? safeFormatDateObject(new Date(client.application.lastUpdated), 'dd-MM-yyyy')
                          : '-'
                        }
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {((creatorFilter === 'trash' && trashItems.length === 0) || (creatorFilter === 'divorce' && divorceApplications.length === 0) || (creatorFilter !== 'divorce' && creatorFilter !== 'trash' && clients.length === 0)) && (
          <div className="text-center py-6 sm:py-8 lg:py-12">
            {creatorFilter === 'trash' ? (
              <Trash2 size={32} className="sm:w-12 sm:h-12 text-gray-300 mx-auto mb-2 sm:mb-3 lg:mb-4" />
            ) : (
              <Users size={32} className="sm:w-12 sm:h-12 text-gray-300 mx-auto mb-2 sm:mb-3 lg:mb-4" />
            )}
            <p className="text-xs sm:text-sm text-gray-500">
              {creatorFilter === 'trash'
                ? 'Trash is empty'
                : creatorFilter === 'divorce'
                ? 'No divorce applications found'
                : 'No clients found'}
            </p>
          </div>
        )}

        {/* Pagination Controls */}
        {totalCount > 0 && (
          <div className="mt-4 pt-4 border-t border-gray-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs sm:text-sm text-gray-600">
            <div className="flex items-center gap-2 sm:gap-3 flex-wrap justify-center sm:justify-start">
              <span>
                Showing <strong className="text-gray-900">{Math.min((page - 1) * limit + 1, totalCount)}</strong> to{' '}
                <strong className="text-gray-900">{Math.min(page * limit, totalCount)}</strong> of{' '}
                <strong className="text-gray-900">{totalCount}</strong> applications
              </span>
              <div className="flex items-center gap-1.5 ml-1 sm:ml-2">
                <span className="text-gray-500 text-xs hidden sm:inline">Per page:</span>
                <select
                  value={limit}
                  onChange={(e) => {
                    setLimit(Number(e.target.value));
                    setPage(1);
                  }}
                  className="px-2 py-1 rounded-lg border border-gray-200 text-xs focus:ring-1 focus:ring-gold-500 focus:outline-none bg-white"
                >
                  <option value={10}>10</option>
                  <option value={20}>20</option>
                  <option value={50}>50</option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-1 flex-wrap justify-center">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1 || isFetching}
                onClick={() => setPage(p => Math.max(1, p - 1))}
                className="!px-2 sm:!px-2.5 !py-1 text-xs"
              >
                <ChevronLeft size={14} className="mr-0.5 sm:mr-1" />
                Prev
              </Button>

              <div className="flex items-center gap-1">
                {getPageNumbers().map((p, idx) => (
                  typeof p === 'number' ? (
                    <button
                      key={idx}
                      onClick={() => setPage(p)}
                      disabled={isFetching}
                      className={`min-w-[28px] sm:min-w-[32px] h-7 sm:h-8 rounded-lg text-xs font-medium transition-colors ${page === p
                        ? 'bg-gold-500 text-white shadow-sm font-semibold'
                        : 'text-gray-700 hover:bg-gray-100'
                        }`}
                    >
                      {p}
                    </button>
                  ) : (
                    <span key={idx} className="px-1 text-gray-400 select-none">...</span>
                  )
                ))}
              </div>

              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages || isFetching}
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                className="!px-2 sm:!px-2.5 !py-1 text-xs"
              >
                Next
                <ChevronRight size={14} className="ml-0.5 sm:ml-1" />
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Comment Modal */}
      {commentModalState.isOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl transform transition-all">
            <h3 className="text-lg font-bold text-gray-900 mb-4">
              {commentModalState.comment ? 'Edit Application Note' : 'Add Application Note'}
            </h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Private Admin Note
                </label>
                <textarea
                  className="w-full h-32 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-gold-500 focus:border-transparent resize-none"
                  placeholder="Enter internal notes about this application..."
                  value={commentModalState.comment}
                  onChange={(e) => setCommentModalState(prev => ({ ...prev, comment: e.target.value }))}
                />
                <p className="text-xs text-gray-500 mt-1">
                  This note is only visible to admins.
                </p>
              </div>

              <div className="flex gap-3 pt-2">
                <Button
                  variant="outline"
                  onClick={() => setCommentModalState(prev => ({ ...prev, isOpen: false }))}
                  className="flex-1"
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleUpdateComment}
                  className="flex-1"
                >
                  Save Note
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Verify Application Modal */}
      <VerifyApplicationModal
        isOpen={verifyModalState.isOpen}
        onClose={() => setVerifyModalState({ isOpen: false, applicationId: '' })}
        onConfirm={handleVerify}
        applicationId={verifyModalState.applicationId}
        currentCertificateNumber={verifyModalState.certificateNumber}
        currentRegistrationDate={verifyModalState.registrationDate}
        currentRegistrarName={verifyModalState.registrarName}
        initialCertificateDetails={verifyModalState.certificateDetails}
        marriageDate={verifyModalState.marriageDate}
        groomDob={verifyModalState.groomDob}
        brideDob={verifyModalState.brideDob}
      />

      {/* Verify Divorce Application Modal */}
      <VerifyDivorceApplicationModal
        isOpen={verifyDivorceModalState.isOpen}
        onClose={() => setVerifyDivorceModalState({ isOpen: false, applicationId: '' })}
        onConfirm={handleVerifyDivorce}
        applicationId={verifyDivorceModalState.applicationId}
        currentCertificateNumber={verifyDivorceModalState.certificateNumber}
        currentRegistrationDate={verifyDivorceModalState.registrationDate}
        currentRegistrarName={verifyDivorceModalState.registrarName}
        initialCertificateDetails={verifyDivorceModalState.certificateDetails}
        divorceDate={verifyDivorceModalState.divorceDate}
        divorceType={verifyDivorceModalState.divorceType}
        talaqDate1={verifyDivorceModalState.talaqDate1}
        talaqDate2={verifyDivorceModalState.talaqDate2}
        talaqDate3={verifyDivorceModalState.talaqDate3}
      />

      {/* Delete Application Confirmation Modal */}
      <DeleteApplicationModal
        isOpen={deleteModalState.isOpen}
        onClose={() => setDeleteModalState({ ...deleteModalState, isOpen: false })}
        onConfirm={() => handleDeleteApplication(deleteModalState.applicationId)}
        applicationId={deleteModalState.applicationId}
        groomName={deleteModalState.groomName}
        brideName={deleteModalState.brideName}
        status={deleteModalState.status}
        applicationType={deleteModalState.applicationType}
        mode={deleteModalState.mode || 'trash'}
        requireCaptcha={true}
      />
    </div>
  );
};

export default ClientsPage;

