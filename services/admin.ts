import { applicationService } from './application';
import { documentService } from './documents';
import { auditService } from './audit';
import { notificationService } from './notifications';
import { emailService } from './email';
import { certificateService } from './certificates';
import { supabase } from '../lib/supabase';
import { Application, CertificateDetails, DivorceApplication, DivorceCertificate } from '../types';
import { divorceApplicationService } from './divorceApplication';
import { divorceCertificateService } from './divorceCertificates';
import {
  isDeletedAtMissingError,
  TRASH_RETENTION_DAYS,
  TRASH_SETUP_ERROR_MESSAGE,
  getTrashDaysRemaining,
} from '../utils/trashUtils';

export interface TrashedApplicationItem {
  id: string;
  userId: string;
  kind: 'marriage' | 'divorce';
  email: string;
  status: string;
  verified: boolean;
  deletedAt: string;
  deletedBy?: string;
  deletedByName?: string;
  daysRemaining: number;
  adminComment?: string;
  primaryName: string;
  secondaryName: string;
  primaryPhone: string;
  secondaryPhone: string;
  certificateNumber?: string;
  application: Application | DivorceApplication;
}

export const adminService = {
  async checkCertificateNumber(certificateNumber: string, currentApplicationId?: string): Promise<boolean> {
    // Check active (non-trashed) applications table
    const buildAppQuery = (excludeTrashed: boolean) => {
      let q = supabase
        .from('applications')
        .select('id')
        .eq('certificate_number', certificateNumber)
        .eq('verified', true);
      if (excludeTrashed) {
        q = q.is('deleted_at', null);
      }
      if (currentApplicationId) {
        q = q.neq('id', currentApplicationId);
      }
      return q;
    };

    let { data: appData, error: appError } = await buildAppQuery(true);
    if (appError && isDeletedAtMissingError(appError)) {
      const retry = await buildAppQuery(false);
      appData = retry.data;
      appError = retry.error;
    }

    if (appError) {
      console.error('Error checking certificate number in applications:', appError);
      throw new Error('Failed to check certificate number uniqueness');
    }

    if (appData && appData.length > 0) {
      return true;
    }

    // Check certificates table
    let certQuery = supabase
      .from('certificates')
      .select('id')
      .eq('certificate_number', certificateNumber);

    // If we have currentApplicationId, we should exclude the certificate associated with this application
    if (currentApplicationId) {
      certQuery = certQuery.neq('application_id', currentApplicationId);
    }

    const { data: certData, error: certError } = await certQuery;

    if (certError) {
      console.error('Error checking certificate number in certificates:', certError);
      throw new Error('Failed to check certificate number uniqueness in certificates');
    }

    return certData && certData.length > 0;
  },

  async getApplications(
    page: number = 1,
    limit: number = 10,
    filters?: { search?: string; verified?: string; creatorType?: 'all' | 'admin' | 'agent' | 'user'; agentId?: string }
  ): Promise<{ data: Application[]; count: number }> {
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const isRejectedFilter = filters?.verified === 'rejected';

    const buildQuery = (excludeTrashed: boolean) => {
      let query = supabase
        .from('applications')
        .select(
          isRejectedFilter
            ? `*, documents!inner (*)`
            : `*, documents (*)`,
          { count: 'exact' }
        );

      if (excludeTrashed) {
        query = query.is('deleted_at', null);
      }

      // Apply Agent ID Filter if specified
      if (filters?.agentId) {
        query = query.eq('agent_id', filters.agentId);
      }

      // Apply Verification & Status Filters
      if (filters?.verified && filters.verified !== 'all') {
        switch (filters.verified) {
          case 'verified':
            query = query.eq('verified', true);
            break;
          case 'unverified':
            query = query
              .eq('status', 'submitted')
              .or('verified.is.false,verified.is.null');
            break;
          case 'submitted':
            query = query
              .eq('status', 'submitted')
              .or('verified.is.false,verified.is.null');
            break;
          case 'draft':
            query = query.eq('status', 'draft');
            break;
          case 'rejected':
            query = query.eq('documents.status', 'rejected');
            break;
          case 'noted':
            query = query.not('admin_comment', 'is', null).neq('admin_comment', '');
            break;
        }
      }

      // Apply Creator Type Filter
      if (filters?.creatorType && filters.creatorType !== 'all') {
        if (filters.creatorType === 'admin') {
          query = query.or('is_proxy_application.eq.true,created_by_admin_id.not.is.null').is('agent_id', null);
        } else if (filters.creatorType === 'agent') {
          query = query.or('is_agent_application.eq.true,agent_id.not.is.null');
        } else if (filters.creatorType === 'user') {
          query = query
            .is('created_by_admin_id', null)
            .is('agent_id', null)
            .or('is_proxy_application.is.false,is_proxy_application.is.null')
            .or('is_agent_application.is.false,is_agent_application.is.null');
        }
      }

      // Apply Search Filter across groom, bride, phone, certificate number, proxy email
      if (filters?.search && filters.search.trim()) {
        const term = filters.search.trim();
        const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(term);

        const searchClauses: string[] = [
          `certificate_number.ilike.%${term}%`,
          `user_details->>firstName.ilike.%${term}%`,
          `user_details->>lastName.ilike.%${term}%`,
          `partner_form->>firstName.ilike.%${term}%`,
          `partner_form->>lastName.ilike.%${term}%`,
          `user_details->>mobileNumber.ilike.%${term}%`,
          `partner_form->>mobileNumber.ilike.%${term}%`,
          `proxy_user_email.ilike.%${term}%`,
        ];

        // If user typed multi-word name (e.g. "Rahul Sharma"), allow matching across first & last name
        const words = term.split(/\s+/).filter(Boolean);
        if (words.length >= 2) {
          const firstWord = words[0];
          const lastWord = words.slice(1).join(' ');
          searchClauses.push(`and(user_details->>firstName.ilike.%${firstWord}%,user_details->>lastName.ilike.%${lastWord}%)`);
          searchClauses.push(`and(partner_form->>firstName.ilike.%${firstWord}%,partner_form->>lastName.ilike.%${lastWord}%)`);
        }

        if (isUUID) {
          searchClauses.push(`id.eq.${term}`);
        }

        query = query.or(searchClauses.join(','));
      }

      return query
        .order('created_at', { ascending: false })
        .range(from, to);
    };

    let { data, error, count } = await buildQuery(true);

    if (error && isDeletedAtMissingError(error)) {
      const retry = await buildQuery(false);
      data = retry.data;
      error = retry.error;
      count = retry.count;
    }

    if (error) {
      console.error('Error fetching applications:', error);
      throw new Error(error.message);
    }

    return {
      data: (data || []).map((app) => applicationService.mapApplication(app)),
      count: count || 0,
    };
  },

  async updateApplicationComment(applicationId: string, comment: string, actorId: string, actorName: string): Promise<Application> {
    const normalizedComment = comment.trim() || null;
    const { data, error } = await supabase
      .from('applications')
      .update({ admin_comment: normalizedComment, last_updated: new Date().toISOString() })
      .eq('id', applicationId)
      .select(`
        *,
        documents (*)
      `)
      .single();

    if (error) {
      throw new Error(error.message);
    }

    await auditService.createLog({
      actorId,
      actorName,
      actorRole: 'admin',
      action: 'application_comment_updated',
      resourceType: 'application',
      resourceId: applicationId,
      details: { comment: normalizedComment },
    });

    return applicationService.mapApplication(data);
  },

  async getApplicationStats(agentId?: string): Promise<{
    total: number;
    pending: number;
    verified: number;
    unverified: number;
    draft: number;
  }> {
    const runStats = async (excludeTrashed: boolean) => {
      // 1. Total
      let totalPromise = supabase
        .from('applications')
        .select('id', { count: 'exact', head: true });

      // 2. Pending Review (submitted)
      let pendingPromise = supabase
        .from('applications')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'submitted');

      // 3. Verified
      let verifiedPromise = supabase
        .from('applications')
        .select('id', { count: 'exact', head: true })
        .eq('verified', true);

      // 4. Unverified (submitted AND verified is false/null)
      let unverifiedPromise = supabase
        .from('applications')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'submitted')
        .or('verified.is.false,verified.is.null');

      // 5. Draft
      let draftPromise = supabase
        .from('applications')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'draft');

      if (excludeTrashed) {
        totalPromise = totalPromise.is('deleted_at', null);
        pendingPromise = pendingPromise.is('deleted_at', null);
        verifiedPromise = verifiedPromise.is('deleted_at', null);
        unverifiedPromise = unverifiedPromise.is('deleted_at', null);
        draftPromise = draftPromise.is('deleted_at', null);
      }

      if (agentId) {
        totalPromise = totalPromise.eq('agent_id', agentId);
        pendingPromise = pendingPromise.eq('agent_id', agentId);
        verifiedPromise = verifiedPromise.eq('agent_id', agentId);
        unverifiedPromise = unverifiedPromise.eq('agent_id', agentId);
        draftPromise = draftPromise.eq('agent_id', agentId);
      }

      return Promise.all([
        totalPromise,
        pendingPromise,
        verifiedPromise,
        unverifiedPromise,
        draftPromise,
      ]);
    };

    let [totalRes, pendingRes, verifiedRes, unverifiedRes, draftRes] = await runStats(true);
    if (isDeletedAtMissingError(totalRes.error)) {
      [totalRes, pendingRes, verifiedRes, unverifiedRes, draftRes] = await runStats(false);
    }

    return {
      total: totalRes.count || 0,
      pending: pendingRes.count || 0,
      verified: verifiedRes.count || 0,
      unverified: unverifiedRes.count || 0,
      draft: draftRes.count || 0,
    };
  },

  async getApplicationCreatorCounts(): Promise<{
    all: number;
    admin: number;
    agent: number;
    user: number;
  }> {
    const runCounts = async (excludeTrashed: boolean) => {
      let allPromise = supabase
        .from('applications')
        .select('id', { count: 'exact', head: true });

      let adminPromise = supabase
        .from('applications')
        .select('id', { count: 'exact', head: true })
        .or('is_proxy_application.eq.true,created_by_admin_id.not.is.null')
        .is('agent_id', null);

      let agentPromise = supabase
        .from('applications')
        .select('id', { count: 'exact', head: true })
        .or('is_agent_application.eq.true,agent_id.not.is.null');

      let userPromise = supabase
        .from('applications')
        .select('id', { count: 'exact', head: true })
        .is('created_by_admin_id', null)
        .is('agent_id', null)
        .or('is_proxy_application.is.false,is_proxy_application.is.null')
        .or('is_agent_application.is.false,is_agent_application.is.null');

      if (excludeTrashed) {
        allPromise = allPromise.is('deleted_at', null);
        adminPromise = adminPromise.is('deleted_at', null);
        agentPromise = agentPromise.is('deleted_at', null);
        userPromise = userPromise.is('deleted_at', null);
      }

      return Promise.all([allPromise, adminPromise, agentPromise, userPromise]);
    };

    let [allRes, adminRes, agentRes, userRes] = await runCounts(true);
    if (isDeletedAtMissingError(allRes.error)) {
      [allRes, adminRes, agentRes, userRes] = await runCounts(false);
    }

    return {
      all: allRes.count || 0,
      admin: adminRes.count || 0,
      agent: agentRes.count || 0,
      user: userRes.count || 0,
    };
  },

  async getAllApplications(): Promise<Application[]> {
    return applicationService.getAllApplications();
  },

  async approveApplication(applicationId: string, actorId: string, actorName: string): Promise<Application> {
    // Update application status
    const { data, error } = await supabase
      .from('applications')
      .update({ status: 'approved' })
      .eq('id', applicationId)
      .select(`
        *,
        documents (*)
      `)
      .single();

    if (error) {
      throw new Error(error.message);
    }

    // Create audit log
    await auditService.createLog({
      actorId,
      actorName,
      actorRole: 'admin',
      action: 'application_approved',
      resourceType: 'application',
      resourceId: applicationId,
    });

    return applicationService.mapApplication(data);
  },

  async rejectApplication(applicationId: string, reason: string, actorId: string, actorName: string): Promise<Application> {
    // Update application status
    const { data, error } = await supabase
      .from('applications')
      .update({ status: 'rejected' })
      .eq('id', applicationId)
      .select(`
        *,
        documents (*)
      `)
      .single();

    if (error) {
      throw new Error(error.message);
    }

    // Create audit log
    await auditService.createLog({
      actorId,
      actorName,
      actorRole: 'admin',
      action: 'application_rejected',
      resourceType: 'application',
      resourceId: applicationId,
      details: { reason },
    });

    return applicationService.mapApplication(data);
  },

  async approveDocument(documentId: string, actorId: string, actorName: string): Promise<void> {
    await documentService.approveDocument(documentId);

    await auditService.createLog({
      actorId,
      actorName,
      actorRole: 'admin',
      action: 'document_approved',
      resourceType: 'document',
      resourceId: documentId,
    });
  },

  async rejectDocument(
    documentId: string,
    reason: string,
    actorId: string,
    actorName: string,
    sendEmail: boolean = false,
    userEmail?: string
  ): Promise<void> {
    // Get document details first
    const { data: documentData, error: docError } = await supabase
      .from('documents')
      .select('*, applications!inner(user_id, user_details)')
      .eq('id', documentId)
      .single();

    if (docError || !documentData) {
      throw new Error('Document not found');
    }

    const application = documentData.applications as any;
    const userId = application.user_id;
    const document = documentData;

    // Reject the document
    await documentService.rejectDocument(documentId);

    // Get document type label
    const getDocumentTypeLabel = (type: string): string => {
      const labels: Record<string, string> = {
        aadhaar: 'Aadhaar Card',
        tenth_certificate: 'Madhyamik Admit Card',
        voter_id: 'Voter ID',
        id: 'ID Document',
        photo: 'Photo',
        certificate: 'Certificate',
        other: 'Other',
      };
      return labels[type] || type;
    };

    const documentTypeLabel = getDocumentTypeLabel(document.type);

    // Get person label (groom/bride/joint)
    const getPersonLabel = (belongsTo?: string): string => {
      if (!belongsTo) return '';
      switch (belongsTo) {
        case 'user':
          return 'Groom\'s';
        case 'partner':
          return 'Bride\'s';
        case 'joint':
          return 'Joint';
        default:
          return '';
      }
    };

    const personLabel = getPersonLabel(document.belongs_to);
    const documentTitle = personLabel
      ? `${personLabel} ${documentTypeLabel}`
      : documentTypeLabel;

    // Create notification (wrap in try-catch to prevent failure from blocking rejection)
    try {
      await notificationService.createNotification({
        userId,
        applicationId: document.application_id,
        documentId,
        type: 'document_rejected',
        title: `Document Rejected: ${documentTitle}`,
        message: reason,
      });
    } catch (notificationError: any) {
      // Log error but don't fail the rejection - notification is not critical
      console.error('Failed to create notification:', notificationError);
      // Note: We continue with the rejection even if notification creation fails
      // The document rejection is more important than the notification
    }

    // Send email if requested
    // Note: Email is now handled by a database webhook on the notifications table
    // The 'sendEmail' parameter is kept for backward compatibility but the logic is event-driven
    // if (sendEmail && userEmail) {
    //   // Email sending is handled by the 'send-rejection-email' Edge Function
    //   // triggered by the notification creation above
    // }

    // Create audit log
    await auditService.createLog({
      actorId,
      actorName,
      actorRole: 'admin',
      action: 'document_rejected',
      resourceType: 'document',
      resourceId: documentId,
      details: { reason, emailSent: sendEmail },
    });
  },

  async verifyApplication(
    applicationId: string,
    actorId: string,
    actorName: string,
    certificateNumber: string,
    registrationDate: string,
    registrarName: string,
    certificateDetails: CertificateDetails
  ): Promise<Application> {
    // First, check for rejected documents that haven't been re-uploaded
    const { data: documentsData, error: docsError } = await supabase
      .from('documents')
      .select('id, type, name, status, belongs_to, is_reuploaded')
      .eq('application_id', applicationId)
      .eq('status', 'rejected');

    if (docsError) {
      throw new Error(`Failed to check documents: ${docsError.message}`);
    }

    // Filter out rejected documents that haven't been re-uploaded
    const rejectedNotReuploaded = (documentsData || []).filter(
      (doc) => !doc.is_reuploaded
    );

    if (rejectedNotReuploaded.length > 0) {
      const getDocumentTypeLabel = (type: string): string => {
        const labels: Record<string, string> = {
          aadhaar: 'Aadhaar Card',
          tenth_certificate: 'Madhyamik Admit Card',
          voter_id: 'Voter ID',
          id: 'ID Document',
          photo: 'Photo',
          certificate: 'Certificate',
          other: 'Other',
        };
        return labels[type] || type;
      };

      const getPersonLabel = (belongsTo?: string): string => {
        if (!belongsTo) return '';
        switch (belongsTo) {
          case 'user':
            return 'Groom\'s';
          case 'partner':
            return 'Bride\'s';
          case 'joint':
            return 'Joint';
          default:
            return '';
        }
      };

      const rejectedDocNames = rejectedNotReuploaded.map((doc) => {
        const personLabel = getPersonLabel(doc.belongs_to);
        const docLabel = getDocumentTypeLabel(doc.type);
        return personLabel ? `${personLabel} ${docLabel}` : docLabel;
      }).join(', ');

      throw new Error(
        `Cannot verify application. The following document(s) have been rejected and not re-uploaded: ${rejectedDocNames}. Please wait for the client to re-upload these documents.`
      );
    }

    const { error } = await supabase
      .from('applications')
      .update({
        verified: true,
        verified_at: new Date().toISOString(),
        verified_by: actorId,
        certificate_number: certificateNumber,
        registration_date: registrationDate,
        registrar_name: registrarName,
        certificate_details: certificateDetails,
      })
      .eq('id', applicationId);

    if (error) {
      throw new Error(error.message);
    }

    // Refetch the application to ensure we get the updated certificate_details
    const { data, error: fetchError } = await supabase
      .from('applications')
      .select(`
        *,
        documents (*)
      `)
      .eq('id', applicationId)
      .single();

    if (fetchError || !data) {
      throw new Error(fetchError?.message || 'Failed to fetch updated application');
    }

    // Get user details for personalized notification
    const userDetails = data.user_details as any;
    const userName = userDetails?.firstName
      ? `${userDetails.firstName} ${userDetails.lastName || ''}`.trim()
      : 'Applicant';

    // Create notification for the user that their application is verified
    // Note: This notification does NOT include download option - certificate must be generated separately
    try {
      await notificationService.createNotification({
        userId: data.user_id,
        applicationId: applicationId,
        type: 'application_verified',
        title: '🎉 Congratulations! Your Application is Verified',
        message: `Dear ${userName}, your marriage registration application has been verified successfully! Certificate Number: ${certificateNumber}. You will receive another notification when your certificate is ready for download.`,
      });
    } catch (notificationError: any) {
      // Log error but don't fail the verification - notification is not critical
      console.error('Failed to create verification notification:', notificationError);
    }

    await auditService.createLog({
      actorId,
      actorName,
      actorRole: 'admin',
      action: 'application_verified',
      resourceType: 'application',
      resourceId: applicationId,
      details: { certificateNumber, registrationDate },
    });

    // Automatically generate certificate when application is verified
    try {
      // Check if certificate already exists
      const existingCert = await certificateService.getCertificateByApplicationId(applicationId);

      // Map application data for generator
      const mappedApplication = applicationService.mapApplication(data);

      // Extract user names from application data
      const userDetails = data.user_details as any;
      const partnerDetails = (data.partner_form || data.partner_details) as any;

      const groomName = userDetails?.firstName && userDetails?.lastName
        ? `${userDetails.firstName} ${userDetails.lastName}`.trim()
        : userDetails?.firstName || 'N/A';

      const brideName = partnerDetails?.firstName && partnerDetails?.lastName
        ? `${partnerDetails.firstName} ${partnerDetails.lastName}`.trim()
        : partnerDetails?.firstName || 'N/A';

      if (existingCert) {
        // Certificate exists - update details
        await certificateService.updateCertificate(existingCert.id, {
          certificateNumber,
          registrationDate,
          groomName,
          brideName,
        });

        console.log(`Certificate updated for application ${applicationId}`);
      } else {
        // Certificate doesn't exist - CREATE new record (canDownload defaults to false)
        await certificateService.issueCertificate(
          data.user_id,
          applicationId,
          certificateNumber,
          registrationDate,
          groomName,
          brideName,
          false // canDownload defaults to false - admin must enable it
        );
      }
    } catch (certError: any) {
      console.error('Failed to issue certificate record during verification:', certError);

      // Rollback application update to prevent inconsistent state
      try {
        await supabase
          .from('applications')
          .update({
            verified: false,
            verified_at: null,
            verified_by: null,
            certificate_number: null,
            registration_date: null,
          })
          .eq('id', applicationId);

        console.log('Rolled back application verification status');
      } catch (rollbackError) {
        console.error('Failed to rollback application verification:', rollbackError);
      }

      throw new Error(`Certificate record creation failed: ${certError.message || 'Unknown error'}. Verification has been cancelled. Please try again.`);
    }

    return applicationService.mapApplication(data);
  },

  async generateCertificate(
    applicationId: string,
    actorId: string,
    actorName: string
  ): Promise<void> {
    // First, get the application to ensure it's verified
    const { data: appData, error: appError } = await supabase
      .from('applications')
      .select(`
        *,
        documents (*)
      `)
      .eq('id', applicationId)
      .single();

    if (appError) {
      throw new Error(`Failed to fetch application: ${appError.message}`);
    }

    if (!appData.verified) {
      throw new Error('Cannot generate certificate. Application must be verified first.');
    }

    if (!appData.certificate_number || !appData.registration_date) {
      throw new Error('Cannot generate certificate. Certificate number and registration date must be set during verification.');
    }

    // Check if certificate already exists
    const { data: existingCert, error: certCheckError } = await supabase
      .from('certificates')
      .select('id')
      .eq('application_id', applicationId)
      .maybeSingle();

    if (certCheckError && certCheckError.code !== 'PGRST116') {
      throw new Error(`Failed to check existing certificate: ${certCheckError.message}`);
    }

    if (existingCert) {
      throw new Error('Certificate already exists for this application.');
    }

    // Extract user names from application data
    const userDetails = appData.user_details as any;
    const partnerDetails = (appData.partner_form || appData.partner_details) as any;

    const groomName = userDetails?.firstName && userDetails?.lastName
      ? `${userDetails.firstName} ${userDetails.lastName}`.trim()
      : userDetails?.firstName || 'N/A';

    const brideName = partnerDetails?.firstName && partnerDetails?.lastName
      ? `${partnerDetails.firstName} ${partnerDetails.lastName}`.trim()
      : partnerDetails?.firstName || 'N/A';

    // Create certificate record in database
    await certificateService.issueCertificate(
      appData.user_id,
      applicationId,
      appData.certificate_number,
      appData.registration_date,
      groomName,
      brideName,
      false // canDownload defaults to false - admin must enable it
    );

    // Get user details for personalized notification
    const userName = userDetails?.firstName
      ? `${userDetails.firstName} ${userDetails.lastName || ''}`.trim()
      : 'Applicant';

    // Create notification for the user that their certificate is ready
    try {
      await notificationService.createNotification({
        userId: appData.user_id,
        applicationId: applicationId,
        type: 'certificate_ready',
        title: '🎉 Your Certificate is Ready!',
        message: `Dear ${userName}, your marriage certificate has been generated and is now available for download! Certificate Number: ${appData.certificate_number}. You can download it from your dashboard.`,
      });
    } catch (notificationError: any) {
      // Log error but don't fail the generation - notification is not critical
      console.error('Failed to create certificate notification:', notificationError);
    }

    // Create audit log
    await auditService.createLog({
      actorId,
      actorName,
      actorRole: 'admin',
      action: 'certificate_generated',
      resourceType: 'application',
      resourceId: applicationId,
      details: { certificateNumber: appData.certificate_number },
    });
  },

  async unverifyApplication(applicationId: string, actorId: string, actorName: string): Promise<Application> {
    // --- Delete certificate record from database before unverifying ---
    try {
      const existingCert = await certificateService.getCertificateByApplicationId(applicationId);
      if (existingCert) {
        const { error: deleteError } = await supabase
          .from('certificates')
          .delete()
          .eq('id', existingCert.id);

        if (deleteError) {
          console.error('Failed to delete certificate record:', deleteError);
        }
      }
    } catch (certDeleteError) {
      console.error('Error cleaning up certificate during unverify:', certDeleteError);
    }

    const { data, error } = await supabase
      .from('applications')
      .update({
        verified: false,
        verified_at: null,
        verified_by: null,
      })
      .eq('id', applicationId)
      .select(`
        *,
        documents (*)
      `)
      .single();

    if (error) {
      throw new Error(error.message);
    }

    await auditService.createLog({
      actorId,
      actorName,
      actorRole: 'admin',
      action: 'application_unverified',
      resourceType: 'application',
      resourceId: applicationId,
    });

    return applicationService.mapApplication(data);
  },

  async updateApplication(
    applicationId: string,
    updates: {
      userDetails?: any;
      partnerForm?: any;
      userAddress?: any;
      userCurrentAddress?: any;
      partnerAddress?: any;
      partnerCurrentAddress?: any;
      declarations?: Record<string, boolean | string>; // Allow both boolean and string values (for marriageDate)
    },
    actorId: string,
    actorName: string
  ): Promise<Application> {
    const updatedData: any = {};

    if (updates.userDetails) updatedData.user_details = updates.userDetails;
    if (updates.partnerForm) updatedData.partner_form = updates.partnerForm;
    if (updates.userAddress) updatedData.user_address = updates.userAddress;
    if (updates.userCurrentAddress) updatedData.user_current_address = updates.userCurrentAddress;
    if (updates.partnerAddress) updatedData.partner_address = updates.partnerAddress;
    if (updates.partnerCurrentAddress) updatedData.partner_current_address = updates.partnerCurrentAddress;
    if (updates.declarations) updatedData.declarations = updates.declarations;

    updatedData.updated_at = new Date().toISOString();

    const { data, error } = await supabase
      .from('applications')
      .update(updatedData)
      .eq('id', applicationId)
      .select(`
        *,
        documents (*)
      `)
      .single();

    if (error) {
      throw new Error(error.message);
    }

    await auditService.createLog({
      actorId,
      actorName,
      actorRole: 'admin',
      action: 'application_updated',
      resourceType: 'application',
      resourceId: applicationId,
      details: { updatedFields: Object.keys(updatedData) },
    });

    return applicationService.mapApplication(data);
  },

  async getUserEmails(userIds: string[]): Promise<Record<string, string>> {
    // Call the database function to get user emails
    const { data, error } = await supabase.rpc('get_user_emails', {
      user_ids: userIds,
    });

    if (error) {
      console.error('Failed to fetch user emails:', error);
      // Return empty object on error to prevent breaking the UI
      return {};
    }

    // Convert array to record (map) for easy lookup
    const emailMap: Record<string, string> = {};
    if (data) {
      data.forEach((item: { user_id: string; email: string }) => {
        emailMap[item.user_id] = item.email || 'N/A';
      });
    }

    return emailMap;
  },

  async createApplicationForOfflineUser(
    applicantData: {
      email: string;
      password: string;
    },
    applicationData: {
      userDetails: any;
      partnerForm: any;
      userAddress: any;
      userCurrentAddress: any;
      partnerAddress: any;
      partnerCurrentAddress: any;
      declarations: Record<string, boolean | string>;
    },
    adminId: string,
    adminName: string
  ): Promise<{ application: Application; credentials: { email: string; password: string } }> {
    try {
      // Step 1: Call edge function to create user account
      // Ensure we have a valid session before calling the function
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();

      if (sessionError || !session) {
        throw new Error('Authentication required. Please log in again.');
      }

      // Use fetch directly to have better control over error handling
      const supabaseUrl = (import.meta as any).env.VITE_SUPABASE_URL;
      const functionUrl = `${supabaseUrl}/functions/v1/create-proxy-user`;

      let functionData: any = null;

      try {
        const response = await fetch(functionUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${session.access_token}`,
            'apikey': (import.meta as any).env.VITE_SUPABASE_ANON_KEY || '',
          },
          body: JSON.stringify({
            email: applicantData.email,
            password: applicantData.password,
            adminId: adminId,
            adminName: adminName,
          }),
        });

        // Parse response body
        const responseText = await response.text();
        try {
          functionData = JSON.parse(responseText);
        } catch (parseErr) {
          // If response is not JSON, treat it as error
          throw new Error(responseText || 'Failed to create user account');
        }

        // Check if response indicates an error
        if (!response.ok) {
          const errorMessage = functionData?.error || functionData?.message || 'Failed to create user account';
          const errorCode = functionData?.code || '';

          console.error('Edge function returned error:', {
            status: response.status,
            error: errorMessage,
            code: errorCode,
            fullResponse: functionData,
          });

          // Check if it's a user already exists error (409 Conflict)
          if (response.status === 409 ||
            errorCode === 'USER_ALREADY_EXISTS' ||
            errorMessage.toLowerCase().includes('already exists') ||
            errorMessage.toLowerCase().includes('already registered') ||
            errorMessage.toLowerCase().includes('email address is already')) {
            throw new Error('A user with this email address already exists. Please use a different email.');
          }

          throw new Error(errorMessage);
        }

        // Verify success response
        if (!functionData || !functionData.success) {
          const errorMessage = functionData?.error || functionData?.message || 'Failed to create user account';
          const errorCode = functionData?.code || '';

          // Check if it's a user already exists error
          if (errorCode === 'USER_ALREADY_EXISTS' ||
            errorMessage.toLowerCase().includes('already exists') ||
            errorMessage.toLowerCase().includes('already registered')) {
            throw new Error('A user with this email address already exists. Please use a different email.');
          }

          throw new Error(errorMessage);
        }
      } catch (fetchError: any) {
        console.error('Error calling edge function:', fetchError);

        // If it's already our custom error, re-throw it
        if (fetchError.message && (
          fetchError.message.includes('already exists') ||
          fetchError.message.includes('already registered')
        )) {
          throw fetchError;
        }

        // Otherwise, wrap it in a user-friendly message
        throw new Error(fetchError.message || 'Failed to create user account. Please try again.');
      }

      const { userId, email: userEmail, password } = functionData;

      // Step 2: Create application draft with proxy flags
      const { data: appData, error: appError } = await supabase
        .from('applications')
        .insert({
          user_id: userId,
          status: 'draft',
          progress: 0,
          created_by_admin_id: adminId,
          is_proxy_application: true,
          offline_applicant_contact: {},
          proxy_user_email: userEmail,
        })
        .select()
        .single();

      if (appError) {
        throw new Error(`Failed to create application: ${appError.message}`);
      }

      // Step 3: Update application with all form data
      const updatedData: any = {
        user_details: applicationData.userDetails,
        partner_form: applicationData.partnerForm,
        user_address: applicationData.userAddress,
        user_current_address: applicationData.userCurrentAddress,
        partner_address: applicationData.partnerAddress,
        partner_current_address: applicationData.partnerCurrentAddress,
        declarations: applicationData.declarations,
      };

      // Calculate progress based on actual data filled
      let progress = 0;

      // Check if user details are actually filled (not just empty object)
      const hasUserDetails = updatedData.user_details &&
        updatedData.user_details.firstName &&
        updatedData.user_details.dateOfBirth &&
        updatedData.user_details.aadhaarNumber &&
        updatedData.user_details.mobileNumber;
      if (hasUserDetails) progress += 20;

      // Check if partner details are actually filled
      const hasPartnerDetails = updatedData.partner_form &&
        updatedData.partner_form.firstName &&
        updatedData.partner_form.dateOfBirth &&
        (updatedData.partner_form.aadhaarNumber || updatedData.partner_form.idNumber);
      if (hasPartnerDetails) progress += 20;

      // Check if addresses are actually filled
      const hasUserAddress = updatedData.user_address &&
        ((updatedData.user_address as any)?.villageStreet || updatedData.user_address?.street) &&
        updatedData.user_address?.state;
      const hasPartnerAddress = updatedData.partner_address &&
        ((updatedData.partner_address as any)?.villageStreet || updatedData.partner_address?.street) &&
        updatedData.partner_address?.state;
      if (hasUserAddress || hasPartnerAddress) progress += 20;

      // Check if declarations are actually filled (not just empty object)
      const hasDeclarations = updatedData.declarations &&
        (updatedData.declarations.consent === true || updatedData.declarations.consent === false) &&
        (updatedData.declarations.accuracy === true || updatedData.declarations.accuracy === false) &&
        (updatedData.declarations.legal === true || updatedData.declarations.legal === false);
      if (hasDeclarations) progress += 20;

      // Documents will add remaining 20% (checked separately when documents are uploaded)
      updatedData.progress = Math.min(progress, 80);

      updatedData.updated_at = new Date().toISOString();

      const { data: updatedAppData, error: updateError } = await supabase
        .from('applications')
        .update(updatedData)
        .eq('id', appData.id)
        .select(`
          *,
          documents (*)
        `)
        .single();

      if (updateError) {
        throw new Error(`Failed to update application: ${updateError.message}`);
      }

      // Step 4: Store credentials in proxy_user_credentials table
      const { error: credError } = await supabase
        .from('proxy_user_credentials')
        .insert({
          user_id: userId,
          application_id: appData.id,
          email: userEmail,
          password: applicantData.password, // Use the input password directly to ensure it's captured
          created_by_admin_id: adminId,
        });

      if (credError) {
        console.error('Failed to store credentials:', credError);
        // Throw error so the user and UI are aware that credentials weren't saved
        throw new Error(`Application created but failed to save credentials: ${credError.message}`);
      }

      // Step 5: Create audit log entry
      await auditService.createLog({
        actorId: adminId,
        actorName: adminName,
        actorRole: 'admin',
        action: 'proxy_application_created',
        resourceType: 'application',
        resourceId: appData.id,
        details: {
          proxyUserEmail: userEmail,
          isProxyApplication: true,
        },
      });

      // Step 6: Return application and credentials
      return {
        application: applicationService.mapApplication(updatedAppData),
        credentials: {
          email: userEmail,
          password: password,
        },
      };
    } catch (error: any) {
      console.error('Error creating proxy application:', error);
      throw error;
    }
  },

  async createDivorceApplicationForOfflineUser(
    applicantData: {
      email: string;
      password: string;
    },
    adminId: string,
    adminName: string
  ): Promise<{ application: DivorceApplication; credentials: { email: string; password: string } }> {
    try {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !session) {
        throw new Error('Authentication required. Please log in again.');
      }

      const supabaseUrl = (import.meta as any).env.VITE_SUPABASE_URL;
      const functionUrl = `${supabaseUrl}/functions/v1/create-proxy-user`;

      const response = await fetch(functionUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`,
          'apikey': (import.meta as any).env.VITE_SUPABASE_ANON_KEY || '',
        },
        body: JSON.stringify({
          email: applicantData.email,
          password: applicantData.password,
          adminId: adminId,
          adminName: adminName,
        }),
      });

      const responseText = await response.text();
      let functionData: any = null;
      try {
        functionData = JSON.parse(responseText);
      } catch (parseErr) {
        throw new Error(responseText || 'Failed to create user account');
      }

      if (!response.ok || !functionData?.success) {
        const errorMessage = functionData?.error || functionData?.message || 'Failed to create user account';
        if (errorMessage.toLowerCase().includes('already exists') || errorMessage.toLowerCase().includes('already registered')) {
          throw new Error('A user with this email address already exists. Please use a different email.');
        }
        throw new Error(errorMessage);
      }

      const { userId, email: userEmail, password } = functionData;

      // Create draft divorce application
      const { data: draftData, error: draftError } = await supabase
        .from('divorce_applications')
        .insert({
          user_id: userId,
          status: 'draft',
          progress: 0,
          created_by_admin_id: adminId,
          is_proxy_application: true,
          proxy_user_email: userEmail,
          offline_applicant_contact: {
            email: userEmail,
            password: applicantData.password,
          },
          user_details: {},
          partner_form: {},
          user_address: {},
          user_current_address: {},
          partner_address: {},
          partner_current_address: {},
          declarations: {},
        })
        .select(`
          *,
          documents:divorce_documents (*)
        `)
        .single();

      if (draftError) {
        throw new Error(`Failed to create divorce application: ${draftError.message}`);
      }

      // Store credentials in proxy_user_credentials table as well
      try {
        await supabase
          .from('proxy_user_credentials')
          .insert({
            user_id: userId,
            application_id: draftData.id,
            email: userEmail,
            password: applicantData.password,
            created_by_admin_id: adminId,
          });
      } catch (credErr) {
        console.warn('Failed to insert into proxy_user_credentials (non-critical, stored in offline_applicant_contact):', credErr);
      }

      await auditService.createLog({
        actorId: adminId,
        actorName: adminName,
        actorRole: 'admin',
        action: 'proxy_divorce_application_created',
        resourceType: 'divorce_application',
        resourceId: draftData.id,
        details: {
          proxyUserEmail: userEmail,
          isProxyApplication: true,
        },
      });

      return {
        application: divorceApplicationService.mapDivorceApplication(draftData),
        credentials: {
          email: userEmail,
          password: password,
        },
      };
    } catch (error: any) {
      console.error('Error creating proxy divorce application:', error);
      throw error;
    }
  },

  async getPendingDivorceApplications(adminId: string): Promise<DivorceApplication[]> {
    let { data, error } = await supabase
      .from('divorce_applications')
      .select(`
        *,
        documents:divorce_documents (*)
      `)
      .eq('created_by_admin_id', adminId)
      .in('status', ['draft', 'under_review'])
      .is('deleted_at', null)
      .order('last_updated', { ascending: false });

    if (error && isDeletedAtMissingError(error)) {
      const retry = await supabase
        .from('divorce_applications')
        .select(`
          *,
          documents:divorce_documents (*)
        `)
        .eq('created_by_admin_id', adminId)
        .in('status', ['draft', 'under_review'])
        .order('last_updated', { ascending: false });
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      console.error('Error fetching pending divorce applications:', error);
      return [];
    }

    return (data || []).map(app => {
      const mapped = divorceApplicationService.mapDivorceApplication(app);
      return {
        ...mapped,
        progress: divorceApplicationService.calculateActualProgress(mapped),
      };
    });
  },

  async moveApplicationToTrash(applicationId: string, actorId: string, actorName: string): Promise<void> {
    const { data: appData, error: fetchError } = await supabase
      .from('applications')
      .select('status, user_id, verified')
      .eq('id', applicationId)
      .single();

    if (fetchError || !appData) {
      throw new Error('Application not found');
    }

    if (appData.verified) {
      throw new Error('Cannot delete a verified application. Please unverify it first.');
    }

    const now = new Date().toISOString();
    const { error: updateError } = await supabase
      .from('applications')
      .update({
        deleted_at: now,
        deleted_by: actorId,
        deleted_by_name: actorName,
        last_updated: now,
      })
      .eq('id', applicationId);

    if (updateError) {
      if (isDeletedAtMissingError(updateError)) {
        throw new Error(TRASH_SETUP_ERROR_MESSAGE);
      }
      throw new Error(updateError.message || 'Failed to move application to trash');
    }

    await auditService.createLog({
      actorId,
      actorName,
      actorRole: 'admin',
      action: 'application_moved_to_trash',
      resourceType: 'application',
      resourceId: applicationId,
      details: {
        previousStatus: appData.status,
        userId: appData.user_id,
        retentionDays: TRASH_RETENTION_DAYS,
      },
    });
  },

  async restoreApplication(applicationId: string, actorId: string, actorName: string): Promise<void> {
    const { error } = await supabase
      .from('applications')
      .update({
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        last_updated: new Date().toISOString(),
      })
      .eq('id', applicationId);

    if (error) {
      if (isDeletedAtMissingError(error)) {
        throw new Error(TRASH_SETUP_ERROR_MESSAGE);
      }
      throw new Error(error.message || 'Failed to restore application');
    }

    await auditService.createLog({
      actorId,
      actorName,
      actorRole: 'admin',
      action: 'application_restored',
      resourceType: 'application',
      resourceId: applicationId,
    });
  },

  async permanentlyDeleteApplication(applicationId: string, actorId: string, actorName: string): Promise<void> {
    const { data: appData, error: fetchError } = await supabase
      .from('applications')
      .select('status, user_id, verified')
      .eq('id', applicationId)
      .single();

    if (fetchError || !appData) {
      throw new Error('Application not found');
    }

    if (appData.verified) {
      throw new Error('Cannot delete a verified application. Please unverify it first.');
    }

    // Call the delete-application Edge Function (hard delete row + auth user)
    const { data: functionData, error: functionError } = await supabase.functions.invoke('delete-application', {
      body: {
        applicationId,
        adminId: actorId,
      }
    });

    if (functionError) {
      console.error('Error calling delete-application edge function:', functionError);

      let errorMessage = functionError.message || 'Failed to delete application';

      if (functionError.context && typeof functionError.context === 'object') {
        const context = functionError.context as any;
        if (context.error) errorMessage = context.error;
        if (context.message) errorMessage = context.message;
      }

      if (errorMessage.includes('401') || errorMessage.includes('Unauthorized')) {
        errorMessage = 'Unauthorized: Please verify you are logged in as an admin.';
      }

      throw new Error(errorMessage);
    }

    if (!functionData || !functionData.success) {
      const msg = functionData?.error || 'Failed to delete application (unknown error)';
      throw new Error(msg);
    }

    await auditService.createLog({
      actorId,
      actorName,
      actorRole: 'admin',
      action: 'application_permanently_deleted',
      resourceType: 'application',
      resourceId: applicationId,
      details: {
        previousStatus: appData.status,
        userId: appData.user_id,
        note: 'Permanently deleted from trash via admin action'
      }
    });
  },

  async deleteApplication(applicationId: string, actorId: string, actorName: string): Promise<void> {
    return this.moveApplicationToTrash(applicationId, actorId, actorName);
  },

  async getAgents(): Promise<{ id: string; email: string; name: string; nickname?: string | null; createdAt: string; disabled?: boolean }[]> {
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();

    if (sessionError || !session) {
      throw new Error('Authentication required.');
    }

    const { data: agents, error } = await supabase.rpc('list_agents');

    if (error) {
      throw new Error(error.message || 'Failed to fetch agents');
    }

    return agents || [];
  },

  async updateAgentNickname(
    agentId: string,
    nickname: string,
    actorId: string,
    actorName: string
  ): Promise<{ id: string; email: string; name: string; nickname: string | null }> {
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();

    if (sessionError || !session) {
      throw new Error('Authentication required.');
    }

    const cleanedNickname = nickname.trim() || null;

    const { data, error } = await supabase.rpc('update_agent_nickname', {
      target_user_id: agentId,
      new_nickname: cleanedNickname,
    });

    if (error) {
      if (error.code === 'PGRST202' || error.message?.includes('update_agent_nickname')) {
        throw new Error('Database function update_agent_nickname is not installed. Please run the SQL in supabase/agent-rpcs.sql in your Supabase SQL Editor.');
      }
      throw new Error(error.message || 'Failed to update agent nickname');
    }

    try {
      await auditService.createLog({
        actorId,
        actorName,
        actorRole: 'admin',
        action: 'agent_nickname_updated',
        resourceType: 'user',
        resourceId: agentId,
        details: { nickname: cleanedNickname },
      });
    } catch (auditErr) {
      console.warn('Audit logging failed for updateAgentNickname:', auditErr);
    }

    return data;
  },

  async promoteToAgent(email: string, actorId: string, actorName: string): Promise<{ id: string; email: string; name: string }> {
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();

    if (sessionError || !session) {
      throw new Error('Authentication required.');
    }

    const { data: user, error } = await supabase.rpc('promote_to_agent', { target_email: email });

    if (error) {
      throw new Error(error.message || 'Failed to promote user to agent');
    }

    if (!user) {
      throw new Error('Failed to promote user to agent');
    }

    await auditService.createLog({
      actorId,
      actorName,
      actorRole: 'admin',
      action: 'promoted_to_agent',
      resourceType: 'user',
      resourceId: user.id,
      details: { email }
    });

    return user;
  },

  async toggleAgentStatus(agentId: string, disabled: boolean, actorId: string, actorName: string): Promise<any> {
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();

    if (sessionError || !session) {
      throw new Error('Authentication required.');
    }

    const { data, error } = await supabase.rpc('toggle_agent_status', {
      target_user_id: agentId,
      is_disabled: disabled
    });

    if (error) {
      if (error.code === 'PGRST202' || error.message?.includes('toggle_agent_status')) {
        throw new Error('Database function toggle_agent_status is not installed. Please run the SQL in supabase/agent-rpcs.sql in your Supabase SQL Editor.');
      }
      throw new Error(error.message || `Failed to ${disabled ? 'disable' : 'enable'} agent`);
    }

    try {
      await auditService.createLog({
        actorId,
        actorName,
        actorRole: 'admin',
        action: disabled ? 'agent_disabled' : 'agent_enabled',
        resourceType: 'user',
        resourceId: agentId,
        details: { disabled }
      });
    } catch (auditErr) {
      console.warn('Audit logging failed for toggleAgentStatus:', auditErr);
    }

    return data;
  },

  async checkDivorceCertificateNumber(certificateNumber: string, currentApplicationId?: string): Promise<boolean> {
    const buildAppQuery = (excludeTrashed: boolean) => {
      let q = supabase
        .from('divorce_applications')
        .select('id')
        .eq('certificate_number', certificateNumber)
        .eq('verified', true);
      if (excludeTrashed) {
        q = q.is('deleted_at', null);
      }
      if (currentApplicationId) {
        q = q.neq('id', currentApplicationId);
      }
      return q;
    };

    let { data: appData, error: appError } = await buildAppQuery(true);
    if (appError && isDeletedAtMissingError(appError)) {
      const retry = await buildAppQuery(false);
      appData = retry.data;
      appError = retry.error;
    }
    if (appError) {
      console.error('Error checking certificate number in divorce applications:', appError);
      throw new Error('Failed to check certificate number uniqueness');
    }

    if (appData && appData.length > 0) return true;

    let certQuery = supabase
      .from('divorce_certificates')
      .select('id')
      .eq('certificate_number', certificateNumber);

    if (currentApplicationId) {
      certQuery = certQuery.neq('divorce_application_id', currentApplicationId);
    }

    const { data: certData, error: certError } = await certQuery;
    if (certError) {
      console.error('Error checking certificate number in divorce certificates:', certError);
      throw new Error('Failed to check certificate number uniqueness in certificates');
    }

    if (certData && certData.length > 0) return true;

    return this.checkCertificateNumber(certificateNumber, currentApplicationId);
  },

  async getDivorceApplications(
    page: number = 1,
    limit: number = 10,
    filters?: { search?: string; verified?: string; agentId?: string }
  ): Promise<{ data: DivorceApplication[]; count: number }> {
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const buildQuery = (excludeTrashed: boolean) => {
      let query = supabase
        .from('divorce_applications')
        .select(`*, documents:divorce_documents (*)`, { count: 'exact' });

      if (excludeTrashed) {
        query = query.is('deleted_at', null);
      }

      if (filters?.agentId) {
        query = query.eq('agent_id', filters.agentId);
      }

      if (filters?.verified && filters.verified !== 'all') {
        switch (filters.verified) {
          case 'verified':
            query = query.eq('verified', true);
            break;
          case 'unverified':
          case 'submitted':
            query = query
              .eq('status', 'submitted')
              .or('verified.is.false,verified.is.null');
            break;
          case 'draft':
            query = query.eq('status', 'draft');
            break;
          case 'noted':
            query = query.not('admin_comment', 'is', null).neq('admin_comment', '');
            break;
        }
      }

      if (filters?.search && filters.search.trim()) {
        const term = filters.search.trim();
        const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(term);

        const searchClauses: string[] = [
          `certificate_number.ilike.%${term}%`,
          `user_details->>firstName.ilike.%${term}%`,
          `user_details->>lastName.ilike.%${term}%`,
          `partner_form->>firstName.ilike.%${term}%`,
          `partner_form->>lastName.ilike.%${term}%`,
          `user_details->>mobileNumber.ilike.%${term}%`,
          `partner_form->>mobileNumber.ilike.%${term}%`,
          `proxy_user_email.ilike.%${term}%`,
        ];

        if (isUUID) {
          searchClauses.push(`id.eq.${term}`);
        }

        query = query.or(searchClauses.join(','));
      }

      return query
        .order('created_at', { ascending: false })
        .range(from, to);
    };

    let { data, error, count } = await buildQuery(true);
    if (error && isDeletedAtMissingError(error)) {
      const retry = await buildQuery(false);
      data = retry.data;
      error = retry.error;
      count = retry.count;
    }

    if (error) {
      console.error('Error fetching divorce applications:', error);
      throw new Error(error.message);
    }

    return {
      data: (data || []).map((app) => divorceApplicationService.mapDivorceApplication(app)),
      count: count || 0,
    };
  },

  async getDivorceApplicationStats(): Promise<{
    total: number;
    pending: number;
    verified: number;
    unverified: number;
  }> {
    const runStats = async (excludeTrashed: boolean) => {
      let totalPromise = supabase
        .from('divorce_applications')
        .select('id', { count: 'exact', head: true });

      let pendingPromise = supabase
        .from('divorce_applications')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'submitted');

      let verifiedPromise = supabase
        .from('divorce_applications')
        .select('id', { count: 'exact', head: true })
        .eq('verified', true);

      let unverifiedPromise = supabase
        .from('divorce_applications')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'submitted')
        .or('verified.is.false,verified.is.null');

      if (excludeTrashed) {
        totalPromise = totalPromise.is('deleted_at', null);
        pendingPromise = pendingPromise.is('deleted_at', null);
        verifiedPromise = verifiedPromise.is('deleted_at', null);
        unverifiedPromise = unverifiedPromise.is('deleted_at', null);
      }

      return Promise.all([
        totalPromise,
        pendingPromise,
        verifiedPromise,
        unverifiedPromise,
      ]);
    };

    let [totalRes, pendingRes, verifiedRes, unverifiedRes] = await runStats(true);
    if (isDeletedAtMissingError(totalRes.error)) {
      [totalRes, pendingRes, verifiedRes, unverifiedRes] = await runStats(false);
    }

    return {
      total: totalRes.count || 0,
      pending: pendingRes.count || 0,
      verified: verifiedRes.count || 0,
      unverified: unverifiedRes.count || 0,
    };
  },

  async verifyDivorceApplication(
    applicationId: string,
    actorId: string,
    actorName: string,
    certificateNumber: string,
    registrationDate: string,
    registrarName: string,
    certificateDetails: CertificateDetails,
    talaqDates?: { talaqDate1?: string; talaqDate2?: string; talaqDate3?: string },
    divorceDate?: string
  ): Promise<DivorceApplication> {
    const updatePayload: any = {
      verified: true,
      verified_at: new Date().toISOString(),
      verified_by: actorId,
      certificate_number: certificateNumber,
      registration_date: registrationDate,
      registrar_name: registrarName,
      certificate_details: {
        ...certificateDetails,
        ...(talaqDates || {}),
      },
    };

      if (divorceDate) {
        updatePayload.divorce_date = divorceDate;
      } else if (talaqDates?.talaqDate3 || talaqDates?.talaqDate1) {
        updatePayload.divorce_date = talaqDates.talaqDate3 || talaqDates.talaqDate1;
      }

      if (talaqDates) {
        const { data: existingApp } = await supabase
          .from('divorce_applications')
          .select('declarations')
          .eq('id', applicationId)
          .single();

        updatePayload.declarations = {
          ...(existingApp?.declarations || {}),
          talaqDate1: talaqDates.talaqDate1,
          talaqDate2: talaqDates.talaqDate2,
          talaqDate3: talaqDates.talaqDate3,
        };
      }

      const { error } = await supabase
        .from('divorce_applications')
        .update(updatePayload)
        .eq('id', applicationId);

      if (error) {
        throw new Error(error.message);
      }

      const { data, error: fetchError } = await supabase
        .from('divorce_applications')
        .select(`
        *,
        documents:divorce_documents (*)
      `)
        .eq('id', applicationId)
        .single();

      if (fetchError || !data) {
        throw new Error(fetchError?.message || 'Failed to fetch updated divorce application');
      }

      const userDetails = data.user_details as any;
      const partnerDetails = data.partner_form as any;
      const husbandName = userDetails?.firstName && userDetails?.lastName
        ? `${userDetails.firstName} ${userDetails.lastName}`.trim()
        : userDetails?.firstName || 'Husband';

      const wifeName = partnerDetails?.firstName && partnerDetails?.lastName
        ? `${partnerDetails.firstName} ${partnerDetails.lastName}`.trim()
        : partnerDetails?.firstName || 'Wife';

      try {
        await notificationService.createNotification({
          userId: data.user_id,
          type: 'divorce_verified',
          title: 'Divorce Registration Application Verified',
          message: `Dear ${husbandName}, your divorce registration application has been verified successfully. Certificate Number: ${certificateNumber}.`,
        });
      } catch (notifErr) {
        console.error('Failed to create divorce verification notification:', notifErr);
      }

      await auditService.createLog({
        actorId,
        actorName,
        actorRole: 'admin',
        action: 'divorce_application_verified',
        resourceType: 'divorce_application',
        resourceId: applicationId,
        details: { certificateNumber, registrationDate },
      });

      try {
        const existingCert = await divorceCertificateService.getDivorceCertificateByApplicationId(applicationId);
        if (existingCert) {
          await divorceCertificateService.updateDivorceCertificate(existingCert.id, {
            certificateNumber,
            registrationDate,
            husbandName,
            wifeName,
          });
        } else {
          await divorceCertificateService.issueDivorceCertificate(
            data.user_id,
            applicationId,
            certificateNumber,
            registrationDate,
            husbandName,
            wifeName,
            false
          );
        }
      } catch (certErr: any) {
        console.error('Failed to issue divorce certificate record during verification:', certErr);
        await supabase
          .from('divorce_applications')
          .update({
            verified: false,
            verified_at: null,
            verified_by: null,
            certificate_number: null,
            registration_date: null,
          })
          .eq('id', applicationId);

        throw new Error(`Divorce certificate creation failed: ${certErr.message || 'Unknown error'}`);
      }

      return divorceApplicationService.mapDivorceApplication(data);
    },

  async unverifyDivorceApplication(applicationId: string, actorId: string, actorName: string): Promise < DivorceApplication > {
      try {
        const existingCert = await divorceCertificateService.getDivorceCertificateByApplicationId(applicationId);
        if(existingCert) {
          await supabase
            .from('divorce_certificates')
            .delete()
            .eq('id', existingCert.id);
        }
      } catch(certDeleteError) {
        console.error('Error cleaning up divorce certificate during unverify:', certDeleteError);
      }

    const { data, error } = await supabase
        .from('divorce_applications')
        .update({
          verified: false,
          verified_at: null,
          verified_by: null,
        })
        .eq('id', applicationId)
        .select(`
        *,
        documents:divorce_documents (*)
      `)
        .single();

      if(error) {
        throw new Error(error.message);
      }

    await auditService.createLog({
        actorId,
        actorName,
        actorRole: 'admin',
        action: 'divorce_application_unverified',
        resourceType: 'divorce_application',
        resourceId: applicationId,
      });

      return divorceApplicationService.mapDivorceApplication(data);
    },

      async updateDivorceApplicationComment(applicationId: string, comment: string, actorId: string, actorName: string): Promise < DivorceApplication > {
        const normalizedComment = comment.trim() || null;
        const { data, error } = await supabase
          .from('divorce_applications')
          .update({ admin_comment: normalizedComment, last_updated: new Date().toISOString() })
          .eq('id', applicationId)
          .select(`
        *,
        documents:divorce_documents (*)
      `)
          .single();

        if(error) {
          throw new Error(error.message);
        }

    await auditService.createLog({
          actorId,
          actorName,
          actorRole: 'admin',
          action: 'divorce_application_comment_updated',
          resourceType: 'divorce_application',
          resourceId: applicationId,
          details: { comment: normalizedComment },
        });

        return divorceApplicationService.mapDivorceApplication(data);
      },

  async moveDivorceApplicationToTrash(applicationId: string, actorId: string, actorName: string): Promise<void> {
    const { data: appData, error: fetchError } = await supabase
      .from('divorce_applications')
      .select('status, user_id, verified')
      .eq('id', applicationId)
      .single();

    if (fetchError || !appData) {
      throw new Error('Divorce application not found');
    }

    if (appData.verified) {
      throw new Error('Cannot delete a verified divorce application. Please unverify it first.');
    }

    const now = new Date().toISOString();
    const { error: updateError } = await supabase
      .from('divorce_applications')
      .update({
        deleted_at: now,
        deleted_by: actorId,
        deleted_by_name: actorName,
        last_updated: now,
      })
      .eq('id', applicationId);

    if (updateError) {
      if (isDeletedAtMissingError(updateError)) {
        throw new Error(TRASH_SETUP_ERROR_MESSAGE);
      }
      throw new Error(updateError.message || 'Failed to move divorce application to trash');
    }

    await auditService.createLog({
      actorId,
      actorName,
      actorRole: 'admin',
      action: 'divorce_application_moved_to_trash',
      resourceType: 'divorce_application',
      resourceId: applicationId,
      details: {
        previousStatus: appData.status,
        userId: appData.user_id,
        retentionDays: TRASH_RETENTION_DAYS,
      },
    });
  },

  async restoreDivorceApplication(applicationId: string, actorId: string, actorName: string): Promise<void> {
    const { error } = await supabase
      .from('divorce_applications')
      .update({
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        last_updated: new Date().toISOString(),
      })
      .eq('id', applicationId);

    if (error) {
      if (isDeletedAtMissingError(error)) {
        throw new Error(TRASH_SETUP_ERROR_MESSAGE);
      }
      throw new Error(error.message || 'Failed to restore divorce application');
    }

    await auditService.createLog({
      actorId,
      actorName,
      actorRole: 'admin',
      action: 'divorce_application_restored',
      resourceType: 'divorce_application',
      resourceId: applicationId,
    });
  },

  async permanentlyDeleteDivorceApplication(applicationId: string, actorId: string, actorName: string): Promise<void> {
    const { data: appData, error: fetchError } = await supabase
      .from('divorce_applications')
      .select('status, user_id, verified')
      .eq('id', applicationId)
      .maybeSingle();

    if (fetchError) {
      throw new Error(fetchError.message);
    }

    if (appData?.verified) {
      throw new Error('Cannot delete a verified divorce application. Please unverify it first.');
    }

    await supabase.from('divorce_documents').delete().eq('divorce_application_id', applicationId);
    await supabase.from('divorce_certificates').delete().eq('divorce_application_id', applicationId);
    const { error } = await supabase.from('divorce_applications').delete().eq('id', applicationId);
    if (error) throw new Error(error.message);

    await auditService.createLog({
      actorId,
      actorName,
      actorRole: 'admin',
      action: 'divorce_application_permanently_deleted',
      resourceType: 'divorce_application',
      resourceId: applicationId,
      details: {
        previousStatus: appData?.status,
        userId: appData?.user_id,
        note: 'Permanently deleted from trash via admin action',
      },
    });
  },

  async deleteDivorceApplication(applicationId: string, actorId: string, actorName: string): Promise<void> {
    return this.moveDivorceApplicationToTrash(applicationId, actorId, actorName);
  },

  async getTrashCounts(): Promise<{ marriage: number; divorce: number; total: number; schemaMissing?: boolean }> {
    const [marriageRes, divorceRes] = await Promise.all([
      supabase.from('applications').select('id', { count: 'exact', head: true }).not('deleted_at', 'is', null),
      supabase.from('divorce_applications').select('id', { count: 'exact', head: true }).not('deleted_at', 'is', null),
    ]);

    if (isDeletedAtMissingError(marriageRes.error) || isDeletedAtMissingError(divorceRes.error)) {
      return { marriage: 0, divorce: 0, total: 0, schemaMissing: true };
    }

    const marriage = marriageRes.count || 0;
    const divorce = divorceRes.count || 0;
    return { marriage, divorce, total: marriage + divorce, schemaMissing: false };
  },

  async purgeExpiredTrashedApplications(actorId: string, actorName: string): Promise<{ purgedMarriage: number; purgedDivorce: number }> {
    const cutoffIso = new Date(Date.now() - TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
    let purgedMarriage = 0;
    let purgedDivorce = 0;

    const [expiredMarriageRes, expiredDivorceRes] = await Promise.all([
      supabase
        .from('applications')
        .select('id, verified')
        .not('deleted_at', 'is', null)
        .lt('deleted_at', cutoffIso),
      supabase
        .from('divorce_applications')
        .select('id, verified')
        .not('deleted_at', 'is', null)
        .lt('deleted_at', cutoffIso),
    ]);

    if (isDeletedAtMissingError(expiredMarriageRes.error) || isDeletedAtMissingError(expiredDivorceRes.error)) {
      return { purgedMarriage: 0, purgedDivorce: 0 };
    }

    for (const row of expiredMarriageRes.data || []) {
      if (row.verified) continue;
      try {
        await this.permanentlyDeleteApplication(row.id, actorId, actorName);
        purgedMarriage++;
      } catch (err) {
        console.warn('Failed to auto-purge expired marriage application:', row.id, err);
      }
    }

    for (const row of expiredDivorceRes.data || []) {
      if (row.verified) continue;
      try {
        await this.permanentlyDeleteDivorceApplication(row.id, actorId, actorName);
        purgedDivorce++;
      } catch (err) {
        console.warn('Failed to auto-purge expired divorce application:', row.id, err);
      }
    }

    return { purgedMarriage, purgedDivorce };
  },

  async getTrashedApplications(
    page: number = 1,
    limit: number = 10,
    filters?: { search?: string; type?: 'all' | 'marriage' | 'divorce' }
  ): Promise<{ data: TrashedApplicationItem[]; count: number; schemaMissing?: boolean }> {
    const typeFilter = filters?.type || 'all';
    const searchTerm = (filters?.search || '').trim().toLowerCase();

    const fetchMarriage = typeFilter === 'all' || typeFilter === 'marriage';
    const fetchDivorce = typeFilter === 'all' || typeFilter === 'divorce';

    const [marriageRes, divorceRes] = await Promise.all([
      fetchMarriage
        ? supabase
            .from('applications')
            .select(`*, documents (*)`)
            .not('deleted_at', 'is', null)
            .order('deleted_at', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
      fetchDivorce
        ? supabase
            .from('divorce_applications')
            .select(`*, documents:divorce_documents (*)`)
            .not('deleted_at', 'is', null)
            .order('deleted_at', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (isDeletedAtMissingError(marriageRes.error) || isDeletedAtMissingError(divorceRes.error)) {
      return { data: [], count: 0, schemaMissing: true };
    }

    if (marriageRes.error) {
      throw new Error(marriageRes.error.message);
    }
    if (divorceRes.error) {
      throw new Error(divorceRes.error.message);
    }

    const marriageApps = (marriageRes.data || []).map((row) => applicationService.mapApplication(row));
    const divorceApps = (divorceRes.data || []).map((row) => divorceApplicationService.mapDivorceApplication(row));

    const userIds = [...new Set([...marriageApps.map((a) => a.userId), ...divorceApps.map((a) => a.userId)])];
    const emailMap = userIds.length > 0 ? await this.getUserEmails(userIds).catch(() => ({} as Record<string, string>)) : {};

    const toName = (details?: any) =>
      details?.firstName ? `${details.firstName}${details.lastName ? ' ' + details.lastName : ''}` : '-';

    let items: TrashedApplicationItem[] = [
      ...marriageApps.map((app) => ({
        id: app.id,
        userId: app.userId,
        kind: 'marriage' as const,
        email: emailMap[app.userId] || app.proxyUserEmail || 'N/A',
        status: app.status,
        verified: Boolean(app.verified),
        deletedAt: app.deletedAt || app.lastUpdated,
        deletedBy: app.deletedBy,
        deletedByName: app.deletedByName,
        daysRemaining: getTrashDaysRemaining(app.deletedAt),
        adminComment: app.adminComment,
        primaryName: toName(app.userDetails),
        secondaryName: toName(app.partnerForm),
        primaryPhone: app.userDetails?.mobileNumber || '-',
        secondaryPhone: app.partnerForm?.mobileNumber || '-',
        certificateNumber: app.certificateNumber,
        application: app,
      })),
      ...divorceApps.map((app) => ({
        id: app.id,
        userId: app.userId,
        kind: 'divorce' as const,
        email: emailMap[app.userId] || app.proxyUserEmail || 'N/A',
        status: app.status,
        verified: Boolean(app.verified),
        deletedAt: app.deletedAt || app.lastUpdated,
        deletedBy: app.deletedBy,
        deletedByName: app.deletedByName,
        daysRemaining: getTrashDaysRemaining(app.deletedAt),
        adminComment: app.adminComment,
        primaryName: toName(app.userDetails),
        secondaryName: toName(app.partnerForm),
        primaryPhone: app.userDetails?.mobileNumber || '-',
        secondaryPhone: app.partnerForm?.mobileNumber || '-',
        certificateNumber: app.certificateNumber,
        application: app,
      })),
    ];

    if (searchTerm) {
      items = items.filter((item) =>
        [
          item.id,
          item.primaryName,
          item.secondaryName,
          item.primaryPhone,
          item.secondaryPhone,
          item.email,
          item.certificateNumber || '',
          item.deletedByName || '',
          item.adminComment || '',
        ].some((val) => val.toLowerCase().includes(searchTerm))
      );
    }

    items.sort((a, b) => new Date(b.deletedAt).getTime() - new Date(a.deletedAt).getTime());

    const total = items.length;
    const start = (page - 1) * limit;
    return {
      data: items.slice(start, start + limit),
      count: total,
      schemaMissing: false,
    };
  },

  async approveDivorceDocument(documentId: string, actorId: string, actorName: string): Promise<void> {
    await documentService.approveDivorceDocument(documentId);

    await auditService.createLog({
      actorId,
      actorName,
      actorRole: 'admin',
      action: 'divorce_document_approved',
      resourceType: 'divorce_document',
      resourceId: documentId,
    });
  },

    async rejectDivorceDocument(
      documentId: string,
      reason: string,
      actorId: string,
      actorName: string,
      sendEmail: boolean = false,
      userEmail ?: string
    ): Promise < void> {
      const { data: documentData, error: docError } = await supabase
        .from('divorce_documents')
        .select('*, divorce_applications!inner(user_id, user_details)')
        .eq('id', documentId)
        .single();

      if(docError || !documentData) {
  throw new Error('Divorce document not found');
}

const application = documentData.divorce_applications as any;
const userId = application.user_id;

await documentService.rejectDivorceDocument(documentId);

const getDocumentTypeLabel = (type: string): string => {
  const labels: Record<string, string> = {
    aadhaar: 'Aadhaar Card',
    tenth_certificate: 'Madhyamik Admit Card',
    voter_id: 'Voter ID',
    id: 'ID Document',
    photo: 'Photo',
    certificate: 'Certificate',
    other: 'Other',
  };
  return labels[type] || type;
};

const getPersonLabel = (belongsTo?: string): string => {
  if (!belongsTo) return '';
  switch (belongsTo) {
    case 'user':
      return 'Husband\'s';
    case 'partner':
      return 'Wife\'s';
    case 'joint':
      return 'Joint / Marriage';
    default:
      return '';
  }
};

const documentTypeLabel = getDocumentTypeLabel(documentData.type);
const personLabel = getPersonLabel(documentData.belongs_to);
const documentTitle = personLabel ? `${personLabel} ${documentTypeLabel}` : documentTypeLabel;

try {
  await notificationService.createNotification({
    userId,
    applicationId: documentData.divorce_application_id,
    documentId,
    type: 'document_rejected',
    title: `Document Rejected: ${documentTitle}`,
    message: `Your ${documentTitle} has been rejected by the administrator. Reason: ${reason}. Please re-upload a valid document.`,
  });
} catch (notifError) {
  console.warn('Failed to send in-app notification:', notifError);
}

await auditService.createLog({
  actorId,
  actorName,
  actorRole: 'admin',
  action: 'divorce_document_rejected',
  resourceType: 'divorce_document',
  resourceId: documentId,
  details: {
    reason,
    documentType: documentData.type,
    belongsTo: documentData.belongs_to,
    applicationId: documentData.divorce_application_id,
    sendEmail,
  },
});
  }
};
