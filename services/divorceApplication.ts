import { supabase } from '../lib/supabase';
import { DivorceApplication, Document, DivorceType } from '../types';
import { isDeletedAtMissingError } from '../utils/trashUtils';

export const divorceApplicationService = {
  async getDivorceApplication(userId: string): Promise<DivorceApplication | null> {
    let { data, error } = await supabase
      .from('divorce_applications')
      .select(`
        *,
        documents:divorce_documents (*)
      `)
      .eq('user_id', userId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error && isDeletedAtMissingError(error)) {
      const retry = await supabase
        .from('divorce_applications')
        .select(`
          *,
          documents:divorce_documents (*)
        `)
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      if (error.code === 'PGRST116') {
        return null;
      }
      throw new Error(error.message);
    }

    if (!data) return null;

    return this.mapDivorceApplication(data);
  },

  async getDivorceApplicationById(applicationId: string): Promise<DivorceApplication | null> {
    const { data, error } = await supabase
      .from('divorce_applications')
      .select(`
        *,
        documents:divorce_documents (*)
      `)
      .eq('id', applicationId)
      .single();

    if (error) {
      if (error.code === 'PGRST116') return null;
      throw new Error(error.message);
    }

    if (!data) return null;
    return this.mapDivorceApplication(data);
  },

  async createDraft(
    userId: string,
    proxyData?: {
      adminId?: string;
      proxyEmail?: string;
      offlineContact?: any;
    }
  ): Promise<DivorceApplication> {
    // Check if an existing active draft already exists
    let { data: existingDraft, error: existingDraftError } = await supabase
      .from('divorce_applications')
      .select(`
        *,
        documents:divorce_documents (*)
      `)
      .eq('user_id', userId)
      .eq('status', 'draft')
      .is('deleted_at', null)
      .maybeSingle();

    if (existingDraftError && isDeletedAtMissingError(existingDraftError)) {
      const retry = await supabase
        .from('divorce_applications')
        .select(`
          *,
          documents:divorce_documents (*)
        `)
        .eq('user_id', userId)
        .eq('status', 'draft')
        .maybeSingle();
      existingDraft = retry.data;
    }

    if (existingDraft) {
      return this.mapDivorceApplication(existingDraft);
    }

    const { data, error } = await supabase
      .from('divorce_applications')
      .insert({
        user_id: userId,
        status: 'draft',
        progress: 0,
        is_proxy_application: Boolean(proxyData?.adminId || proxyData?.proxyEmail),
        created_by_admin_id: proxyData?.adminId || null,
        proxy_user_email: proxyData?.proxyEmail || null,
        offline_applicant_contact: proxyData?.offlineContact || null,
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

    if (error) {
      throw new Error(`Failed to create divorce draft: ${error.message}`);
    }

    return this.mapDivorceApplication(data);
  },

  calculateActualProgress(app: Partial<DivorceApplication> | null): number {
    if (!app) return 0;
    let progress = 0;

    const userDetails: any = app.userDetails || {};
    if (userDetails.firstName && userDetails.fatherName && userDetails.dateOfBirth && userDetails.aadhaarNumber) {
      progress += 20;
    }

    const partnerForm: any = app.partnerForm || {};
    if (partnerForm.firstName && partnerForm.fatherName && partnerForm.dateOfBirth && partnerForm.aadhaarNumber) {
      progress += 20;
    }

    const userAddress: any = app.userAddress || {};
    const partnerAddress: any = app.partnerAddress || {};
    if ((userAddress.villageStreet || userAddress.street) && (partnerAddress.villageStreet || partnerAddress.street)) {
      progress += 20;
    }

    const declarations: any = app.declarations || {};
    if (app.divorceDate && (declarations.accuracy === true || declarations.accuracy === 'true')) {
      progress += 20;
    }

    const documents = app.documents || [];
    if (documents.length >= 2) {
      progress += 20;
    }

    return Math.min(progress, 100);
  },

  async updateDraft(
    identifier: string,
    updates: {
      userDetails?: any;
      partnerForm?: any;
      userAddress?: any;
      userCurrentAddress?: any;
      partnerAddress?: any;
      partnerCurrentAddress?: any;
      divorceDate?: string;
      divorceReason?: string;
      divorceType?: string;
      talaqDate1?: string;
      talaqDate2?: string;
      talaqDate3?: string;
      marriageCertificateNumber?: string;
      marriageApplicationId?: string;
      declarations?: Record<string, boolean | string>;
    }
  ): Promise<DivorceApplication> {
    // Identifier can be application ID or user ID
    let currentApp = await this.getDivorceApplicationById(identifier);
    if (!currentApp) {
      currentApp = await this.getDivorceApplication(identifier);
    }
    if (!currentApp) {
      currentApp = await this.createDraft(identifier);
    }

    const extraTalaqDates: Record<string, string> = {};
    if (updates.talaqDate1 !== undefined) extraTalaqDates.talaqDate1 = updates.talaqDate1;
    if (updates.talaqDate2 !== undefined) extraTalaqDates.talaqDate2 = updates.talaqDate2;
    if (updates.talaqDate3 !== undefined) extraTalaqDates.talaqDate3 = updates.talaqDate3;

    const mergedDeclarations = {
      ...(currentApp.declarations || {}),
      ...(updates.declarations || {}),
      ...extraTalaqDates,
    };

    const effectiveDivorceDate =
      updates.divorceDate !== undefined
        ? updates.divorceDate
        : updates.talaqDate3 || updates.talaqDate1 || currentApp.divorceDate;

    const dbUpdates: any = {
      last_updated: new Date().toISOString(),
    };

    if (updates.userDetails !== undefined) dbUpdates.user_details = updates.userDetails;
    if (updates.partnerForm !== undefined) dbUpdates.partner_form = updates.partnerForm;
    if (updates.userAddress !== undefined) dbUpdates.user_address = updates.userAddress;
    if (updates.userCurrentAddress !== undefined) dbUpdates.user_current_address = updates.userCurrentAddress;
    if (updates.partnerAddress !== undefined) dbUpdates.partner_address = updates.partnerAddress;
    if (updates.partnerCurrentAddress !== undefined) dbUpdates.partner_current_address = updates.partnerCurrentAddress;
    if (effectiveDivorceDate !== undefined) dbUpdates.divorce_date = effectiveDivorceDate;
    if (updates.divorceReason !== undefined) dbUpdates.divorce_reason = updates.divorceReason;
    if (updates.divorceType !== undefined) dbUpdates.divorce_type = updates.divorceType;
    if (updates.marriageCertificateNumber !== undefined) dbUpdates.marriage_certificate_number = updates.marriageCertificateNumber;
    if (updates.marriageApplicationId !== undefined) dbUpdates.marriage_application_id = updates.marriageApplicationId;
    if (mergedDeclarations !== undefined) dbUpdates.declarations = mergedDeclarations;

    const draftPreview: Partial<DivorceApplication> = {
      ...currentApp,
      ...updates,
      divorceDate: effectiveDivorceDate,
      declarations: mergedDeclarations,
    };
    dbUpdates.progress = this.calculateActualProgress(draftPreview as DivorceApplication);

    const { data, error } = await supabase
      .from('divorce_applications')
      .update(dbUpdates)
      .eq('id', currentApp.id)
      .select(`
        *,
        documents:divorce_documents (*)
      `)
      .single();

    if (error) {
      throw new Error(`Failed to update divorce draft: ${error.message}`);
    }

    return this.mapDivorceApplication(data);
  },

  async submitApplication(identifier: string): Promise<DivorceApplication> {
    let currentApp = await this.getDivorceApplicationById(identifier);
    if (!currentApp) {
      currentApp = await this.getDivorceApplication(identifier);
    }
    if (!currentApp) {
      throw new Error('Divorce application not found');
    }

    const { data, error } = await supabase
      .from('divorce_applications')
      .update({
        status: 'submitted',
        submitted_at: new Date().toISOString(),
        progress: 100,
        last_updated: new Date().toISOString(),
      })
      .eq('id', currentApp.id)
      .select(`
        *,
        documents:divorce_documents (*)
      `)
      .single();

    if (error) {
      throw new Error(`Failed to submit divorce application: ${error.message}`);
    }

    return this.mapDivorceApplication(data);
  },

  async createDivorceApplication(payload: {
    userId: string;
    adminId: string;
    marriageApplicationId?: string;
    marriageCertificateNumber?: string;
    userDetails: any;
    partnerForm: any;
    userAddress?: any;
    userCurrentAddress?: any;
    partnerAddress?: any;
    partnerCurrentAddress?: any;
    divorceDate?: string;
    divorceReason?: string;
    divorceType?: string;
    talaqDate1?: string;
    talaqDate2?: string;
    talaqDate3?: string;
    declarations?: Record<string, boolean | string>;
    proxyUserEmail?: string;
  }): Promise<DivorceApplication> {
    const extraTalaqDates: Record<string, string> = {};
    if (payload.talaqDate1 !== undefined) extraTalaqDates.talaqDate1 = payload.talaqDate1;
    if (payload.talaqDate2 !== undefined) extraTalaqDates.talaqDate2 = payload.talaqDate2;
    if (payload.talaqDate3 !== undefined) extraTalaqDates.talaqDate3 = payload.talaqDate3;

    const mergedDeclarations = {
      ...(payload.declarations || {}),
      ...extraTalaqDates,
    };

    const effectiveDivorceDate =
      payload.divorceDate || payload.talaqDate3 || payload.talaqDate1 || null;

    const { data, error } = await supabase
      .from('divorce_applications')
      .insert({
        user_id: payload.userId,
        status: 'submitted',
        progress: 100,
        marriage_application_id: payload.marriageApplicationId || null,
        marriage_certificate_number: payload.marriageCertificateNumber || null,
        user_details: payload.userDetails,
        partner_form: payload.partnerForm,
        user_address: payload.userAddress || null,
        user_current_address: payload.userCurrentAddress || null,
        partner_address: payload.partnerAddress || null,
        partner_current_address: payload.partnerCurrentAddress || null,
        divorce_date: effectiveDivorceDate,
        divorce_reason: payload.divorceReason || null,
        divorce_type: payload.divorceType || 'TALAQ (HUSBAND: REGISTER B)',
        declarations: mergedDeclarations,
        created_by_admin_id: payload.adminId,
        is_proxy_application: true,
        proxy_user_email: payload.proxyUserEmail || null,
        submitted_at: new Date().toISOString(),
      })
      .select(`
        *,
        documents:divorce_documents (*)
      `)
      .single();

    if (error) {
      throw new Error(error.message);
    }

    return this.mapDivorceApplication(data);
  },

  async updateDivorceApplication(
    applicationId: string,
    updates: Partial<{
      userDetails: any;
      partnerForm: any;
      userAddress: any;
      userCurrentAddress: any;
      partnerAddress: any;
      partnerCurrentAddress: any;
      divorceDate: string;
      divorceReason: string;
      divorceType: string;
      talaqDate1: string;
      talaqDate2: string;
      talaqDate3: string;
      declarations: Record<string, boolean | string>;
      adminComment: string;
    }>
  ): Promise<DivorceApplication> {
    const dbUpdates: any = {
      last_updated: new Date().toISOString(),
    };

    if (updates.userDetails !== undefined) dbUpdates.user_details = updates.userDetails;
    if (updates.partnerForm !== undefined) dbUpdates.partner_form = updates.partnerForm;
    if (updates.userAddress !== undefined) dbUpdates.user_address = updates.userAddress;
    if (updates.userCurrentAddress !== undefined) dbUpdates.user_current_address = updates.userCurrentAddress;
    if (updates.partnerAddress !== undefined) dbUpdates.partner_address = updates.partnerAddress;
    if (updates.partnerCurrentAddress !== undefined) dbUpdates.partner_current_address = updates.partnerCurrentAddress;
    if (updates.divorceReason !== undefined) dbUpdates.divorce_reason = updates.divorceReason;
    if (updates.divorceType !== undefined) dbUpdates.divorce_type = updates.divorceType;
    if (updates.adminComment !== undefined) dbUpdates.admin_comment = updates.adminComment;

    const extraTalaqDates: Record<string, string> = {};
    if (updates.talaqDate1 !== undefined) extraTalaqDates.talaqDate1 = updates.talaqDate1;
    if (updates.talaqDate2 !== undefined) extraTalaqDates.talaqDate2 = updates.talaqDate2;
    if (updates.talaqDate3 !== undefined) extraTalaqDates.talaqDate3 = updates.talaqDate3;

    if (updates.declarations !== undefined || Object.keys(extraTalaqDates).length > 0) {
      const existing = await this.getDivorceApplicationById(applicationId);
      dbUpdates.declarations = {
        ...(existing?.declarations || {}),
        ...(updates.declarations || {}),
        ...extraTalaqDates,
      };
    }

    const effectiveDivorceDate =
      updates.divorceDate !== undefined
        ? updates.divorceDate
        : updates.talaqDate3 || updates.talaqDate1;
    if (effectiveDivorceDate !== undefined) dbUpdates.divorce_date = effectiveDivorceDate;

    const { data, error } = await supabase
      .from('divorce_applications')
      .update(dbUpdates)
      .eq('id', applicationId)
      .select(`
        *,
        documents:divorce_documents (*)
      `)
      .single();

    if (error) {
      throw new Error(error.message);
    }

    return this.mapDivorceApplication(data);
  },

  async deleteApplication(applicationId: string): Promise<void> {
    const { error } = await supabase
      .from('divorce_applications')
      .delete()
      .eq('id', applicationId);

    if (error) {
      throw new Error(error.message);
    }
  },

  async getAllDivorceApplications(): Promise<DivorceApplication[]> {
    let { data, error } = await supabase
      .from('divorce_applications')
      .select(`
        *,
        documents:divorce_documents (*)
      `)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (error && isDeletedAtMissingError(error)) {
      const retry = await supabase
        .from('divorce_applications')
        .select(`
          *,
          documents:divorce_documents (*)
        `)
        .order('created_at', { ascending: false });
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      throw new Error(error.message);
    }

    return (data || []).map((app) => this.mapDivorceApplication(app));
  },

  mapDivorceApplication(data: any): DivorceApplication {
    return {
      id: data.id,
      userId: data.user_id,
      status: data.status,
      progress: data.progress || 0,
      marriageApplicationId: data.marriage_application_id,
      marriageCertificateNumber: data.marriage_certificate_number,
      userDetails: data.user_details || {},
      partnerForm: data.partner_form || {},
      userAddress: data.user_address || {},
      userCurrentAddress: data.user_current_address || {},
      partnerAddress: data.partner_address || {},
      partnerCurrentAddress: data.partner_current_address || {},
      divorceDate: data.divorce_date,
      divorceReason: data.divorce_reason,
      divorceType: data.divorce_type,
      talaqDate1: data.talaq_date_1 || data.declarations?.talaqDate1 || data.divorce_date,
      talaqDate2: data.talaq_date_2 || data.declarations?.talaqDate2 || data.divorce_date,
      talaqDate3: data.talaq_date_3 || data.declarations?.talaqDate3 || data.divorce_date,
      declarations: data.declarations || {},
      documents: (data.documents || []).map((doc: any) => ({
        id: doc.id,
        applicationId: doc.divorce_application_id || doc.application_id,
        type: doc.type,
        name: doc.name,
        url: doc.url,
        status: doc.status,
        uploadedAt: doc.uploaded_at,
        size: doc.size,
        mimeType: doc.mime_type,
        belongsTo: doc.belongs_to,
        isReuploaded: doc.is_reuploaded,
      })) as Document[],
      verified: data.verified || false,
      verifiedAt: data.verified_at,
      verifiedBy: data.verified_by,
      certificateNumber: data.certificate_number,
      registrationDate: data.registration_date,
      registrarName: data.registrar_name,
      certificateDetails: data.certificate_details,
      adminComment: data.admin_comment,
      createdByAdminId: data.created_by_admin_id,
      isProxyApplication: Boolean(data.is_proxy_application || data.created_by_admin_id),
      agentId: data.agent_id,
      agentName: data.agent_name,
      isAgentApplication: Boolean(data.is_agent_application || data.agent_id),
      offlineApplicantContact: data.offline_applicant_contact,
      proxyUserEmail: data.proxy_user_email || (typeof data.offline_applicant_contact === 'object' ? data.offline_applicant_contact?.email : null),
      submittedAt: data.submitted_at,
      createdAt: data.created_at,
      lastUpdated: data.last_updated || data.updated_at || data.created_at,
      deletedAt: data.deleted_at || undefined,
      deletedBy: data.deleted_by || undefined,
      deletedByName: data.deleted_by_name || undefined,
    };
  },
};
