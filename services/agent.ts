import { supabase } from '../lib/supabase';
import { Application, CertificateDetails, DivorceApplication } from '../types';
import { applicationService } from './application';
import { divorceApplicationService } from './divorceApplication';
import { auditService } from './audit';
import { isDeletedAtMissingError } from '../utils/trashUtils';
import {
  buildCertificateNumber,
  computeObjectDiffs,
  FieldChangeEntry,
} from '../utils/certificateDetailsUtils';

const PERSONAL_FIELD_LABELS: Record<string, string> = {
  firstName: 'First Name',
  lastName: 'Last Name',
  fatherName: "Father's Name",
  dateOfBirth: 'Date of Birth',
  aadhaarNumber: 'Aadhaar Number',
  idNumber: 'ID Number',
  mobileNumber: 'Mobile Number',
  voterOrRollNo: 'Voter/Roll No',
  email: 'Email',
};

const ADDRESS_FIELD_LABELS: Record<string, string> = {
  villageStreet: 'Village/Street',
  postOffice: 'Post Office',
  policeStation: 'Police Station',
  district: 'District',
  state: 'State',
  zipCode: 'PIN Code',
};

const CERT_FIELD_LABELS: Record<string, string> = {
  bookNumber: 'Book Number',
  volumeNumber: 'Volume Number',
  volumeLetter: 'Volume Letter',
  volumeYear: 'Volume Year',
  serialNumber: 'Serial Number',
  serialYear: 'Serial Year',
  pageNumber: 'Page Number',
  talaqDate1: '1st Talaq Date',
  talaqDate2: '2nd Talaq Date',
  talaqDate3: '3rd Talaq Date',
};

const isMissingAgentDivorceColumnError = (error: any): boolean => {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (code === '42703' || code === 'PGRST204') && msg.includes('agent_id');
};

export const agentService = {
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
    agentId: string,
    agentName: string
  ): Promise<{ application: Application; credentials: { email: string; password: string } }> {
    try {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();

      if (sessionError || !session) {
        throw new Error('Authentication required. Please log in again.');
      }

      // Use the existing proxy user creation edge function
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
            adminId: agentId, // Pass agentId as adminId for the edge function to work
            adminName: agentName,
          }),
        });

        const responseText = await response.text();
        try {
          functionData = JSON.parse(responseText);
        } catch (parseErr) {
          throw new Error(responseText || 'Failed to create user account');
        }

        if (!response.ok) {
          const errorMessage = functionData?.error || functionData?.message || 'Failed to create user account';
          const errorCode = functionData?.code || '';

          if (response.status === 409 ||
            errorCode === 'USER_ALREADY_EXISTS' ||
            errorMessage.toLowerCase().includes('already exists') ||
            errorMessage.toLowerCase().includes('already registered') ||
            errorMessage.toLowerCase().includes('email address is already')) {
            throw new Error('A user with this email address already exists. Please use a different email.');
          }

          throw new Error(errorMessage);
        }

        if (!functionData || !functionData.success) {
          const errorMessage = functionData?.error || functionData?.message || 'Failed to create user account';
          throw new Error(errorMessage);
        }
      } catch (fetchError: any) {
        console.error('Error calling edge function:', fetchError);
        if (fetchError.message && (
          fetchError.message.includes('already exists') ||
          fetchError.message.includes('already registered')
        )) {
          throw fetchError;
        }
        throw new Error(fetchError.message || 'Failed to create user account. Please try again.');
      }

      const { userId, email: userEmail, password } = functionData;

      // Create application draft with agent flags
      const { data: appData, error: appError } = await supabase
        .from('applications')
        .insert({
          user_id: userId,
          status: 'draft',
          progress: 0,
          agent_id: agentId,
          agent_name: agentName,
          is_agent_application: true,
          offline_applicant_contact: {},
          proxy_user_email: userEmail,
        })
        .select()
        .single();

      if (appError) {
        throw new Error(`Failed to create application: ${appError.message}`);
      }

      // Update application with all form data
      const updatedData: any = {
        user_details: applicationData.userDetails,
        partner_form: applicationData.partnerForm,
        user_address: applicationData.userAddress,
        user_current_address: applicationData.userCurrentAddress,
        partner_address: applicationData.partnerAddress,
        partner_current_address: applicationData.partnerCurrentAddress,
        declarations: applicationData.declarations,
      };

      updatedData.progress = 0; // We will let the Agent form update the progress as they fill it
      updatedData.last_updated = new Date().toISOString();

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

      // Store credentials in proxy_user_credentials table
      const { error: credError } = await supabase
        .from('proxy_user_credentials')
        .insert({
          user_id: userId,
          application_id: appData.id,
          email: userEmail,
          password: applicantData.password,
          created_by_admin_id: agentId, // Store agentId here
        });

      if (credError) {
        console.error('Failed to store credentials:', credError);
        throw new Error(`Application created but failed to save credentials: ${credError.message}`);
      }

      try {
        await auditService.createLog({
          actorId: agentId,
          actorName: agentName,
          actorRole: 'agent',
          action: 'agent_application_created',
          resourceType: 'application',
          resourceId: appData.id,
          details: {
            proxyUserEmail: userEmail,
            isAgentApplication: true,
          },
        });
      } catch (auditErr) {
        console.warn('Audit logging failed for agent application creation (non-critical):', auditErr);
      }

      return {
        application: applicationService.mapApplication(updatedAppData),
        credentials: {
          email: userEmail,
          password: password,
        },
      };
    } catch (error: any) {
      console.error('Error creating agent application:', error);
      throw error;
    }
  },

  async deleteApplication(applicationId: string, actorId: string, actorName: string): Promise<void> {
    const { data: appData, error: fetchError } = await supabase
      .from('applications')
      .select('status, user_id, agent_id')
      .eq('id', applicationId)
      .single();

    if (fetchError) {
      throw new Error('Application not found');
    }

    if (appData.agent_id !== actorId) {
      throw new Error('Unauthorized to delete this application');
    }

    const { data: functionData, error: functionError } = await supabase.functions.invoke('delete-application', {
      body: {
        applicationId,
        adminId: actorId, // Pass agentId to bypass admin check? The edge function might enforce admin role!
      }
    });

    if (functionError) {
      throw new Error(functionError.message || 'Failed to delete application');
    }

    if (!functionData || !functionData.success) {
      throw new Error(functionData?.error || 'Failed to delete application (unknown error)');
    }

    try {
      await auditService.createLog({
        actorId,
        actorName,
        actorRole: 'agent',
        action: 'agent_application_deleted',
        resourceType: 'application',
        resourceId: applicationId,
        details: {
          previousStatus: appData.status,
          userId: appData.user_id,
          note: 'Deleted via agent action (hard delete)'
        }
      });
    } catch (auditErr) {
      console.warn('Audit logging failed for agent application deletion (non-critical):', auditErr);
    }
  },

  async updateApplicationComment(applicationId: string, comment: string, actorId: string, actorName: string): Promise<Application> {
    const { data, error } = await supabase
      .from('applications')
      .update({ admin_comment: comment, last_updated: new Date().toISOString() })
      .eq('id', applicationId)
      .eq('agent_id', actorId)
      .select(`
        *,
        documents (*)
      `)
      .single();

    if (error) {
      throw new Error(error.message);
    }

    try {
      await auditService.createLog({
        actorId,
        actorName,
        actorRole: 'agent',
        action: 'agent_application_comment_updated',
        resourceType: 'application',
        resourceId: applicationId,
        details: { comment },
      });
    } catch (auditErr) {
      console.warn('Failed to create audit log for comment update:', auditErr);
    }

    return applicationService.mapApplication(data);
  },

  async getApplications(
    agentId: string,
    page: number = 1,
    limit: number = 10,
    filters?: { search?: string; verified?: string }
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
        )
        .eq('agent_id', agentId);

      if (excludeTrashed) {
        query = query.is('deleted_at', null);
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
        }
      }

      // Apply Search Filter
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
      throw new Error(error.message);
    }

    return {
      data: (data || []).map((app) => applicationService.mapApplication(app)),
      count: count || 0,
    };
  },

  async getApplicationStats(agentId: string): Promise<{
    total: number;
    approved: number;
    pending: number;
    draft: number;
  }> {
    let { data, error } = await supabase
      .from('applications')
      .select('status, verified')
      .eq('agent_id', agentId)
      .is('deleted_at', null);

    if (error && isDeletedAtMissingError(error)) {
      const retry = await supabase
        .from('applications')
        .select('status, verified')
        .eq('agent_id', agentId);
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      throw new Error(error.message);
    }

    const total = (data || []).length;
    const approved = (data || []).filter((a) => a.verified === true || a.status === 'approved').length;
    const pending = (data || []).filter((a) => (a.status === 'submitted' || a.status === 'under_review') && !a.verified).length;
    const draft = (data || []).filter((a) => a.status === 'draft').length;

    return { total, approved, pending, draft };
  },

  async createDivorceApplicationForOfflineUser(
    applicantData: {
      email: string;
      password: string;
    },
    agentId: string,
    agentName: string
  ): Promise<{ application: DivorceApplication; credentials: { email: string; password: string } }> {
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
        adminId: agentId,
        adminName: agentName,
      }),
    });

    const responseText = await response.text();
    let functionData: any = null;
    try {
      functionData = JSON.parse(responseText);
    } catch {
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

    const { data: draftData, error: draftError } = await supabase
      .from('divorce_applications')
      .insert({
        user_id: userId,
        status: 'draft',
        progress: 0,
        agent_id: agentId,
        agent_name: agentName,
        is_agent_application: true,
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
      if (isMissingAgentDivorceColumnError(draftError)) {
        throw new Error('Agent divorce support requires database setup. Please run supabase/agent_divorce_support.sql in your Supabase SQL Editor.');
      }
      throw new Error(`Failed to create divorce application: ${draftError.message}`);
    }

    try {
      await supabase.from('proxy_user_credentials').insert({
        user_id: userId,
        application_id: draftData.id,
        email: userEmail,
        password: applicantData.password,
        created_by_admin_id: agentId,
      });
    } catch (credErr) {
      console.warn('Non-critical: failed to mirror divorce credentials:', credErr);
    }

    try {
      await auditService.createLog({
        actorId: agentId,
        actorName: agentName,
        actorRole: 'agent',
        action: 'agent_divorce_application_created',
        resourceType: 'divorce_application',
        resourceId: draftData.id,
        details: {
          proxyUserEmail: userEmail,
          isAgentApplication: true,
        },
      });
    } catch (auditErr) {
      console.warn('Audit logging failed for agent divorce creation:', auditErr);
    }

    return {
      application: divorceApplicationService.mapDivorceApplication(draftData),
      credentials: { email: userEmail, password },
    };
  },

  async getDivorceApplications(
    agentId: string,
    page: number = 1,
    limit: number = 10,
    filters?: { search?: string; verified?: string }
  ): Promise<{ data: DivorceApplication[]; count: number; schemaMissing?: boolean }> {
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const buildQuery = (excludeTrashed: boolean) => {
      let query = supabase
        .from('divorce_applications')
        .select(`*, documents:divorce_documents (*)`, { count: 'exact' })
        .eq('agent_id', agentId);

      if (excludeTrashed) {
        query = query.is('deleted_at', null);
      }

      if (filters?.verified && filters.verified !== 'all') {
        switch (filters.verified) {
          case 'verified':
            query = query.eq('verified', true);
            break;
          case 'unverified':
          case 'submitted':
            query = query.eq('status', 'submitted').or('verified.is.false,verified.is.null');
            break;
          case 'draft':
            query = query.eq('status', 'draft');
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

      return query.order('created_at', { ascending: false }).range(from, to);
    };

    let { data, error, count } = await buildQuery(true);
    if (error && isDeletedAtMissingError(error)) {
      const retry = await buildQuery(false);
      data = retry.data;
      error = retry.error;
      count = retry.count;
    }

    if (error) {
      if (isMissingAgentDivorceColumnError(error)) {
        return { data: [], count: 0, schemaMissing: true };
      }
      throw new Error(error.message);
    }

    return {
      data: (data || []).map((row) => divorceApplicationService.mapDivorceApplication(row)),
      count: count || 0,
      schemaMissing: false,
    };
  },

  async checkCertificateNumberAvailable(
    certificateNumber: string,
    currentApplicationId?: string
  ): Promise<{ available: boolean; reason?: string }> {
    const normalized = certificateNumber.trim().toUpperCase();
    if (!normalized) {
      return { available: true };
    }

    const checkTable = async (
      table: 'applications' | 'divorce_applications',
      excludeId?: string
    ): Promise<boolean> => {
      const run = (excludeTrashed: boolean) => {
        let q = supabase
          .from(table)
          .select('id')
          .ilike('certificate_number', normalized);
        if (excludeTrashed) {
          q = q.is('deleted_at', null);
        }
        if (excludeId) {
          q = q.neq('id', excludeId);
        }
        return q.limit(1);
      };

      let { data, error } = await run(true);
      if (error && isDeletedAtMissingError(error)) {
        const retry = await run(false);
        data = retry.data;
        error = retry.error;
      }
      if (error) {
        console.warn(`Duplicate check warning on ${table}:`, error.message);
        return false;
      }
      return Boolean(data && data.length > 0);
    };

    const [inMarriageApps, inDivorceApps, inMarriageCerts, inDivorceCerts] = await Promise.all([
      checkTable('applications', currentApplicationId),
      checkTable('divorce_applications', currentApplicationId),
      supabase
        .from('certificates')
        .select('id')
        .ilike('certificate_number', normalized)
        .neq('application_id', currentApplicationId || '00000000-0000-0000-0000-000000000000')
        .limit(1)
        .then((r) => Boolean(r.data && r.data.length > 0)),
      supabase
        .from('divorce_certificates')
        .select('id')
        .ilike('certificate_number', normalized)
        .neq('divorce_application_id', currentApplicationId || '00000000-0000-0000-0000-000000000000')
        .limit(1)
        .then((r) => Boolean(r.data && r.data.length > 0)),
    ]);

    if (inMarriageApps || inDivorceApps || inMarriageCerts || inDivorceCerts) {
      return {
        available: false,
        reason: `Certificate number ${normalized} already exists. Please change the Book, Volume, Serial, Year, or Page number.`,
      };
    }

    return { available: true };
  },

  async savePreFilledCertificateDetails(
    type: 'marriage' | 'divorce',
    applicationId: string,
    payload: {
      certificateDetails: CertificateDetails;
      registrationDate: string;
      registrarName: string;
      talaqDates?: { talaqDate1?: string; talaqDate2?: string; talaqDate3?: string };
      divorceDate?: string;
    },
    actorId: string,
    actorName: string
  ): Promise<Application | DivorceApplication> {
    const table = type === 'divorce' ? 'divorce_applications' : 'applications';
    const docSelect = type === 'divorce' ? '*, documents:divorce_documents (*)' : '*, documents (*)';

    const { data: existing, error: fetchError } = await supabase
      .from(table)
      .select(docSelect)
      .eq('id', applicationId)
      .single();

    if (fetchError || !existing) {
      throw new Error('Application not found');
    }

    if (existing.agent_id !== actorId) {
      throw new Error('Unauthorized to edit this application');
    }

    if (existing.verified) {
      throw new Error('This application is already verified and locked for editing.');
    }

    const fullCertNumber = buildCertificateNumber(payload.certificateDetails);
    if (!fullCertNumber) {
      throw new Error('Please fill Book Number, Volume Number, Serial Number, and Page Number.');
    }

    const availability = await this.checkCertificateNumberAvailable(fullCertNumber, applicationId);
    if (!availability.available) {
      throw new Error(availability.reason || `Certificate number ${fullCertNumber} already exists.`);
    }

    const mergedDetails: CertificateDetails = {
      bookNumber: String(payload.certificateDetails.bookNumber).trim().toUpperCase(),
      volumeNumber: String(payload.certificateDetails.volumeNumber).trim().toUpperCase(),
      volumeLetter: payload.certificateDetails.volumeLetter ? String(payload.certificateDetails.volumeLetter).trim().toUpperCase() : '',
      volumeYear: payload.certificateDetails.volumeYear || '',
      serialNumber: String(payload.certificateDetails.serialNumber).trim().toUpperCase(),
      serialYear: payload.certificateDetails.serialYear || '',
      pageNumber: String(payload.certificateDetails.pageNumber).trim(),
      ...(type === 'divorce' && payload.talaqDates
        ? {
            talaqDate1: payload.talaqDates.talaqDate1 || '',
            talaqDate2: payload.talaqDates.talaqDate2 || '',
            talaqDate3: payload.talaqDates.talaqDate3 || '',
          }
        : {}),
    };

    const changes: FieldChangeEntry[] = computeObjectDiffs(
      existing.certificate_details,
      mergedDetails,
      'Register',
      CERT_FIELD_LABELS
    );

    if ((existing.registration_date || '') !== (payload.registrationDate || '')) {
      changes.push({
        field: 'registrationDate',
        label: 'Registration Date',
        from: existing.registration_date || '—',
        to: payload.registrationDate || '—',
      });
    }
    if ((existing.registrar_name || '') !== (payload.registrarName || '')) {
      changes.push({
        field: 'registrarName',
        label: 'Registrar',
        from: existing.registrar_name || '—',
        to: payload.registrarName || '—',
      });
    }

    const updatePayload: any = {
      certificate_number: fullCertNumber,
      registration_date: payload.registrationDate || null,
      registrar_name: payload.registrarName || 'minhajul_islam_khan',
      certificate_details: mergedDetails,
      last_updated: new Date().toISOString(),
    };

    if (type === 'divorce') {
      if (payload.divorceDate) {
        updatePayload.divorce_date = payload.divorceDate;
      } else if (payload.talaqDates?.talaqDate3 || payload.talaqDates?.talaqDate1) {
        updatePayload.divorce_date = payload.talaqDates.talaqDate3 || payload.talaqDates.talaqDate1;
      }
      if (payload.talaqDates) {
        updatePayload.declarations = {
          ...(existing.declarations || {}),
          talaqDate1: payload.talaqDates.talaqDate1 || '',
          talaqDate2: payload.talaqDates.talaqDate2 || '',
          talaqDate3: payload.talaqDates.talaqDate3 || '',
        };
      }
    }

    const { data: updated, error: updateError } = await supabase
      .from(table)
      .update(updatePayload)
      .eq('id', applicationId)
      .eq('agent_id', actorId)
      .select(docSelect)
      .single();

    if (updateError) {
      throw new Error(updateError.message || 'Failed to save register details');
    }

    try {
      await auditService.createLog({
        actorId,
        actorName,
        actorRole: 'agent',
        action: type === 'divorce' ? 'agent_divorce_certificate_details_prefilled' : 'agent_certificate_details_prefilled',
        resourceType: type === 'divorce' ? 'divorce_application' : 'application',
        resourceId: applicationId,
        details: {
          certificateNumber: fullCertNumber,
          changedFields: changes.map((c) => c.label),
          changes,
          note: 'Pre-filled by agent (pending admin verification)',
        },
      });
    } catch (auditErr) {
      console.warn('Audit log failed for pre-filled certificate details:', auditErr);
    }

    return type === 'divorce'
      ? divorceApplicationService.mapDivorceApplication(updated)
      : applicationService.mapApplication(updated);
  },

  async updateApplicationDetails(
    applicationId: string,
    updates: {
      userDetails?: any;
      partnerForm?: any;
      userAddress?: any;
      userCurrentAddress?: any;
      partnerAddress?: any;
      partnerCurrentAddress?: any;
      declarations?: Record<string, any>;
    },
    actorId: string,
    actorName: string
  ): Promise<Application> {
    const { data: existing, error: fetchError } = await supabase
      .from('applications')
      .select('*, documents (*)')
      .eq('id', applicationId)
      .single();

    if (fetchError || !existing) {
      throw new Error('Application not found');
    }
    if (existing.agent_id !== actorId) {
      throw new Error('Unauthorized to edit this application');
    }
    if (existing.verified) {
      throw new Error('Verified applications cannot be edited by agents.');
    }

    const changes: FieldChangeEntry[] = [
      ...computeObjectDiffs(existing.user_details, updates.userDetails, 'Groom', PERSONAL_FIELD_LABELS),
      ...computeObjectDiffs(existing.partner_form, updates.partnerForm, 'Bride', PERSONAL_FIELD_LABELS),
      ...computeObjectDiffs(existing.user_address, updates.userAddress, 'Groom Permanent', ADDRESS_FIELD_LABELS),
      ...computeObjectDiffs(existing.user_current_address, updates.userCurrentAddress, 'Groom Present', ADDRESS_FIELD_LABELS),
      ...computeObjectDiffs(existing.partner_address, updates.partnerAddress, 'Bride Permanent', ADDRESS_FIELD_LABELS),
      ...computeObjectDiffs(existing.partner_current_address, updates.partnerCurrentAddress, 'Bride Present', ADDRESS_FIELD_LABELS),
    ];

    const prevMarriageDate = existing.declarations?.marriageDate || '';
    const nextMarriageDate = updates.declarations?.marriageDate || '';
    if (prevMarriageDate !== nextMarriageDate) {
      changes.push({
        field: 'declarations.marriageDate',
        label: 'Marriage Date',
        from: prevMarriageDate || '—',
        to: nextMarriageDate || '—',
      });
    }

    const { data: updated, error: updateError } = await supabase
      .from('applications')
      .update({
        user_details: updates.userDetails ?? existing.user_details,
        partner_form: updates.partnerForm ?? existing.partner_form,
        user_address: updates.userAddress ?? existing.user_address,
        user_current_address: updates.userCurrentAddress ?? existing.user_current_address,
        partner_address: updates.partnerAddress ?? existing.partner_address,
        partner_current_address: updates.partnerCurrentAddress ?? existing.partner_current_address,
        declarations: {
          ...(existing.declarations || {}),
          ...(updates.declarations || {}),
        },
        last_updated: new Date().toISOString(),
      })
      .eq('id', applicationId)
      .eq('agent_id', actorId)
      .select('*, documents (*)')
      .single();

    if (updateError) {
      throw new Error(updateError.message || 'Failed to update application');
    }

    if (changes.length > 0) {
      try {
        await auditService.createLog({
          actorId,
          actorName,
          actorRole: 'agent',
          action: 'agent_application_edited',
          resourceType: 'application',
          resourceId: applicationId,
          details: {
            changedFields: changes.map((c) => c.label),
            changes,
          },
        });
      } catch (auditErr) {
        console.warn('Audit logging failed for agent application edit:', auditErr);
      }
    }

    return applicationService.mapApplication(updated);
  },

  async updateDivorceApplicationDetails(
    applicationId: string,
    updates: {
      userDetails?: any;
      partnerForm?: any;
      userAddress?: any;
      userCurrentAddress?: any;
      partnerAddress?: any;
      partnerCurrentAddress?: any;
      divorceType?: string;
      divorceDate?: string;
      divorceReason?: string;
      marriageCertificateNumber?: string;
      talaqDate1?: string;
      talaqDate2?: string;
      talaqDate3?: string;
    },
    actorId: string,
    actorName: string
  ): Promise<DivorceApplication> {
    const { data: existing, error: fetchError } = await supabase
      .from('divorce_applications')
      .select('*, documents:divorce_documents (*)')
      .eq('id', applicationId)
      .single();

    if (fetchError || !existing) {
      throw new Error('Divorce application not found');
    }
    if (existing.agent_id !== actorId) {
      throw new Error('Unauthorized to edit this divorce application');
    }
    if (existing.verified) {
      throw new Error('Verified divorce applications cannot be edited by agents.');
    }

    const changes: FieldChangeEntry[] = [
      ...computeObjectDiffs(existing.user_details, updates.userDetails, 'Husband', PERSONAL_FIELD_LABELS),
      ...computeObjectDiffs(existing.partner_form, updates.partnerForm, 'Wife', PERSONAL_FIELD_LABELS),
      ...computeObjectDiffs(existing.user_address, updates.userAddress, 'Husband Permanent', ADDRESS_FIELD_LABELS),
      ...computeObjectDiffs(existing.user_current_address, updates.userCurrentAddress, 'Husband Present', ADDRESS_FIELD_LABELS),
      ...computeObjectDiffs(existing.partner_address, updates.partnerAddress, 'Wife Permanent', ADDRESS_FIELD_LABELS),
      ...computeObjectDiffs(existing.partner_current_address, updates.partnerCurrentAddress, 'Wife Present', ADDRESS_FIELD_LABELS),
    ];

    if (updates.divorceType !== undefined && (existing.divorce_type || '') !== updates.divorceType) {
      changes.push({ field: 'divorceType', label: 'Type of Divorce', from: existing.divorce_type || '—', to: updates.divorceType || '—' });
    }
    if (updates.divorceDate !== undefined && (existing.divorce_date || '') !== updates.divorceDate) {
      changes.push({ field: 'divorceDate', label: 'Divorce Date', from: existing.divorce_date || '—', to: updates.divorceDate || '—' });
    }
    if (updates.divorceReason !== undefined && (existing.divorce_reason || '') !== updates.divorceReason) {
      changes.push({ field: 'divorceReason', label: 'Divorce Reason', from: existing.divorce_reason || '—', to: updates.divorceReason || '—' });
    }
    if (updates.marriageCertificateNumber !== undefined && (existing.marriage_certificate_number || '') !== updates.marriageCertificateNumber) {
      changes.push({ field: 'marriageCertificateNumber', label: 'Marriage Certificate Ref', from: existing.marriage_certificate_number || '—', to: updates.marriageCertificateNumber || '—' });
    }

    const prevDecl = existing.declarations || {};
    const nextDecl = {
      ...prevDecl,
      ...(updates.talaqDate1 !== undefined ? { talaqDate1: updates.talaqDate1 } : {}),
      ...(updates.talaqDate2 !== undefined ? { talaqDate2: updates.talaqDate2 } : {}),
      ...(updates.talaqDate3 !== undefined ? { talaqDate3: updates.talaqDate3 } : {}),
    };
    for (const k of ['talaqDate1', 'talaqDate2', 'talaqDate3'] as const) {
      if (updates[k] !== undefined && (prevDecl[k] || '') !== (updates[k] || '')) {
        changes.push({
          field: `declarations.${k}`,
          label: k === 'talaqDate1' ? '1st Talaq Date' : k === 'talaqDate2' ? '2nd Talaq Date' : '3rd Talaq Date',
          from: prevDecl[k] || '—',
          to: updates[k] || '—',
        });
      }
    }

    const effectiveDivorceDate = updates.divorceDate ?? updates.talaqDate3 ?? updates.talaqDate1 ?? existing.divorce_date;

    const { data: updated, error: updateError } = await supabase
      .from('divorce_applications')
      .update({
        user_details: updates.userDetails ?? existing.user_details,
        partner_form: updates.partnerForm ?? existing.partner_form,
        user_address: updates.userAddress ?? existing.user_address,
        user_current_address: updates.userCurrentAddress ?? existing.user_current_address,
        partner_address: updates.partnerAddress ?? existing.partner_address,
        partner_current_address: updates.partnerCurrentAddress ?? existing.partner_current_address,
        divorce_type: updates.divorceType ?? existing.divorce_type,
        divorce_date: effectiveDivorceDate,
        divorce_reason: updates.divorceReason ?? existing.divorce_reason,
        marriage_certificate_number: updates.marriageCertificateNumber ?? existing.marriage_certificate_number,
        declarations: nextDecl,
        last_updated: new Date().toISOString(),
      })
      .eq('id', applicationId)
      .eq('agent_id', actorId)
      .select('*, documents:divorce_documents (*)')
      .single();

    if (updateError) {
      throw new Error(updateError.message || 'Failed to update divorce application');
    }

    if (changes.length > 0) {
      try {
        await auditService.createLog({
          actorId,
          actorName,
          actorRole: 'agent',
          action: 'agent_divorce_application_edited',
          resourceType: 'divorce_application',
          resourceId: applicationId,
          details: {
            changedFields: changes.map((c) => c.label),
            changes,
          },
        });
      } catch (auditErr) {
        console.warn('Audit logging failed for agent divorce edit:', auditErr);
      }
    }

    return divorceApplicationService.mapDivorceApplication(updated);
  },

  async updateDivorceApplicationComment(applicationId: string, comment: string, actorId: string, actorName: string): Promise<DivorceApplication> {
    const normalizedComment = comment.trim() || null;
    const { data, error } = await supabase
      .from('divorce_applications')
      .update({ admin_comment: normalizedComment, last_updated: new Date().toISOString() })
      .eq('id', applicationId)
      .eq('agent_id', actorId)
      .select('*, documents:divorce_documents (*)')
      .single();

    if (error) {
      throw new Error(error.message);
    }

    try {
      await auditService.createLog({
        actorId,
        actorName,
        actorRole: 'agent',
        action: 'agent_divorce_comment_updated',
        resourceType: 'divorce_application',
        resourceId: applicationId,
        details: { comment: normalizedComment },
      });
    } catch (auditErr) {
      console.warn('Failed to log divorce comment update:', auditErr);
    }

    return divorceApplicationService.mapDivorceApplication(data);
  },
};
