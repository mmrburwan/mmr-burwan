import React, { useState, useEffect, useCallback } from 'react';
import { adminService } from '../../services/admin';
import { agentService } from '../../services/agent';
import { Application, DivorceApplication } from '../../types';
import { formatDivorceTypeDisplay } from '../../utils/divorceUtils';
import Modal from '../ui/Modal';
import Input from '../ui/Input';
import Button from '../ui/Button';
import {
  Search,
  Heart,
  FileX,
  CheckCircle,
  Clock,
  Users,
  ArrowRight,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import { useDebounce } from '../../hooks/useDebounce';
import { safeFormatDateObject } from '../../utils/dateUtils';

interface MentionApplicationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (application: Application | DivorceApplication, applicationType: 'marriage' | 'divorce') => void;
  agentId?: string;
  userId?: string;
  role?: 'admin' | 'agent' | 'client';
}

export const MentionApplicationModal: React.FC<MentionApplicationModalProps> = ({
  isOpen,
  onClose,
  onSelect,
  agentId,
  userId,
  role = 'agent',
}) => {
  const [appType, setAppType] = useState<'marriage' | 'divorce'>('marriage');
  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearch = useDebounce(searchTerm, 350);
  const [applications, setApplications] = useState<(Application | DivorceApplication)[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [scopeFilter, setScopeFilter] = useState<'scoped' | 'all'>(
    agentId || userId ? 'scoped' : 'all'
  );

  const fetchApplications = useCallback(async () => {
    if (!isOpen) return;
    setIsLoading(true);
    setSchemaMissing(false);
    try {
      const search = debouncedSearch.trim() || undefined;

      if (appType === 'divorce') {
        if (role === 'agent' && agentId) {
          const res = await agentService.getDivorceApplications(agentId, 1, 20, { search });
          setSchemaMissing(Boolean(res.schemaMissing));
          setApplications(res.data || []);
        } else {
          const filters: { search?: string; agentId?: string } = { search };
          if (scopeFilter === 'scoped' && agentId) {
            filters.agentId = agentId;
          }
          const { data } = await adminService.getDivorceApplications(1, 20, filters);
          setApplications(data || []);
        }
        return;
      }

      if (role === 'agent' && agentId) {
        const { data } = await agentService.getApplications(agentId, 1, 20, { search });
        setApplications(data || []);
      } else {
        const filters: any = { search };
        if (scopeFilter === 'scoped' && agentId) {
          filters.agentId = agentId;
        }
        const { data } = await adminService.getApplications(1, 20, filters);
        setApplications(data || []);
      }
    } catch (err: any) {
      console.error('Failed to load applications for mention:', err);
      const msg = String(err?.message || '').toLowerCase();
      if (appType === 'divorce' && msg.includes('agent_id')) {
        setSchemaMissing(true);
      }
      setApplications([]);
    } finally {
      setIsLoading(false);
    }
  }, [isOpen, appType, debouncedSearch, scopeFilter, agentId, role]);

  useEffect(() => {
    if (isOpen) {
      fetchApplications();
    }
  }, [isOpen, fetchApplications]);

  const handleSelect = (app: Application | DivorceApplication) => {
    onSelect(app, appType);
    onClose();
  };

  const getStatusBadge = (app: Application | DivorceApplication) => {
    if (app.verified) {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
          <CheckCircle size={10} />
          Verified
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-medium bg-gray-100 text-gray-700 px-2 py-0.5 rounded-full capitalize">
        <Clock size={10} />
        {app.status}
      </span>
    );
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Mention an Application"
      size="lg"
    >
      <div className="space-y-4">
        <p className="text-xs text-gray-500">
          Select a marriage or divorce application to attach as an interactive reference in your message. Both you and the other party can click it to view details directly.
        </p>

        {/* Marriage / Divorce Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-medium">
            <button
              type="button"
              onClick={() => setAppType('marriage')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all ${
                appType === 'marriage'
                  ? 'bg-white text-gold-800 shadow-2xs font-semibold border border-gold-200'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <Heart size={13} className={appType === 'marriage' ? 'text-gold-600' : 'text-gray-400'} />
              Marriage
            </button>
            <button
              type="button"
              onClick={() => setAppType('divorce')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all ${
                appType === 'divorce'
                  ? 'bg-white text-rose-800 shadow-2xs font-semibold border border-rose-200'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <FileX size={13} className={appType === 'divorce' ? 'text-rose-600' : 'text-gray-400'} />
              Divorce
            </button>
          </div>

          {/* Scope toggle if agentId is provided (e.g. for admin) */}
          {role === 'admin' && agentId && (
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl w-fit text-xs font-medium">
              <button
                type="button"
                onClick={() => setScopeFilter('scoped')}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  scopeFilter === 'scoped'
                    ? 'bg-white text-gray-900 shadow-2xs font-semibold'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                This Agent&apos;s
              </button>
              <button
                type="button"
                onClick={() => setScopeFilter('all')}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  scopeFilter === 'all'
                    ? 'bg-white text-gray-900 shadow-2xs font-semibold'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                All Applications
              </button>
            </div>
          )}
        </div>

        {/* Search Input */}
        <div className="relative">
          <Input
            placeholder={
              appType === 'divorce'
                ? 'Search by husband or wife name, phone, certificate #, or ID...'
                : 'Search by groom or bride name, phone, certificate #, or ID...'
            }
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            leftIcon={<Search size={16} className="text-gray-400" />}
            autoFocus
          />
        </div>

        {appType === 'divorce' && schemaMissing && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2">
            <AlertTriangle size={15} className="text-amber-600 shrink-0 mt-0.5" />
            <p>
              Database setup required for agent divorce applications. Ask admin to run{' '}
              <code className="px-1 py-0.5 bg-amber-100 rounded font-mono">
                supabase/agent_divorce_support.sql
              </code>{' '}
              in Supabase SQL Editor.
            </p>
          </div>
        )}

        {/* Applications List */}
        <div className="max-h-72 overflow-y-auto divide-y divide-gray-100 border border-gray-200 rounded-xl">
          {isLoading ? (
            <div className="flex items-center justify-center py-10 text-xs text-gray-500 gap-2">
              <Loader2 size={16} className="animate-spin text-gold-500" />
              Loading {appType} applications...
            </div>
          ) : applications.length === 0 ? (
            <div className="text-center py-10 px-4">
              {appType === 'divorce' ? (
                <FileX size={32} className="text-gray-300 mx-auto mb-2" />
              ) : (
                <Users size={32} className="text-gray-300 mx-auto mb-2" />
              )}
              <p className="text-xs font-semibold text-gray-700">
                No {appType} applications found
              </p>
              <p className="text-[11px] text-gray-400 mt-0.5">
                Try searching with different keywords or ID numbers
              </p>
            </div>
          ) : (
            applications.map((app) => {
              const firstParty = app.userDetails?.firstName
                ? `${app.userDetails.firstName} ${app.userDetails.lastName || ''}`.trim()
                : 'Not specified';
              const secondParty = app.partnerForm?.firstName
                ? `${app.partnerForm.firstName} ${app.partnerForm.lastName || ''}`.trim()
                : 'Not specified';
              const isDivorce = appType === 'divorce';

              return (
                <div
                  key={app.id}
                  onClick={() => handleSelect(app)}
                  className={`p-3 transition-colors cursor-pointer flex items-center justify-between gap-3 group ${
                    isDivorce ? 'hover:bg-rose-50/50' : 'hover:bg-gold-50/50'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <span
                        className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wide border ${
                          isDivorce
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-gold-50 text-gold-700 border-gold-200'
                        }`}
                      >
                        {isDivorce ? 'Divorce' : 'Marriage'}
                      </span>
                      <p className="text-xs sm:text-sm font-semibold text-gray-900 truncate">
                        {isDivorce
                          ? `${firstParty} & ${secondParty}`
                          : `🤵 ${firstParty} & 👰 ${secondParty}`}
                      </p>
                      {getStatusBadge(app)}
                    </div>

                    <div className="flex items-center gap-3 text-[11px] text-gray-500 flex-wrap">
                      <span className="font-mono text-gray-400 truncate">
                        ID: #{app.id.slice(0, 8)}
                      </span>
                      {isDivorce && (app as DivorceApplication).divorceType && (
                        <span className="text-rose-700 font-medium uppercase text-[10px]">
                          {formatDivorceTypeDisplay((app as DivorceApplication).divorceType)}
                        </span>
                      )}
                      {app.certificateNumber && (
                        <span className="text-gold-700 font-medium">
                          Cert: {app.certificateNumber}
                        </span>
                      )}
                      {app.lastUpdated && (
                        <span>
                          {safeFormatDateObject(new Date(app.lastUpdated), 'dd MMM yyyy')}
                        </span>
                      )}
                    </div>
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    className={`!text-xs !py-1 !px-2.5 flex-shrink-0 transition-colors ${
                      isDivorce
                        ? 'group-hover:bg-rose-600 group-hover:text-white group-hover:border-rose-600'
                        : 'group-hover:bg-gold-500 group-hover:text-white group-hover:border-gold-500'
                    }`}
                  >
                    Select
                    <ArrowRight size={12} className="ml-1" />
                  </Button>
                </div>
              );
            })
          )}
        </div>

        <div className="flex justify-end pt-1">
          <Button variant="outline" size="sm" onClick={onClose} className="!text-xs">
            Cancel
          </Button>
        </div>
      </div>
    </Modal>
  );
};
