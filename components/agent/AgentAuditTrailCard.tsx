import React, { useState, useEffect } from 'react';
import { auditService } from '../../services/audit';
import { adminService } from '../../services/admin';
import { AuditLog } from '../../types';
import { isAgentEditAuditAction, FieldChangeEntry } from '../../utils/certificateDetailsUtils';
import { AgentMap, buildAgentMap, formatAgentNameWithNickname } from '../../utils/agentUtils';
import { safeFormatDateObject } from '../../utils/dateUtils';
import Card from '../ui/Card';
import { History, ArrowRight, ChevronDown, ChevronUp, Loader2 } from 'lucide-react';

interface AgentAuditTrailCardProps {
  applicationId: string;
}

const ACTION_LABELS: Record<string, string> = {
  agent_application_edited: 'Edited Application Details',
  agent_divorce_application_edited: 'Edited Divorce Details',
  agent_certificate_details_prefilled: 'Pre-Filled Register Details',
  agent_divorce_certificate_details_prefilled: 'Pre-Filled Divorce Register Details',
};

const AgentAuditTrailCard: React.FC<AgentAuditTrailCardProps> = ({ applicationId }) => {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [agentsMap, setAgentsMap] = useState<AgentMap>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isExpanded, setIsExpanded] = useState(true);

  useEffect(() => {
    if (!applicationId) return;
    let cancelled = false;
    const load = async () => {
      setIsLoading(true);
      try {
        const [allLogs, agentsList] = await Promise.all([
          auditService.getLogsByResourceId(applicationId),
          adminService.getAgents().catch(() => []),
        ]);
        if (cancelled) return;
        setAgentsMap(buildAgentMap(agentsList));
        setLogs(allLogs.filter((l) => isAgentEditAuditAction(l.action)));
      } catch (err) {
        console.warn('Failed to load agent edit history:', err);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [applicationId]);

  if (isLoading) {
    return (
      <Card className="p-3 sm:p-4 bg-slate-50 border-slate-200">
        <div className="flex items-center gap-2 text-xs text-gray-500">
          <Loader2 size={14} className="animate-spin" />
          Loading agent edit history...
        </div>
      </Card>
    );
  }

  if (logs.length === 0) {
    return null;
  }

  return (
    <Card className="p-3 sm:p-4 lg:p-5 bg-purple-50/40 border-purple-200">
      <button
        type="button"
        onClick={() => setIsExpanded((prev) => !prev)}
        className="w-full flex items-center justify-between gap-2 text-left"
      >
        <div className="flex items-center gap-2">
          <History size={18} className="text-purple-700 shrink-0" />
          <h3 className="font-semibold text-xs sm:text-sm lg:text-base text-purple-950">
            Agent Edit &amp; Pre-Fill Audit Trail
          </h3>
          <span className="px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-bold bg-purple-100 text-purple-800 border border-purple-200">
            {logs.length} update{logs.length === 1 ? '' : 's'}
          </span>
        </div>
        {isExpanded ? (
          <ChevronUp size={18} className="text-purple-700 shrink-0" />
        ) : (
          <ChevronDown size={18} className="text-purple-700 shrink-0" />
        )}
      </button>

      {isExpanded && (
        <div className="mt-3 pt-3 border-t border-purple-200/70 space-y-3 max-h-96 overflow-y-auto">
          {logs.map((log) => {
            const agentInfo = agentsMap[log.actorId];
            const actorDisplay = formatAgentNameWithNickname(
              agentInfo?.name || log.actorName,
              agentInfo?.nickname
            );
            const changes: FieldChangeEntry[] = Array.isArray(log.details?.changes)
              ? log.details.changes
              : [];

            return (
              <div
                key={log.id}
                className="bg-white rounded-xl p-3 border border-purple-100 shadow-xs space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-purple-100 text-purple-800 border border-purple-200">
                      {ACTION_LABELS[log.action] || log.action}
                    </span>
                    <span className="text-xs font-semibold text-gray-900">
                      by {actorDisplay}
                    </span>
                  </div>
                  <span className="text-[10px] sm:text-xs text-gray-500">
                    {safeFormatDateObject(new Date(log.timestamp), 'dd-MM-yyyy hh:mm a')}
                  </span>
                </div>

                {changes.length > 0 && (
                  <div className="grid grid-cols-1 gap-1.5 pt-1">
                    {changes.map((c, idx) => (
                      <div
                        key={`${log.id}-${idx}`}
                        className="flex flex-wrap items-center gap-1.5 text-[11px] sm:text-xs bg-gray-50 rounded-lg px-2.5 py-1.5 border border-gray-100"
                      >
                        <span className="font-semibold text-gray-700">{c.label}:</span>
                        <span className="text-rose-700 line-through decoration-rose-400">
                          {c.from}
                        </span>
                        <ArrowRight size={12} className="text-gray-400 shrink-0" />
                        <span className="text-emerald-700 font-semibold">{c.to}</span>
                      </div>
                    ))}
                  </div>
                )}

                {log.details?.certificateNumber && (
                  <p className="text-[11px] text-indigo-700 font-mono">
                    Certificate #: <strong>{log.details.certificateNumber}</strong>
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
};

export default AgentAuditTrailCard;
