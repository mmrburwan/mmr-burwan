import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useNotification } from '../../contexts/NotificationContext';
import { agentService } from '../../services/agent';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import LoadingSpinner from '../../components/ui/LoadingSpinner';
import {
  Users,
  FileText,
  CheckCircle,
  XCircle,
  UserPlus,
  MessageSquare,
  FileX,
  FileEdit,
} from 'lucide-react';

const AgentDashboardPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useNotification();
  const navigate = useNavigate();

  const [stats, setStats] = useState({ total: 0, approved: 0, pending: 0, draft: 0 });
  const [divorceTotal, setDivorceTotal] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (user?.id) {
      loadStats();
    }
  }, [user?.id]);

  const loadStats = async () => {
    if (!user?.id) return;
    setIsLoading(true);
    try {
      const [statsData, divorceRes] = await Promise.all([
        agentService.getApplicationStats(user.id),
        agentService.getDivorceApplications(user.id, 1, 1).catch(() => ({ count: 0 })),
      ]);
      setStats(statsData);
      setDivorceTotal(divorceRes.count || 0);
    } catch (error) {
      console.error('Failed to load stats:', error);
      showToast('Failed to load dashboard statistics', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <div>
      {/* Header matching AdminDashboardPage */}
      <div className="mb-4 sm:mb-6 lg:mb-8">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-4">
          <div>
            <h1 className="font-serif text-xl sm:text-2xl lg:text-3xl xl:text-4xl font-bold text-gray-900 mb-1 sm:mb-2">
              Agent Dashboard
            </h1>
            <p className="text-xs sm:text-sm text-gray-600">
              Manage your clients&apos; marriage and divorce registration applications
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <Button
              variant="secondary"
              onClick={() => navigate('/agent/create-application?type=divorce')}
              className="w-full sm:w-auto"
            >
              <FileX size={16} className="mr-2" />
              Apply For Divorce
            </Button>
            <Button
              onClick={() => navigate('/agent/create-application')}
              className="w-full sm:w-auto"
            >
              <UserPlus size={16} className="mr-2" />
              Create Marriage Application
            </Button>
          </div>
        </div>
      </div>

      {/* Stat Cards matching AdminDashboardPage (border-l-2 border-l-gray-900) */}
      <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3 lg:gap-6 mb-4 sm:mb-6 lg:mb-8">
        <Card
          className="p-3 sm:p-4 lg:p-6 cursor-pointer hover:shadow-md transition-all duration-200 hover:scale-[1.02] border-l-2 border-l-gray-900"
          onClick={() => navigate('/agent/clients')}
        >
          <div className="flex items-center justify-between">
            <div className="min-w-0 flex-1">
              <p className="text-[10px] sm:text-xs text-gray-500 mb-0.5 sm:mb-1">Total Applications</p>
              <p className="text-lg sm:text-xl lg:text-2xl font-bold text-gray-900 truncate">{stats.total}</p>
            </div>
            <FileText size={20} className="sm:w-7 sm:h-7 lg:w-8 lg:h-8 text-gold-600 flex-shrink-0" />
          </div>
        </Card>

        <Card
          className="p-3 sm:p-4 lg:p-6 cursor-pointer hover:shadow-md transition-all duration-200 hover:scale-[1.02] border-l-2 border-l-gray-900"
          onClick={() => navigate('/agent/clients?filter=draft')}
        >
          <div className="flex items-center justify-between">
            <div className="min-w-0 flex-1">
              <p className="text-[10px] sm:text-xs text-gray-500 mb-0.5 sm:mb-1">Draft</p>
              <p className="text-lg sm:text-xl lg:text-2xl font-bold text-gray-900 truncate">{stats.draft}</p>
            </div>
            <FileEdit size={20} className="sm:w-7 sm:h-7 lg:w-8 lg:h-8 text-blue-600 flex-shrink-0" />
          </div>
        </Card>

        <Card
          className="p-3 sm:p-4 lg:p-6 cursor-pointer hover:shadow-md transition-all duration-200 hover:scale-[1.02] border-l-2 border-l-gray-900"
          onClick={() => navigate('/agent/clients?filter=verified')}
        >
          <div className="flex items-center justify-between">
            <div className="min-w-0 flex-1">
              <p className="text-[10px] sm:text-xs text-gray-500 mb-0.5 sm:mb-1">Verified</p>
              <p className="text-lg sm:text-xl lg:text-2xl font-bold text-gray-900 truncate">{stats.approved}</p>
            </div>
            <CheckCircle size={20} className="sm:w-7 sm:h-7 lg:w-8 lg:h-8 text-green-600 flex-shrink-0" />
          </div>
        </Card>

        <Card
          className="p-3 sm:p-4 lg:p-6 cursor-pointer hover:shadow-md transition-all duration-200 hover:scale-[1.02] border-l-2 border-l-gray-900"
          onClick={() => navigate('/agent/clients?filter=unverified')}
        >
          <div className="flex items-center justify-between">
            <div className="min-w-0 flex-1">
              <p className="text-[10px] sm:text-xs text-gray-500 mb-0.5 sm:mb-1">Unverified</p>
              <p className="text-lg sm:text-xl lg:text-2xl font-bold text-gray-900 truncate">{stats.pending}</p>
            </div>
            <XCircle size={20} className="sm:w-7 sm:h-7 lg:w-8 lg:h-8 text-rose-600 flex-shrink-0" />
          </div>
        </Card>
      </div>

      {/* Quick Action Bar matching AdminDashboardPage */}
      <div className="mb-4 sm:mb-6 lg:mb-8">
        <h2 className="font-serif text-lg sm:text-xl lg:text-2xl font-bold text-gray-900 mb-3 sm:mb-4">
          Quick Actions
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
          {/* Create Marriage Application */}
          <button
            onClick={() => navigate('/agent/create-application')}
            className="group p-4 sm:p-5 lg:p-6 bg-white rounded-xl sm:rounded-2xl border border-gray-200 border-l-2 border-l-gray-900 hover:shadow-md transition-all duration-200 hover:scale-[1.02] focus:outline-none focus:ring-2 focus:ring-rose-500 focus:ring-offset-2"
          >
            <div className="flex flex-col items-center text-center gap-2 sm:gap-3">
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-rose-50 flex items-center justify-center">
                <UserPlus size={24} className="sm:w-7 sm:h-7 text-rose-600" />
              </div>
              <span className="text-xs sm:text-sm font-medium text-gray-900 leading-tight">
                Create New Application
              </span>
            </div>
          </button>

          {/* Apply For Divorce */}
          <button
            onClick={() => navigate('/agent/create-application?type=divorce')}
            className="group p-4 sm:p-5 lg:p-6 bg-white rounded-xl sm:rounded-2xl border border-gray-200 border-l-2 border-l-gray-900 hover:shadow-md transition-all duration-200 hover:scale-[1.02] focus:outline-none focus:ring-2 focus:ring-rose-500 focus:ring-offset-2"
          >
            <div className="flex flex-col items-center text-center gap-2 sm:gap-3">
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-rose-50 flex items-center justify-center">
                <FileX size={24} className="sm:w-7 sm:h-7 text-rose-600" />
              </div>
              <span className="text-xs sm:text-sm font-medium text-gray-900 leading-tight">
                Apply For Divorce
              </span>
            </div>
          </button>

          {/* View Marriage Applications */}
          <button
            onClick={() => navigate('/agent/clients')}
            className="group p-4 sm:p-5 lg:p-6 bg-white rounded-xl sm:rounded-2xl border border-gray-200 border-l-2 border-l-gray-900 hover:shadow-md transition-all duration-200 hover:scale-[1.02] focus:outline-none focus:ring-2 focus:ring-gold-500 focus:ring-offset-2"
          >
            <div className="flex flex-col items-center text-center gap-2 sm:gap-3">
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-gold-50 flex items-center justify-center">
                <FileText size={24} className="sm:w-7 sm:h-7 text-gold-600" />
              </div>
              <span className="text-xs sm:text-sm font-medium text-gray-900 leading-tight">
                View Applications
              </span>
            </div>
          </button>

          {/* Divorce Applications */}
          <button
            onClick={() => navigate('/agent/clients?tab=divorce')}
            className="group p-4 sm:p-5 lg:p-6 bg-white rounded-xl sm:rounded-2xl border border-gray-200 border-l-2 border-l-gray-900 hover:shadow-md transition-all duration-200 hover:scale-[1.02] focus:outline-none focus:ring-2 focus:ring-gold-500 focus:ring-offset-2"
          >
            <div className="flex flex-col items-center text-center gap-2 sm:gap-3">
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-amber-50 flex items-center justify-center">
                <Users size={24} className="sm:w-7 sm:h-7 text-amber-600" />
              </div>
              <span className="text-xs sm:text-sm font-medium text-gray-900 leading-tight">
                Divorce Apps ({divorceTotal})
              </span>
            </div>
          </button>

          {/* Message Admin Desk */}
          <button
            onClick={() => navigate('/agent/messages')}
            className="group p-4 sm:p-5 lg:p-6 bg-white rounded-xl sm:rounded-2xl border border-gray-200 border-l-2 border-l-gray-900 hover:shadow-md transition-all duration-200 hover:scale-[1.02] focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2"
          >
            <div className="flex flex-col items-center text-center gap-2 sm:gap-3">
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-green-50 flex items-center justify-center">
                <MessageSquare size={24} className="sm:w-7 sm:h-7 text-green-600" />
              </div>
              <span className="text-xs sm:text-sm font-medium text-gray-900 leading-tight">
                Message Admin
              </span>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};

export default AgentDashboardPage;
