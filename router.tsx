import React, { lazy, Suspense } from 'react';
import { createBrowserRouter, RouterProvider, Navigate } from 'react-router-dom';
import AppLayout from './components/layout/AppLayout';
import AuthLayout from './components/layout/AuthLayout';
import AdminLayout from './components/layout/AdminLayout';
import AgentLayout from './components/layout/AgentLayout';
import ProtectedAdminRoute from './components/ProtectedAdminRoute';
import ProtectedAgentRoute from './components/ProtectedAgentRoute';
import LandingPage from './pages/LandingPage';
import LoadingSpinner from './components/ui/LoadingSpinner';
import RouteErrorBoundary from './components/RouteErrorBoundary';

// Lazy load pages for code splitting
const LoginPage = lazy(() => import('./pages/auth/LoginPage'));
const RegisterPage = lazy(() => import('./pages/auth/RegisterPage'));
const ForgotPasswordPage = lazy(() => import('./pages/auth/ForgotPasswordPage'));
const MagicLinkPage = lazy(() => import('./pages/auth/MagicLinkPage'));
const ResetPasswordPage = lazy(() => import('./pages/auth/ResetPasswordPage'));
const OnboardingPage = lazy(() => import('./pages/onboarding/OnboardingPage'));
const DashboardPage = lazy(() => import('./pages/dashboard/DashboardPage'));
const ApplicationPage = lazy(() => import('./pages/application/ApplicationPage'));
const ViewApplicationPage = lazy(() => import('./pages/application/ViewApplicationPage'));
const AcknowledgementSlipPage = lazy(() => import('./pages/application/AcknowledgementSlipPage'));
const PrintAcknowledgementSlipPage = lazy(() => import('./pages/application/PrintAcknowledgementSlipPage'));
const DocumentsPage = lazy(() => import('./pages/documents/DocumentsPage'));
const ChatPage = lazy(() => import('./pages/chat/ChatPage'));
const AdminChatPage = lazy(() => import('./pages/admin/AdminChatPage'));
const AppointmentsPage = lazy(() => import('./pages/appointments/AppointmentsPage'));
const BookAppointmentPage = lazy(() => import('./pages/appointments/BookAppointmentPage'));
const PassPage = lazy(() => import('./pages/pass/PassPage'));
const AdminDashboardPage = lazy(() => import('./pages/admin/AdminDashboardPage'));
const ClientsPage = lazy(() => import('./pages/admin/ClientsPage'));
const AgentsPage = lazy(() => import('./pages/admin/AgentsPage'));
const AgentDashboardViewPage = lazy(() => import('./pages/admin/AgentDashboardViewPage'));
const ApplicationDetailsPage = lazy(() => import('./pages/admin/ApplicationDetailsPage'));
const CreateApplicationPage = lazy(() => import('./pages/admin/CreateApplicationPage'));
const AppointmentsAdminPage = lazy(() => import('./pages/admin/AppointmentsAdminPage'));
const ScannerPage = lazy(() => import('./pages/admin/ScannerPage'));
const AuditPage = lazy(() => import('./pages/admin/AuditPage'));
const CertificatesPage = lazy(() => import('./pages/admin/CertificatesPage'));
const CreateDivorceApplicationPage = lazy(() => import('./pages/admin/CreateDivorceApplicationPage'));
const DivorceApplicationPage = lazy(() => import('./pages/divorce/DivorceApplicationPage'));
const ViewDivorceApplicationPage = lazy(() => import('./pages/divorce/ViewDivorceApplicationPage'));
const DivorceApplicationsPage = lazy(() => import('./pages/admin/DivorceApplicationsPage'));
const DivorceApplicationDetailsPage = lazy(() => import('./pages/admin/DivorceApplicationDetailsPage'));
const DivorceCertificatesPage = lazy(() => import('./pages/admin/DivorceCertificatesPage'));
const AgentDashboardPage = lazy(() => import('./pages/agent/AgentDashboardPage'));
const AgentClientsPage = lazy(() => import('./pages/agent/AgentClientsPage'));
const AgentCreateApplicationPage = lazy(() => import('./pages/agent/AgentCreateApplicationPage'));
const AgentApplicationViewPage = lazy(() => import('./pages/agent/AgentApplicationViewPage'));
const AgentDivorceApplicationViewPage = lazy(() => import('./pages/agent/AgentDivorceApplicationViewPage'));
const AgentMessagesPage = lazy(() => import('./pages/agent/AgentMessagesPage'));
const VerifyPage = lazy(() => import('./pages/verify/VerifyPage'));
const SettingsPage = lazy(() => import('./pages/settings/SettingsPage'));
const HelpPage = lazy(() => import('./pages/help/HelpPage'));
const HelpCenterPage = lazy(() => import('./pages/help/HelpCenterPage'));
const PrivacyPage = lazy(() => import('./pages/privacy/PrivacyPage'));
const ContactPage = lazy(() => import('./pages/ContactPage'));

const router = createBrowserRouter(
  [
    {
      path: '/',
      element: <AppLayout />,
      errorElement: <RouteErrorBoundary />,
      children: [
        {
          index: true,
          element: <LandingPage />,
        },
        {
          path: 'verify',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <VerifyPage />
            </Suspense>
          ),
        },
        {
          path: 'verify/:id',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <VerifyPage />
            </Suspense>
          ),
        },
        {
          path: 'help',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <HelpPage />
            </Suspense>
          ),
        },
        {
          path: 'privacy',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <PrivacyPage />
            </Suspense>
          ),
        },
        {
          path: 'contact',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <ContactPage />
            </Suspense>
          ),
        },
        {
          path: 'epplicon',
          loader: () => {
            window.location.href = 'https://www.epplicon.net';
            return null;
          },
          element: null,
        },
      ],
    },
    {
      path: '/print/application/:id/acknowledgement',
      element: (
        <Suspense fallback={<LoadingSpinner />}>
          <PrintAcknowledgementSlipPage />
        </Suspense>
      )
    },
    {
      path: '/auth',
      element: <AuthLayout />,
      errorElement: <RouteErrorBoundary />,
      children: [
        {
          path: 'login',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <LoginPage />
            </Suspense>
          ),
        },
        {
          path: 'register',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <RegisterPage />
            </Suspense>
          ),
        },
        {
          path: 'forgot-password',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <ForgotPasswordPage />
            </Suspense>
          ),
        },
        {
          path: 'magic-link',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <MagicLinkPage />
            </Suspense>
          ),
        },
        {
          path: 'reset-password',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <ResetPasswordPage />
            </Suspense>
          ),
        },
      ],
    },
    {
      path: '/onboarding',
      element: (
        <Suspense fallback={<LoadingSpinner />}>
          <OnboardingPage />
        </Suspense>
      ),
    },
    {
      path: '/dashboard',
      element: (
        <Suspense fallback={<LoadingSpinner />}>
          <DashboardPage />
        </Suspense>
      ),
    },
    {
      path: '/help-center',
      element: (
        <Suspense fallback={<LoadingSpinner />}>
          <HelpCenterPage />
        </Suspense>
      ),
    },
    {
      path: '/application',
      element: (
        <Suspense fallback={<LoadingSpinner />}>
          <ApplicationPage />
        </Suspense>
      ),
    },
    {
      path: '/divorce-application',
      element: (
        <Suspense fallback={<LoadingSpinner />}>
          <DivorceApplicationPage />
        </Suspense>
      ),
    },
    {
      path: '/divorce-application/view',
      element: (
        <Suspense fallback={<LoadingSpinner />}>
          <ViewDivorceApplicationPage />
        </Suspense>
      ),
    },
    {
      path: '/application/:id/acknowledgement',
      element: (
        <Suspense fallback={<LoadingSpinner />}>
          <AcknowledgementSlipPage />
        </Suspense>
      ),
    },
    {
      path: '/application/view',
      element: (
        <Suspense fallback={<LoadingSpinner />}>
          <ViewApplicationPage />
        </Suspense>
      ),
    },
    {
      path: '/documents',
      element: (
        <Suspense fallback={<LoadingSpinner />}>
          <DocumentsPage />
        </Suspense>
      ),
    },
    {
      path: '/chat',
      element: (
        <Suspense fallback={<LoadingSpinner />}>
          <ChatPage />
        </Suspense>
      ),
    },
    {
      path: '/appointments',
      element: (
        <Suspense fallback={<LoadingSpinner />}>
          <AppointmentsPage />
        </Suspense>
      ),
    },
    {
      path: '/appointments/book',
      element: (
        <Suspense fallback={<LoadingSpinner />}>
          <BookAppointmentPage />
        </Suspense>
      ),
    },
    {
      path: '/pass',
      element: (
        <Suspense fallback={<LoadingSpinner />}>
          <PassPage />
        </Suspense>
      ),
    },
    {
      path: '/settings',
      element: (
        <Suspense fallback={<LoadingSpinner />}>
          <SettingsPage />
        </Suspense>
      ),
    },
    {
      path: '/agent',
      element: (
        <ProtectedAgentRoute>
          <AgentLayout />
        </ProtectedAgentRoute>
      ),
      errorElement: <RouteErrorBoundary />,
      children: [
        {
          path: 'dashboard',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <AgentDashboardPage />
            </Suspense>
          ),
        },
        {
          path: 'clients',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <AgentClientsPage />
            </Suspense>
          ),
        },
        {
          path: 'create-application',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <AgentCreateApplicationPage />
            </Suspense>
          ),
        },
        {
          path: 'applications/:id',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <AgentApplicationViewPage />
            </Suspense>
          ),
        },
        {
          path: 'divorce/applications/:id',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <AgentDivorceApplicationViewPage />
            </Suspense>
          ),
        },
        {
          path: 'messages',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <AgentMessagesPage />
            </Suspense>
          ),
        },
        {
          path: 'chat',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <AgentMessagesPage />
            </Suspense>
          ),
        },
      ],
    },
    {
      path: '/admin',
      element: (
        <ProtectedAdminRoute>
          <AdminLayout />
        </ProtectedAdminRoute>
      ),
      errorElement: <RouteErrorBoundary />,
      children: [
        {
          index: true,
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <AdminDashboardPage />
            </Suspense>
          ),
        },
        {
          path: 'create-application',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <CreateApplicationPage />
            </Suspense>
          ),
        },
        {
          path: 'clients',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <ClientsPage />
            </Suspense>
          ),
        },
        {
          path: 'agents',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <AgentsPage />
            </Suspense>
          ),
        },
        {
          path: 'agents/:id',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <AgentDashboardViewPage />
            </Suspense>
          ),
        },
        {
          path: 'applications/:applicationId',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <ApplicationDetailsPage />
            </Suspense>
          ),
        },
        {
          path: 'appointments',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <AppointmentsAdminPage />
            </Suspense>
          ),
        },
        {
          path: 'chat',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <AdminChatPage />
            </Suspense>
          ),
        },
        {
          path: 'settings',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <SettingsPage />
            </Suspense>
          ),
        },
        {
          path: 'scanner',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <ScannerPage />
            </Suspense>
          ),
        },
        {
          path: 'audit',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <AuditPage />
            </Suspense>
          ),
        },
        {
          path: 'certificates',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <CertificatesPage />
            </Suspense>
          ),
        },
        {
          path: 'divorce/create',
          element: <Navigate to="/admin/create-application?type=divorce" replace />,
        },
        {
          path: 'divorce/applications',
          element: <Navigate to="/admin/clients?tab=divorce" replace />,
        },
        {
          path: 'divorce/applications/:applicationId',
          element: (
            <Suspense fallback={<LoadingSpinner />}>
              <DivorceApplicationDetailsPage />
            </Suspense>
          ),
        },
        {
          path: 'divorce/certificates',
          element: <Navigate to="/admin/certificates?tab=divorce" replace />,
        },
      ],
    },
  ],
  {
    future: {
      v7_startTransition: true,
    },
  }
);

const AppRouter: React.FC = () => {
  return <RouterProvider router={router} />;
};

export default AppRouter;

