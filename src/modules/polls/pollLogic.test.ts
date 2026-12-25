import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPollShareUrl,
  normalizePollOptions,
  tallyPollVotes,
  validatePollDraft,
} from './pollLogic';

test('normalizePollOptions trims blanks, deduplicates case-insensitively, and caps at 8', () => {
  const opts = normalizePollOptions([' Hampi ', '', 'hampi', 'Goa', 'Munnar', 'Leh', 'Ooty', 'Kodaikanal', 'Coorg', 'Gokarna', 'Extra']);
  assert.equal(opts.length, 8);
  assert.equal(opts[0].label, 'Hampi');
  assert.equal(opts[1].label, 'Goa');
  assert.ok(!opts.some((o) => o.label === 'Extra'));
});

test('validatePollDraft requires a title and at least 2 distinct options', () => {
  assert.match(validatePollDraft({ title: 'A', options: ['Goa', 'Hampi'] }) ?? '', /title/i);
  assert.match(validatePollDraft({ title: 'Weekend trip', options: ['Goa', ' goa '] }) ?? '', /2 distinct/i);
  assert.equal(validatePollDraft({ title: 'Weekend trip', options: ['Goa', 'Hampi'] }), null);
});

test('tallyPollVotes computes percentages, voter names, and tied leaders accurately', () => {
  const options = [
    { id: 'opt-1', label: 'Hampi' },
    { id: 'opt-2', label: 'Goa' },
    { id: 'opt-3', label: 'Araku' },
  ];
  const votes = [
    { pollId: 'p1', voterId: 'u1', voterName: 'Asha', selectedOptionIds: ['opt-1', 'opt-2'] },
    { pollId: 'p1', voterId: 'u2', voterName: 'Ravi', selectedOptionIds: ['opt-1'] },
    { pollId: 'p1', voterId: 'u3', voterName: 'Kiran', selectedOptionIds: ['opt-2'] },
  ];
  const tally = tallyPollVotes(options, votes);
  assert.equal(tally.totalVoters, 3);
  assert.equal(tally.totalSelections, 4);
  assert.equal(tally.results[0].votes, 2);
  assert.equal(tally.results[0].isLeader, true);
  assert.equal(tally.results[0].percent, 67);
  assert.equal(tally.results[1].isLeader, true);
  assert.equal(tally.results[2].votes, 0);
  assert.equal(tally.results[2].isLeader, false);
});

test('buildPollShareUrl formats clean encoded URLs', () => {
  assert.equal(
    buildPollShareUrl('https://travelmate.example/', 'poll-abc123'),
    'https://travelmate.example/polls?poll=poll-abc123',
  );
});
