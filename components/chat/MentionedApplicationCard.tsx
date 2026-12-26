import React from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, FileX, ExternalLink, X, CheckCircle, Clock } from 'lucide-react';

export interface ApplicationMentionData {
  type?: string;
  applicationType?: 'marriage' | 'divorce';
  id: string;
  name?: string;
  groomName?: string;
  brideName?: string;
  status?: string;
  verified?: boolean;
  certificateNumber?: string;
}

interface MentionedApplicationCardProps {
  application: ApplicationMentionData;
  mode?: 'bubble' | 'draft';
  isOwn?: boolean;
  onRemove?: () => void;
  userRole?: 'admin' | 'agent' | 'client';
}

export const MentionedApplicationCard: React.FC<MentionedApplicationCardProps> = ({
  application,
  mode = 'bubble',
  isOwn = false,
  onRemove,
  userRole,
}) => {
  const navigate = useNavigate();

  const isDivorce = application.applicationType === 'divorce';
  const party1 =
    application.groomName ||
    application.name?.split('&')?.[0]?.trim() ||
    (isDivorce ? 'Husband' : 'Groom');
  const party2 =
    application.brideName ||
    application.name?.split('&')?.[1]?.trim() ||
    (isDivorce ? 'Wife' : 'Bride');
  const status = application.status || 'submitted';

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (mode === 'draft') return;

    const isAdmin =
      userRole === 'admin' ||
      (!userRole && !window.location.pathname.startsWith('/agent'));

    if (isDivorce) {
      navigate(
        isAdmin
          ? `/admin/divorce/applications/${application.id}`
          : `/agent/divorce/applications/${application.id}`
      );
    } else {
      navigate(
        isAdmin
          ? `/admin/applications/${application.id}`
          : `/agent/applications/${application.id}`
      );
    }
  };

  // Draft mode preview bar above textarea
  if (mode === 'draft') {
    return (
      <div
        className={`flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl text-xs border animate-fadeIn ${
          isDivorce
            ? 'bg-rose-50/90 border-rose-200 text-rose-900'
            : 'bg-gold-50/90 border-gold-200 text-gray-900'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`w-6 h-6 rounded-lg text-white flex items-center justify-center flex-shrink-0 ${
              isDivorce ? 'bg-rose-600' : 'bg-gold-600'
            }`}
          >
            {isDivorce ? <FileX size={13} /> : <FileText size={13} />}
          </div>
          <div className="flex items-center gap-1.5 truncate">
            <span
              className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border flex-shrink-0 ${
                isDivorce
                  ? 'bg-white text-rose-700 border-rose-200'
                  : 'bg-white text-gold-800 border-gold-200'
              }`}
            >
              {isDivorce ? 'Divorce' : 'Marriage'}
            </span>
            <span className="font-semibold truncate">
              {party1} &amp; {party2}
            </span>
            <span className="text-[10px] opacity-70 font-mono hidden sm:inline">
              (#{application.id.slice(0, 8)})
            </span>
            {application.verified ? (
              <span className="text-[9px] bg-emerald-100 text-emerald-800 font-semibold px-1.5 py-0.5 rounded-full">
                Verified
              </span>
            ) : (
              <span className="text-[9px] bg-white/80 text-gray-700 border border-gray-200 font-medium px-1.5 py-0.5 rounded-full capitalize">
                {status}
              </span>
            )}
          </div>
        </div>

        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            className={`p-1 rounded-lg transition-colors flex-shrink-0 ${
              isDivorce
                ? 'text-rose-600 hover:text-rose-900 hover:bg-rose-100'
                : 'text-gold-700 hover:text-gray-900 hover:bg-gold-100'
            }`}
            title="Remove mentioned application"
          >
            <X size={14} />
          </button>
        )}
      </div>
    );
  }

  // Bubble mode (inside message)
  return (
    <div
      onClick={handleClick}
      className={`
        mt-1.5 mb-1 p-2.5 sm:p-3 rounded-xl border transition-all cursor-pointer select-none group
        ${
          isOwn
            ? 'bg-white/10 hover:bg-white/15 border-white/25 text-white'
            : isDivorce
            ? 'bg-rose-50/70 hover:bg-rose-50 border-rose-200 text-gray-900'
            : 'bg-gradient-to-r from-amber-50/60 to-orange-50/40 hover:bg-amber-100/50 border-amber-200/80 text-gray-900'
        }
      `}
      title={`Click to view ${isDivorce ? 'divorce ' : ''}application details`}
    >
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-1.5">
          {isDivorce ? (
            <FileX size={13} className={isOwn ? 'text-rose-200' : 'text-rose-700'} />
          ) : (
            <FileText size={13} className={isOwn ? 'text-gold-300' : 'text-amber-700'} />
          )}
          <span
            className={`text-[10px] font-bold uppercase tracking-wider ${
              isOwn ? 'text-gray-200' : isDivorce ? 'text-rose-800' : 'text-amber-800'
            }`}
          >
            {isDivorce ? 'Referenced Divorce Application' : 'Referenced Application'}
          </span>
        </div>
        <div className="flex items-center gap-1 text-[11px] font-semibold group-hover:translate-x-0.5 transition-transform">
          <span className={isOwn ? 'text-white/90' : isDivorce ? 'text-rose-900' : 'text-amber-900'}>
            View
          </span>
          <ExternalLink
            size={12}
            className={isOwn ? 'text-white/80' : isDivorce ? 'text-rose-700' : 'text-amber-700'}
          />
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className={`font-semibold text-xs sm:text-sm truncate ${isOwn ? 'text-white' : 'text-gray-900'}`}>
            {party1} &amp; {party2}
          </p>
          <div className="flex items-center gap-2 mt-0.5 text-[10px] opacity-80">
            <span className="font-mono truncate">ID: {application.id.slice(0, 8)}...</span>
            {application.certificateNumber && (
              <span>• Cert: {application.certificateNumber}</span>
            )}
          </div>
        </div>

        <div className="flex-shrink-0">
          {application.verified ? (
            <span
              className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                isOwn
                  ? 'bg-emerald-400/25 text-emerald-100 border border-emerald-300/40'
                  : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
              }`}
            >
              <CheckCircle size={10} />
              Verified
            </span>
          ) : (
            <span
              className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full capitalize ${
                isOwn
                  ? 'bg-white/20 text-white border border-white/25'
                  : 'bg-gray-100 text-gray-700 border border-gray-200'
              }`}
            >
              <Clock size={10} />
              {status}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
