import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useAuth } from '../../contexts/AuthContext';
import { ApplicationProvider, useApplication } from '../../contexts/ApplicationContext';
import { DivorceApplicationProvider } from '../../contexts/DivorceApplicationContext';
import { useNotification } from '../../contexts/NotificationContext';
import { agentService } from '../../services/agent';
import { applicationService } from '../../services/application';
import { divorceApplicationService } from '../../services/divorceApplication';
import { supabase } from '../../lib/supabase';
import ApplicationFormContent from '../../components/application/ApplicationFormContent';
import DivorceFormContent from '../../components/divorce/DivorceFormContent';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { UserPlus, ArrowLeft, ArrowRight, Loader2, Heart, FileX, AlertCircle } from 'lucide-react';
import { Application } from '../../types';

// Basic info schema for account creation
const basicInfoSchema = z.object({
  method: z.enum(['email', 'aadhaar']),
  email: z.string().optional(),
  aadhaar: z.string().optional(),
  groomName: z.string().min(2, 'Groom name is required'),
  brideName: z.string().min(2, 'Bride name is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
}).superRefine((data, ctx) => {
  if (data.method === 'email') {
    if (!data.email) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Email is required',
        path: ['email'],
      });
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Invalid email address',
        path: ['email'],
      });
    }
  }
  
  if (data.method === 'aadhaar') {
    if (!data.aadhaar) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Aadhaar is required',
        path: ['aadhaar'],
      });
    } else if (!/^\d{12}$/.test(data.aadhaar)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Aadhaar must be exactly 12 digits',
        path: ['aadhaar'],
      });
    }
  }
});

type BasicInfoFormData = z.infer<typeof basicInfoSchema>;

// Component for Phase 1: Basic Info Form
const BasicInfoForm: React.FC<{
  onSubmit: (data: BasicInfoFormData) => Promise<void>;
  isLoading: boolean;
  onCancel?: () => void;
}> = ({ onSubmit, isLoading, onCancel }) => {
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<BasicInfoFormData>({
    resolver: zodResolver(basicInfoSchema),
    defaultValues: {
      method: 'email',
      email: '',
      aadhaar: '',
      groomName: '',
      brideName: '',
      password: '',
    },
  });

  const method = watch('method');

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5 sm:space-y-6">
      
      {/* Method Selection */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Account Creation Method
        </label>
        <div className="flex bg-gray-100 p-1 rounded-lg">
          <button
            type="button"
            onClick={() => setValue('method', 'email')}
            className={`flex-1 py-2 text-sm font-medium rounded-md transition-colors ${
              method === 'email' ? 'bg-white shadow text-gray-900' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            Use Email
          </button>
          <button
            type="button"
            onClick={() => setValue('method', 'aadhaar')}
            className={`flex-1 py-2 text-sm font-medium rounded-md transition-colors ${
              method === 'aadhaar' ? 'bg-white shadow text-gray-900' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            Use Aadhaar
          </button>
        </div>
      </div>

      {method === 'email' ? (
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Client's Email Address <span className="text-rose-500">*</span>
          </label>
          <Input
            type="email"
            placeholder="email@example.com"
            error={errors.email?.message}
            className="text-sm"
            {...register('email')}
          />
          <p className="mt-1.5 text-xs text-gray-500">
            This email will be used for the client's account
          </p>
        </div>
      ) : (
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Client's Aadhaar Number <span className="text-rose-500">*</span>
          </label>
          <Input
            type="text"
            placeholder="12-digit Aadhaar Number"
            maxLength={12}
            error={errors.aadhaar?.message}
            className="text-sm"
            {...register('aadhaar')}
          />
          <p className="mt-1.5 text-xs text-gray-500">
            An internal account ID will be generated using this Aadhaar number.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Groom's Full Name <span className="text-rose-500">*</span>
          </label>
          <Input
            type="text"
            placeholder="Groom's name"
            error={errors.groomName?.message}
            className="text-sm"
            {...register('groomName')}
            required
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Bride's Full Name <span className="text-rose-500">*</span>
          </label>
          <Input
            type="text"
            placeholder="Bride's name"
            error={errors.brideName?.message}
            className="text-sm"
            {...register('brideName')}
            required
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Password <span className="text-rose-500">*</span>
        </label>
        <Input
          {...register('password')}
          type="password"
          placeholder="Enter password (min 6 characters)"
          error={errors.password?.message}
          className="text-sm"
          showPasswordToggle={true}
          required
        />
        <p className="mt-1.5 text-xs text-gray-500">
          Password must be at least 6 characters long
        </p>
      </div>

      <div className="flex justify-end gap-3 pt-5 border-t border-gray-200">
        {onCancel && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onCancel}
            disabled={isLoading}
            className="text-sm"
          >
            Cancel
          </Button>
        )}
        <Button
          type="submit"
          variant="primary"
          size="sm"
          isLoading={isLoading}
          disabled={isLoading}
          className="text-sm"
        >
          {isLoading ? (
            <>
              <Loader2 size={16} className="mr-2 animate-spin" />
              Creating Account...
            </>
          ) : (
            <>
              Create Account & Continue
              <ArrowRight size={16} className="ml-2" />
            </>
          )}
        </Button>
      </div>
    </form>
  );
};

// Component for Phase 2: Application Form
const ApplicationFormPhase: React.FC<{
  userId: string;
  applicationId: string;
  onComplete: () => void;
}> = ({ userId, applicationId, onComplete }) => {
  const { application } = useApplication();

  React.useEffect(() => {
    if (application?.status === 'submitted' && application?.id === applicationId) {
      setTimeout(() => {
        onComplete();
      }, 500);
    }
  }, [application?.status, applicationId, onComplete]);

  return (
    <div>
      <div className="mb-4 px-3 sm:px-6 pt-4">
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 sm:p-4">
          <p className="text-xs sm:text-sm text-blue-800">
            <strong>Note:</strong> You are filling the application on behalf of a client.
            The account has been created. Please complete all steps below.
          </p>
        </div>
      </div>
      <ApplicationFormContent />
    </div>
  );
};

const AgentCreateApplicationPage: React.FC = () => {
  const { user: agentUser } = useAuth();
  const { showToast } = useNotification();
  const navigate = useNavigate();
  const location = useLocation();

  const [applicationType, setApplicationType] = useState<'marriage' | 'divorce'>(() => {
    return new URLSearchParams(location.search).get('type') === 'divorce' ? 'divorce' : 'marriage';
  });
  const [phase, setPhase] = useState<'basic-info' | 'application-form'>('basic-info');
  const [isCreatingAccount, setIsCreatingAccount] = useState(false);
  const [createdUserId, setCreatedUserId] = useState<string | null>(null);
  const [createdApplicationId, setCreatedApplicationId] = useState<string | null>(null);

  useEffect(() => {
    const searchParams = new URLSearchParams(location.search);
    const resumeId = searchParams.get('resume');
    const typeParam = searchParams.get('type');
    if (typeParam === 'divorce' || typeParam === 'marriage') {
      setApplicationType(typeParam);
    }

    if (resumeId && agentUser) {
      resumeApplication(resumeId, typeParam === 'divorce' ? 'divorce' : 'marriage');
    }
  }, [location, agentUser]);

  const resumeApplication = async (appId: string, type: 'marriage' | 'divorce' = 'marriage') => {
    try {
      if (type === 'divorce') {
        const app = await divorceApplicationService.getDivorceApplicationById(appId);
        if (app && app.agentId === agentUser?.id) {
          setCreatedUserId(app.userId);
          setCreatedApplicationId(app.id);
          setApplicationType('divorce');
          setPhase('application-form');
        } else {
          showToast('Divorce application not found or unauthorized', 'error');
          navigate('/agent/clients?tab=divorce');
        }
        return;
      }

      const app = await applicationService.getApplicationById(appId);
      if (app && app.agentId === agentUser?.id) {
        setCreatedUserId(app.userId);
        setCreatedApplicationId(app.id);
        setApplicationType('marriage');
        setPhase('application-form');
      } else {
        showToast('Application not found or unauthorized', 'error');
        navigate('/agent/dashboard');
      }
    } catch (error) {
      console.error('Error resuming application:', error);
      showToast('Error loading application', 'error');
    }
  };

  const handleBasicInfoSubmit = async (data: BasicInfoFormData) => {
    if (!agentUser) return;

    setIsCreatingAccount(true);
    try {
      const email = data.method === 'aadhaar'
        ? `aadhaar_${data.aadhaar}@mmrburwan.com`
        : data.email!;

      if (applicationType === 'divorce') {
        const result = await agentService.createDivorceApplicationForOfflineUser(
          { email, password: data.password },
          agentUser.id,
          agentUser.name || agentUser.email
        );

        setCreatedUserId(result.application.userId);
        setCreatedApplicationId(result.application.id);
        setPhase('application-form');
        showToast('Divorce client account created. Complete the application steps below.', 'success');
        return;
      }

      // Safely split names into first and last name (if provided)
      const groomNames = data.groomName.trim().split(' ');
      const groomFirstName = groomNames[0];
      const groomLastName = groomNames.slice(1).join(' ');

      const brideNames = data.brideName.trim().split(' ');
      const brideFirstName = brideNames[0];
      const brideLastName = brideNames.slice(1).join(' ');

      const minimalApplicationData = {
        userDetails: {
          firstName: groomFirstName,
          lastName: groomLastName,
          ...(data.method === 'aadhaar' ? { aadhaarNumber: data.aadhaar } : {})
        },
        partnerForm: {
          firstName: brideFirstName,
          lastName: brideLastName,
        },
        userAddress: {},
        userCurrentAddress: {},
        partnerAddress: {},
        partnerCurrentAddress: {},
        declarations: {},
      };

      const result = await agentService.createApplicationForOfflineUser(
        {
          email: email,
          password: data.password,
        },
        minimalApplicationData,
        agentUser.id,
        agentUser.name || agentUser.email
      );

      setCreatedUserId(result.application.userId);
      setCreatedApplicationId(result.application.id);
      setPhase('application-form');
      showToast('Client account created successfully. Please fill the application form.', 'success');
    } catch (error: any) {
      console.error('Error creating account:', error);
      showToast(error.message || 'Failed to create account. Please try again.', 'error');
    } finally {
      setIsCreatingAccount(false);
    }
  };

  const handleApplicationComplete = () => {
    showToast('Application submitted! You can now pre-fill Book/Volume/Serial/Page details for Admin verification.', 'success');
    if (createdApplicationId) {
      navigate(`/agent/applications/${createdApplicationId}?remindRegister=1`);
    } else {
      navigate('/agent/dashboard');
    }
  };

  if (phase === 'basic-info') {
    return (
      <div className="max-w-3xl mx-auto">
        <div className="mb-4 sm:mb-6">
          <Button
            variant="ghost"
            onClick={() => navigate('/agent/dashboard')}
            className="flex-shrink-0 !text-xs sm:!text-sm !px-2 sm:!px-3 mb-2 sm:mb-3"
            size="sm"
          >
            <ArrowLeft size={14} className="sm:w-4 sm:h-4 mr-1 sm:mr-2" />
            Back
          </Button>
          <h1 className="font-serif text-xl sm:text-2xl lg:text-3xl xl:text-4xl font-bold text-gray-900 mb-1 sm:mb-2">
            {applicationType === 'divorce' ? 'Apply for Divorce Certificate' : 'Create Marriage Application'}
          </h1>
          <p className="text-xs sm:text-sm text-gray-600">
            Choose application type, then enter client&apos;s email/Aadhaar and password to create their account.
          </p>
        </div>

        {/* Browser-Tab Style Marriage / Divorce Selector matching Admin Panel */}
        <div className="bg-slate-100/90 border border-slate-200/90 rounded-t-2xl px-2 sm:px-3 pt-2 pb-0 flex items-end gap-1 sm:gap-2">
          <button
            type="button"
            onClick={() => setApplicationType('marriage')}
            className={`relative flex items-center gap-2 px-4 sm:px-5 py-2.5 sm:py-3 rounded-t-xl transition-all duration-150 select-none text-xs sm:text-sm font-medium ${
              applicationType === 'marriage'
                ? 'bg-white text-gray-900 border-t-2 border-t-gold-500 border-x border-slate-200/90 shadow-[0_-2px_8px_rgba(0,0,0,0.04)] font-semibold z-10 -mb-[1px]'
                : 'bg-slate-200/50 hover:bg-slate-200/90 text-gray-600 hover:text-gray-900 border border-transparent'
            }`}
          >
            <Heart size={15} className={applicationType === 'marriage' ? 'text-gold-600' : 'text-gray-400'} />
            Marriage Application
          </button>
          <button
            type="button"
            onClick={() => setApplicationType('divorce')}
            className={`relative flex items-center gap-2 px-4 sm:px-5 py-2.5 sm:py-3 rounded-t-xl transition-all duration-150 select-none text-xs sm:text-sm font-medium ${
              applicationType === 'divorce'
                ? 'bg-white text-gray-900 border-t-2 border-t-rose-500 border-x border-slate-200/90 shadow-[0_-2px_8px_rgba(0,0,0,0.04)] font-semibold z-10 -mb-[1px]'
                : 'bg-slate-200/50 hover:bg-slate-200/90 text-gray-600 hover:text-gray-900 border border-transparent'
            }`}
          >
            <FileX size={15} className={applicationType === 'divorce' ? 'text-rose-600' : 'text-gray-400'} />
            Divorce Application
          </button>
        </div>

        <div className="bg-white border border-slate-200/90 border-t-0 rounded-b-2xl p-4 sm:p-6 shadow-xs space-y-5">
          {/* Reminder Banner */}
          <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 flex items-start gap-2 border-l-2 border-l-amber-600">
            <AlertCircle size={15} className="text-amber-600 shrink-0 mt-0.5" />
            <p>
              <strong>Reminder:</strong> Book Number, Volume, Serial &amp; Page details are optional during submission. You&apos;ll be prompted right after submission (or anytime before Admin verifies) to pre-fill them so Admin can verify directly.
            </p>
          </div>

          <BasicInfoForm
            onSubmit={handleBasicInfoSubmit}
            isLoading={isCreatingAccount}
            onCancel={() => navigate('/agent/dashboard')}
          />
        </div>
      </div>
    );
  }

  if (phase === 'application-form' && createdUserId && createdApplicationId) {
    if (applicationType === 'divorce') {
      return (
        <div className="max-w-5xl mx-auto px-3 sm:px-6 py-4">
          <div className="mb-4 bg-amber-50/80 border border-amber-200 rounded-xl p-3 text-xs sm:text-sm text-amber-900 flex items-start gap-2">
            <AlertCircle size={16} className="text-amber-600 shrink-0 mt-0.5" />
            <p>
              <strong>Reminder:</strong> After submitting this divorce application, you can optionally pre-fill the Book, Volume, Serial &amp; Page register details for Admin verification.
            </p>
          </div>
          <DivorceApplicationProvider userId={createdUserId} applicationId={createdApplicationId}>
            <DivorceFormContent
              isAdminContext={true}
              onComplete={(appId) => {
                showToast('Divorce application submitted! You can now pre-fill register details for Admin.', 'success');
                navigate(`/agent/divorce/applications/${appId}?remindRegister=1`);
              }}
            />
          </DivorceApplicationProvider>
        </div>
      );
    }

    return (
      <ApplicationProvider userId={createdUserId}>
        <ApplicationFormPhase
          userId={createdUserId}
          applicationId={createdApplicationId}
          onComplete={handleApplicationComplete}
        />
      </ApplicationProvider>
    );
  }

  return null;
};

export default AgentCreateApplicationPage;
