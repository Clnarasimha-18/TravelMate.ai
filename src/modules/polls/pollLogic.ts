export type PollCategory = 'destination' | 'dates' | 'budget' | 'activity' | 'general';

export interface PollOption {
  id: string;
  label: string;
}

export interface FriendPoll {
  id: string;
  creatorId: string;
  creatorName: string;
  title: string;
  question: string;
  category: PollCategory;
  options: PollOption[];
  allowMultiple: boolean;
  status: 'open' | 'closed';
  createdAt?: string;
}

export interface PollVote {
  pollId: string;
  voterId: string;
  voterName: string;
  selectedOptionIds: string[];
  votedAt?: string;
}

export interface PollOptionTally {
  id: string;
  label: string;
  votes: number;
  percent: number;
  isLeader: boolean;
  voters: string[];
}

export function normalizePollOptions(rawLabels: string[]): PollOption[] {
  const seen = new Set<string>();
  const out: PollOption[] = [];
  rawLabels.forEach((raw) => {
    const label = raw.trim().slice(0, 120);
    if (!label) return;
    const key = label.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ id: `opt-${out.length + 1}`, label });
  });
  return out.slice(0, 8);
}

export function validatePollDraft(input: { title: string; options: string[] }): string | null {
  if (input.title.trim().length < 2) {
    return 'Please enter a poll title (at least 2 characters).';
  }
  const normalized = normalizePollOptions(input.options);
  if (normalized.length < 2) {
    return 'Please add at least 2 distinct options.';
  }
  return null;
}

export function tallyPollVotes(
  options: PollOption[],
  votes: PollVote[],
): { totalVoters: number; totalSelections: number; results: PollOptionTally[] } {
  const countMap = new Map<string, string[]>();
  options.forEach((o) => countMap.set(o.id, []));

  let totalSelections = 0;
  for (const vote of votes) {
    const uniqueSelections = new Set(vote.selectedOptionIds);
    for (const optId of uniqueSelections) {
      const list = countMap.get(optId);
      if (!list) continue;
      list.push(vote.voterName || 'Friend');
      totalSelections += 1;
    }
  }

  let maxVotes = 0;
  for (const o of options) {
    const c = countMap.get(o.id)?.length ?? 0;
    if (c > maxVotes) maxVotes = c;
  }

  const totalVoters = votes.length;
  const results: PollOptionTally[] = options.map((o) => {
    const voters = countMap.get(o.id) ?? [];
    const count = voters.length;
    const percent = totalVoters > 0 ? Math.round((count / totalVoters) * 100) : 0;
    return {
      id: o.id,
      label: o.label,
      votes: count,
      percent,
      isLeader: maxVotes > 0 && count === maxVotes,
      voters,
    };
  });

  return { totalVoters, totalSelections, results };
}

export function buildPollShareUrl(origin: string, pollId: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return `${cleanOrigin}/polls?poll=${encodeURIComponent(pollId)}`;
}
