import type { ExpenseCategory, GroupExpense, GroupTripMember } from '../../types/domain';

export interface MemberBalance {
  userId: string;
  displayName: string;
  paid: number;
  owed: number;
  net: number; // positive = should receive money; negative = owes money
}

export interface SettlementTransfer {
  fromUserId: string;
  fromName: string;
  toUserId: string;
  toName: string;
  amount: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function generateInviteCode(length = 8): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  const bytes = new Uint8Array(length);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
    for (let i = 0; i < length; i++) {
      result += chars[bytes[i] % chars.length];
    }
  } else {
    for (let i = 0; i < length; i++) {
      result += chars[Math.floor(Math.random() * chars.length)];
    }
  }
  return result;
}

/**
 * Splits a single expense strictly across participantIds with exact rounding so
 * the sum of allocated shares always equals expense.amount.
 */
export function calculateExpenseShares(expense: Pick<GroupExpense, 'amount' | 'splitMode' | 'participantIds' | 'customShares'>): Record<string, number> {
  const participants = Array.from(new Set(expense.participantIds));
  const shares: Record<string, number> = {};
  if (participants.length === 0 || expense.amount <= 0) return shares;

  const totalPaise = Math.round(expense.amount * 100);

  if (expense.splitMode === 'equal') {
    const base = Math.floor(totalPaise / participants.length);
    const remainder = totalPaise - base * participants.length;
    participants.forEach((uid, idx) => {
      shares[uid] = (base + (idx < remainder ? 1 : 0)) / 100;
    });
    return shares;
  }

  if (expense.splitMode === 'percentage') {
    const raw = expense.customShares ?? {};
    const pctSum = participants.reduce((acc, uid) => acc + Math.max(0, Number(raw[uid] ?? 0)), 0);
    if (pctSum <= 0) {
      return calculateExpenseShares({ ...expense, splitMode: 'equal' });
    }
    let allocated = 0;
    participants.forEach((uid, idx) => {
      const pct = Math.max(0, Number(raw[uid] ?? 0));
      if (idx === participants.length - 1) {
        shares[uid] = Math.max(0, totalPaise - allocated) / 100;
      } else {
        const paise = Math.round((totalPaise * pct) / pctSum);
        shares[uid] = paise / 100;
        allocated += paise;
      }
    });
    return shares;
  }

  // custom exact amounts
  const raw = expense.customShares ?? {};
  participants.forEach((uid) => {
    shares[uid] = round2(Math.max(0, Number(raw[uid] ?? 0)));
  });
  return shares;
}

export function calculateMemberBalances(
  members: GroupTripMember[],
  expenses: GroupExpense[],
): MemberBalance[] {
  const map = new Map<string, MemberBalance>();
  members.forEach((m) => {
    map.set(m.userId, { userId: m.userId, displayName: m.displayName, paid: 0, owed: 0, net: 0 });
  });

  const ensureMember = (uid: string) => {
    let entry = map.get(uid);
    if (!entry) {
      entry = { userId: uid, displayName: 'Member', paid: 0, owed: 0, net: 0 };
      map.set(uid, entry);
    }
    return entry;
  };

  for (const exp of expenses) {
    const payer = ensureMember(exp.paidByUserId);
    payer.paid = round2(payer.paid + exp.amount);

    const shares = calculateExpenseShares(exp);
    for (const [uid, amt] of Object.entries(shares)) {
      const member = ensureMember(uid);
      member.owed = round2(member.owed + amt);
    }
  }

  return Array.from(map.values()).map((m) => ({
    ...m,
    net: round2(m.paid - m.owed),
  }));
}

/** Greedy minimal-transfer settlement plan resolving member balances cleanly. */
export function calculateSettlements(balances: MemberBalance[]): SettlementTransfer[] {
  const debtors = balances
    .filter((b) => b.net < -0.01)
    .map((b) => ({ ...b, remaining: Math.abs(b.net) }))
    .sort((a, b) => b.remaining - a.remaining);

  const creditors = balances
    .filter((b) => b.net > 0.01)
    .map((b) => ({ ...b, remaining: b.net }))
    .sort((a, b) => b.remaining - a.remaining);

  const transfers: SettlementTransfer[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i];
    const c = creditors[j];
    const amount = round2(Math.min(d.remaining, c.remaining));
    if (amount > 0.01) {
      transfers.push({
        fromUserId: d.userId,
        fromName: d.displayName,
        toUserId: c.userId,
        toName: c.displayName,
        amount,
      });
    }
    d.remaining = round2(d.remaining - amount);
    c.remaining = round2(c.remaining - amount);
    if (d.remaining <= 0.01) i += 1;
    if (c.remaining <= 0.01) j += 1;
  }

  return transfers;
}

export function summarizeExpensesByCategory(
  expenses: GroupExpense[],
): Array<{ category: ExpenseCategory; total: number; percent: number }> {
  const totals = new Map<ExpenseCategory, number>();
  let grandTotal = 0;
  for (const exp of expenses) {
    totals.set(exp.category, round2((totals.get(exp.category) ?? 0) + exp.amount));
    grandTotal += exp.amount;
  }
  return Array.from(totals.entries())
    .map(([category, total]) => ({
      category,
      total,
      percent: grandTotal > 0 ? Math.round((total / grandTotal) * 100) : 0,
    }))
    .sort((a, b) => b.total - a.total);
}

export function formatExpensesCsv(
  expenses: GroupExpense[],
  memberNames: Record<string, string>,
): string {
  const esc = (val: string) => `"${val.replace(/"/g, '""')}"`;
  const header = ['Date', 'Title', 'Category', 'Amount', 'Currency', 'Paid By', 'Split Mode', 'Notes'].join(',');
  const rows = expenses.map((e) =>
    [
      esc(e.date),
      esc(e.title),
      esc(e.category),
      String(e.amount),
      esc(e.currency),
      esc(memberNames[e.paidByUserId] ?? 'Member'),
      esc(e.splitMode),
      esc(e.notes ?? ''),
    ].join(','),
  );
  return [header, ...rows].join('\n');
}
