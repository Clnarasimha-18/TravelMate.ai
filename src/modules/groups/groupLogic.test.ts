import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateExpenseShares,
  calculateMemberBalances,
  calculateSettlements,
  generateInviteCode,
  summarizeExpensesByCategory,
} from './groupLogic';
import type { GroupExpense, GroupTripMember } from '../../types/domain';

test('generateInviteCode produces uppercase alphanumeric codes of requested length', () => {
  const code = generateInviteCode(8);
  assert.equal(code.length, 8);
  assert.match(code, /^[A-Z0-9]{8}$/);
});

test('calculateExpenseShares splits equal, percentage, and custom shares with exact totals', () => {
  const eq = calculateExpenseShares({ amount: 100, splitMode: 'equal', participantIds: ['a', 'b', 'c'] });
  assert.equal(eq.a, 33.34);
  assert.equal(eq.b, 33.33);
  assert.equal(eq.c, 33.33);
  assert.equal(Math.round((eq.a + eq.b + eq.c) * 100) / 100, 100);

  const pct = calculateExpenseShares({
    amount: 1000,
    splitMode: 'percentage',
    participantIds: ['a', 'b'],
    customShares: { a: 60, b: 40 },
  });
  assert.equal(pct.a, 600);
  assert.equal(pct.b, 400);

  const custom = calculateExpenseShares({
    amount: 500,
    splitMode: 'custom',
    participantIds: ['a', 'b'],
    customShares: { a: 350, b: 150 },
  });
  assert.equal(custom.a, 350);
  assert.equal(custom.b, 150);
});

test('calculateMemberBalances and calculateSettlements minimize transfers cleanly', () => {
  const members: GroupTripMember[] = [
    { userId: 'u1', displayName: 'Asha', role: 'organizer', joinedAt: '' },
    { userId: 'u2', displayName: 'Ravi', role: 'participant', joinedAt: '' },
    { userId: 'u3', displayName: 'Meera', role: 'participant', joinedAt: '' },
  ];
  const expenses: GroupExpense[] = [
    {
      id: 'e1',
      tripId: 't1',
      title: 'Hotel',
      amount: 3000,
      currency: 'INR',
      category: 'Accommodation',
      date: '2027-01-10',
      paidByUserId: 'u1',
      splitMode: 'equal',
      participantIds: ['u1', 'u2', 'u3'],
      createdAt: '',
    },
    {
      id: 'e2',
      tripId: 't1',
      title: 'Dinner',
      amount: 1200,
      currency: 'INR',
      category: 'Food',
      date: '2027-01-10',
      paidByUserId: 'u2',
      splitMode: 'equal',
      participantIds: ['u1', 'u2', 'u3'],
      createdAt: '',
    },
  ];
  const balances = calculateMemberBalances(members, expenses);
  const byId = Object.fromEntries(balances.map((b) => [b.userId, b]));
  assert.equal(byId.u1.net, 1600); // paid 3000, owes 1400
  assert.equal(byId.u2.net, -200); // paid 1200, owes 1400
  assert.equal(byId.u3.net, -1400); // paid 0, owes 1400

  const settlements = calculateSettlements(balances);
  assert.equal(settlements.length, 2);
  assert.equal(settlements[0].fromUserId, 'u3');
  assert.equal(settlements[0].toUserId, 'u1');
  assert.equal(settlements[0].amount, 1400);
  assert.equal(settlements[1].fromUserId, 'u2');
  assert.equal(settlements[1].toUserId, 'u1');
  assert.equal(settlements[1].amount, 200);

  const byCat = summarizeExpensesByCategory(expenses);
  assert.equal(byCat[0].category, 'Accommodation');
  assert.equal(byCat[0].total, 3000);
});
