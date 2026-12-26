export interface AgentSummary {
  id: string;
  email: string;
  name: string;
  nickname?: string | null;
  createdAt: string;
  disabled?: boolean;
}

export type AgentMap = Record<string, AgentSummary>;

export const buildAgentMap = (agents: AgentSummary[]): AgentMap => {
  const map: AgentMap = {};
  for (const agent of agents) {
    if (agent?.id) {
      map[agent.id] = agent;
    }
  }
  return map;
};

export const formatAgentNameWithNickname = (
  realName?: string | null,
  nickname?: string | null
): string => {
  const cleanName = (realName || '').trim();
  const cleanNick = (nickname || '').trim();

  if (cleanName && cleanNick) {
    return `${cleanName} (${cleanNick})`;
  }
  if (cleanName) {
    return cleanName;
  }
  if (cleanNick) {
    return cleanNick;
  }
  return 'Agent';
};
