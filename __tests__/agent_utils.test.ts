import { describe, it, expect } from 'vitest';
import { buildAgentMap, formatAgentNameWithNickname } from '../utils/agentUtils';

describe('Agent Utils', () => {
  it('formats real name and nickname properly', () => {
    expect(formatAgentNameWithNickname('Aneja Begam', 'Burwan Main')).toBe('Aneja Begam (Burwan Main)');
    expect(formatAgentNameWithNickname('Aneja Begam', '')).toBe('Aneja Begam');
    expect(formatAgentNameWithNickname('Aneja Begam', null)).toBe('Aneja Begam');
    expect(formatAgentNameWithNickname('', 'Burwan Main')).toBe('Burwan Main');
    expect(formatAgentNameWithNickname('', '')).toBe('Agent');
  });

  it('builds lookup map indexed by agent id', () => {
    const map = buildAgentMap([
      { id: 'a1', email: 'a1@test.com', name: 'Agent One', nickname: 'North', createdAt: '2026-01-01' },
      { id: 'a2', email: 'a2@test.com', name: 'Agent Two', createdAt: '2026-01-02' },
    ]);

    expect(map['a1']?.nickname).toBe('North');
    expect(map['a2']?.name).toBe('Agent Two');
    expect(map['missing']).toBeUndefined();
  });
});
