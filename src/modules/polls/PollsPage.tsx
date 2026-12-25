import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Check,
  Copy,
  Lock,
  Plus,
  Share2,
  Trash2,
  Unlock,
  Users,
  Vote,
  X,
} from 'lucide-react';
import { OperationType, reportSupabaseError, supabase } from '../../lib/supabase';
import {
  clampStr,
  FIRESTORE_ID_REGEX,
  LIMITS,
  pollVoteWriteSchema,
  pollWriteSchema,
  sanitizeFirestoreId,
} from '../../lib/firestoreValidation';
import { useAppState } from '../auth/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';
import {
  buildPollShareUrl,
  normalizePollOptions,
  tallyPollVotes,
  validatePollDraft,
  type FriendPoll,
  type PollCategory,
  type PollVote,
} from './pollLogic';

const POLL_TEMPLATES: Array<{
  id: string;
  label: string;
  title: string;
  question: string;
  category: PollCategory;
  options: string[];
}> = [
  {
    id: 'dest',
    label: 'Pick destination',
    title: 'Where should we go next?',
    question: 'Vote for your top choice for our upcoming group trip.',
    category: 'destination',
    options: ['Hampi', 'Goa', 'Munnar', 'Araku Valley'],
  },
  {
    id: 'dates',
    label: 'Choose dates',
    title: 'Best weekend dates?',
    question: 'Pick the dates that work for everyone.',
    category: 'dates',
    options: ['Jan 16–18', 'Jan 23–25', 'Feb 6–8'],
  },
  {
    id: 'budget',
    label: 'Set budget',
    title: 'Target budget per person',
    question: 'Help us pick a comfortable budget range.',
    category: 'budget',
    options: ['Under ₹5,000', '₹5,000 – ₹10,000', '₹10,000 – ₹20,000'],
  },
  {
    id: 'activity',
    label: 'Pick activities',
    title: 'What style of trip?',
    question: 'Select your preferred activities.',
    category: 'activity',
    options: ['Temples & Heritage', 'Beaches & Relax', 'Hills & Trekking', 'Food & Culture'],
  },
];

export function PollsPage() {
  const { user, profile, isAdmin, resendVerificationEmail } = useAppState();
  const { tx, td, formatNumber } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const activePollIdParam = searchParams.get('poll');

  const [myPolls, setMyPolls] = useState<FriendPoll[]>([]);
  const [activePoll, setActivePoll] = useState<FriendPoll | null>(null);
  const [votes, setVotes] = useState<PollVote[]>([]);
  const [selectedOptionIds, setSelectedOptionIds] = useState<string[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingActive, setLoadingActive] = useState(false);

  // Create form state
  const [title, setTitle] = useState('');
  const [question, setQuestion] = useState('');
  const [category, setCategory] = useState<PollCategory>('destination');
  const [optionInputs, setOptionInputs] = useState<string[]>(['', '']);
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [verifySent, setVerifySent] = useState(false);

  const showNotice = useCallback((msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => setStatusMessage((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  const loadMyPolls = useCallback(async () => {
    if (!user || !supabase) {
      setLoadingList(false);
      return;
    }
    setLoadingList(true);
    try {
      const { data, error } = await supabase
        .from('polls')
        .select('*')
        .eq('creator_id', user.uid)
        .order('created_at', { ascending: false })
        .limit(30);
      if (error) throw error;
      const rows: FriendPoll[] = (data ?? []).map((row) => ({
        id: String(row.id),
        creatorId: String(row.creator_id ?? ''),
        creatorName: String(row.creator_name ?? 'Friend'),
        title: String(row.title ?? ''),
        question: String(row.question ?? ''),
        category: (row.category as PollCategory) ?? 'general',
        options: Array.isArray(row.options) ? row.options : [],
        allowMultiple: Boolean(row.allow_multiple),
        status: row.status === 'closed' ? 'closed' : 'open',
      }));
      setMyPolls(rows);
    } catch (err) {
      setFormError(reportSupabaseError(err, OperationType.LIST, 'polls'));
    } finally {
      setLoadingList(false);
    }
  }, [user]);

  useEffect(() => {
    void loadMyPolls();
  }, [loadMyPolls]);

  // Load selected poll document (works for invited friends opening ?poll=ID)
  useEffect(() => {
    if (!user || !activePollIdParam) {
      setActivePoll(null);
      setVotes([]);
      setSelectedOptionIds([]);
      return;
    }

    let cancelled = false;
    const trimmedId = activePollIdParam.trim();
    if (!trimmedId || trimmedId.length > LIMITS.idMax || !FIRESTORE_ID_REGEX.test(trimmedId)) {
      setActivePoll(null);
      setVotes([]);
      setSelectedOptionIds([]);
      setLoadingActive(false);
      setFormError(td('Invalid poll link. Check the invite link or create a new poll.'));
      return;
    }
    setSelectedOptionIds([]);
    setVotes([]);
    setLoadingActive(true);
    setFormError(null);

    async function loadOne() {
      if (!supabase) return;
      try {
        const { data, error } = await supabase
          .from('polls')
          .select('*')
          .eq('id', trimmedId)
          .maybeSingle();
        if (cancelled) return;
        if (error) throw error;
        if (!data) {
          setActivePoll(null);
          setFormError(td('Poll not found. Check the invite link or create a new poll.'));
          return;
        }
        setActivePoll({
          id: String(data.id),
          creatorId: String(data.creator_id ?? ''),
          creatorName: String(data.creator_name ?? 'Friend'),
          title: String(data.title ?? ''),
          question: String(data.question ?? ''),
          category: (data.category as PollCategory) ?? 'general',
          options: Array.isArray(data.options) ? data.options : [],
          allowMultiple: Boolean(data.allow_multiple),
          status: data.status === 'closed' ? 'closed' : 'open',
        });
      } catch (err) {
        if (!cancelled) {
          setFormError(err instanceof Error ? err.message : td('Unable to open this poll.'));
        }
      } finally {
        if (!cancelled) setLoadingActive(false);
      }
    }

    void loadOne();
    return () => {
      cancelled = true;
    };
  }, [user, activePollIdParam]);

  // Real-time live vote tally listener for active poll via Supabase Realtime
  useEffect(() => {
    if (!user || !activePoll || !supabase) {
      setVotes([]);
      return;
    }
    const client = supabase;
    let cancelled = false;

    const refreshVotes = async () => {
      const { data, error } = await client
        .from('poll_votes')
        .select('*')
        .eq('poll_id', activePoll.id)
        .limit(100);
      if (cancelled) return;
      if (error) {
        setFormError(reportSupabaseError(error, OperationType.LIST, `poll_votes/${activePoll.id}`));
        return;
      }
      const rows: PollVote[] = (data ?? []).map((row) => ({
        pollId: String(row.poll_id ?? activePoll.id),
        voterId: String(row.voter_id ?? ''),
        voterName: String(row.voter_name ?? 'Friend'),
        selectedOptionIds: Array.isArray(row.selected_option_ids)
          ? row.selected_option_ids.map(String)
          : [],
      }));
      setVotes(rows);
      const mine = rows.find((v) => v.voterId === user.uid);
      if (mine) {
        setSelectedOptionIds(mine.selectedOptionIds);
      }
    };

    void refreshVotes();

    const channel = client
      .channel(`poll-votes-${activePoll.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'poll_votes', filter: `poll_id=eq.${activePoll.id}` },
        () => {
          void refreshVotes();
        },
      )
      .subscribe();

    return () => {
      cancelled = true;
      void client.removeChannel(channel);
    };
  }, [user, activePoll]);

  const tally = useMemo(
    () => (activePoll ? tallyPollVotes(activePoll.options, votes) : null),
    [activePoll, votes],
  );

  const applyTemplate = (tpl: (typeof POLL_TEMPLATES)[number]) => {
    setTitle(td(tpl.title));
    setQuestion(td(tpl.question));
    setCategory(tpl.category);
    setOptionInputs(tpl.options.map((opt) => td(opt)));
    setAllowMultiple(tpl.id === 'activity');
    setFormError(null);
  };

  const handleCreatePoll = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setFormError(null);

    if (!user.emailVerified) {
      setFormError(tx('verifyEmailNotice'));
      return;
    }

    const validationError = validatePollDraft({ title, options: optionInputs });
    if (validationError) {
      setFormError(td(validationError));
      return;
    }

    const options = normalizePollOptions(optionInputs);
    const displayName = clampStr(profile.name || user.displayName || 'Friend', LIMITS.displayNameMax);
    const parsed = pollWriteSchema.safeParse({
      creatorId: user.uid,
      creatorName: displayName,
      title: clampStr(title, LIMITS.titleMax),
      question: clampStr(question, 400),
      category,
      options,
      allowMultiple,
      status: 'open',
    });

    if (!parsed.success) {
      setFormError(td('Please check your poll title and options and try again.'));
      return;
    }

    const newId = sanitizeFirestoreId(`poll-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
    if (!supabase) {
      setFormError(td('Supabase is not configured.'));
      return;
    }
    setSubmitting(true);
    try {
      const { error } = await supabase.from('polls').insert({
        id: newId,
        creator_id: parsed.data.creatorId,
        creator_name: parsed.data.creatorName,
        title: parsed.data.title,
        question: parsed.data.question,
        category: parsed.data.category,
        options: parsed.data.options,
        allow_multiple: parsed.data.allowMultiple,
        status: 'open',
      });
      if (error) throw error;
      const created: FriendPoll = { id: newId, ...parsed.data };
      setMyPolls((prev) => [created, ...prev]);
      setActivePoll(created);
      setSelectedOptionIds([]);
      setSearchParams({ poll: newId });
      setTitle('');
      setQuestion('');
      setOptionInputs(['', '']);
      showNotice(td('Poll created. Share the link with friends so they can vote.'));
    } catch (err) {
      setFormError(reportSupabaseError(err, OperationType.CREATE, `polls/${newId}`));
    } finally {
      setSubmitting(false);
    }
  };

  const toggleOptionSelection = (optionId: string) => {
    if (!activePoll || activePoll.status !== 'open') return;
    if (activePoll.allowMultiple) {
      setSelectedOptionIds((prev) =>
        prev.includes(optionId) ? prev.filter((id) => id !== optionId) : [...prev, optionId],
      );
    } else {
      setSelectedOptionIds([optionId]);
    }
  };

  const handleCastVote = async () => {
    if (!user || !activePoll) return;
    setFormError(null);
    if (!user.emailVerified) {
      setFormError(tx('verifyEmailNotice'));
      return;
    }
    if (selectedOptionIds.length === 0) {
      setFormError(td('Select at least one option before saving your vote.'));
      return;
    }
    const displayName = clampStr(profile.name || user.displayName || 'Friend', LIMITS.displayNameMax);
    const parsed = pollVoteWriteSchema.safeParse({
      pollId: activePoll.id,
      voterId: user.uid,
      voterName: displayName,
      selectedOptionIds,
    });
    if (!parsed.success) {
      setFormError(td('Invalid vote selection.'));
      return;
    }
    if (!supabase) return;
    try {
      const { error } = await supabase.from('poll_votes').upsert({
        poll_id: activePoll.id,
        voter_id: user.uid,
        voter_name: parsed.data.voterName,
        selected_option_ids: parsed.data.selectedOptionIds,
        voted_at: new Date().toISOString(),
      });
      if (error) throw error;
      showNotice(tx('voteSaved'));
    } catch (err) {
      setFormError(reportSupabaseError(err, OperationType.WRITE, `poll_votes/${activePoll.id}/${user.uid}`));
    }
  };

  const handleTogglePollStatus = async () => {
    if (!user || !activePoll || !supabase) return;
    if (activePoll.creatorId !== user.uid && !isAdmin) return;
    const nextStatus: 'open' | 'closed' = activePoll.status === 'open' ? 'closed' : 'open';
    try {
      const { error } = await supabase
        .from('polls')
        .update({ status: nextStatus })
        .eq('id', activePoll.id);
      if (error) throw error;
      setActivePoll((prev) => (prev ? { ...prev, status: nextStatus } : null));
      setMyPolls((prev) => prev.map((p) => (p.id === activePoll.id ? { ...p, status: nextStatus } : p)));
      showNotice(nextStatus === 'closed' ? td('Poll closed.') : td('Poll reopened.'));
    } catch (err) {
      setFormError(reportSupabaseError(err, OperationType.UPDATE, `polls/${activePoll.id}`));
    }
  };

  const handleDeletePoll = async (pollId: string) => {
    if (!user || !supabase) return;
    try {
      const { error } = await supabase.from('polls').delete().eq('id', pollId);
      if (error) throw error;
      setMyPolls((prev) => prev.filter((p) => p.id !== pollId));
      if (activePoll?.id === pollId) {
        setActivePoll(null);
        setSearchParams({});
      }
      showNotice(td('Poll deleted.'));
    } catch (err) {
      setFormError(reportSupabaseError(err, OperationType.DELETE, `polls/${pollId}`));
    }
  };

  const handleCopyInvite = async (pollId: string) => {
    const shareUrl = buildPollShareUrl(window.location.origin, pollId);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedId(pollId);
      showNotice(tx('linkCopied'));
      window.setTimeout(() => setCopiedId(null), 2400);
    } catch {
      showNotice(shareUrl);
    }
  };

  const handleNativeShare = async (poll: FriendPoll) => {
    const shareUrl = buildPollShareUrl(window.location.origin, poll.id);
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: poll.title, text: poll.question || poll.title, url: shareUrl });
        return;
      } catch {
        // user dismissed share sheet
      }
    }
    void handleCopyInvite(poll.id);
  };

  const isOwnerOrAdmin = activePoll && user && (activePoll.creatorId === user.uid || isAdmin);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            {tx('pollsTitle')}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-muted sm:text-base">
            {tx('pollsSubtitle')}
          </p>
        </div>
        <Link
          to="/groups"
          className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-4 py-2 text-xs font-semibold text-ink transition-colors hover:border-accent-text hover:text-accent-text"
        >
          <Users className="h-4 w-4" />
          <span>{tx('groupTrips')}</span>
        </Link>
      </div>

      {user && !user.emailVerified && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300/70 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-100">
          <span>{tx('verifyEmailNotice')}</span>
          <button
            type="button"
            disabled={verifySent}
            onClick={() => {
              void resendVerificationEmail().then((ok) => {
                if (ok) setVerifySent(true);
              });
            }}
            className="rounded-md bg-amber-900 px-3 py-1.5 font-semibold text-white hover:bg-amber-800 disabled:opacity-60"
          >
            {verifySent ? td('Verification sent') : td('Resend email')}
          </button>
        </div>
      )}

      {statusMessage && (
        <div role="status" className="mb-5 rounded-xl border border-accent/40 bg-accent-soft px-4 py-2.5 text-xs font-medium text-accent-text">
          {statusMessage}
        </div>
      )}

      {formError && (
        <div role="alert" className="mb-5 rounded-xl border border-red-300/70 bg-red-50 px-4 py-2.5 text-xs text-red-800 dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-200">
          {formError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Quick Create Poll */}
        <section className="space-y-5 lg:col-span-5">
          <div className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <Vote className="h-5 w-5 text-accent-text" />
              <h2 className="font-display text-lg font-semibold text-ink">{tx('createPoll')}</h2>
            </div>

            <div className="mt-4 flex flex-wrap gap-1.5">
              {POLL_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl)}
                  className="rounded-lg border border-line bg-surface-muted px-2.5 py-1 text-[11px] font-medium text-ink-muted transition-colors hover:border-accent-text hover:text-accent-text"
                >
                  {tpl.label ? td(tpl.label) : ''}
                </button>
              ))}
            </div>

            <form onSubmit={handleCreatePoll} className="mt-4 space-y-3.5">
              <div>
                <label htmlFor="poll-title" className="mb-1 block text-xs font-medium text-ink-muted">
                  {tx('pollTitleLabel')}
                </label>
                <input
                  id="poll-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={td('Where should we go in January?')}
                  className="h-10 w-full rounded-lg border border-line bg-canvas px-3 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="poll-question" className="mb-1 block text-xs font-medium text-ink-muted">
                  {tx('pollQuestionLabel')}
                </label>
                <textarea
                  id="poll-question"
                  rows={2}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder={td('Let us decide before booking train tickets.')}
                  className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="poll-category" className="mb-1 block text-xs font-medium text-ink-muted">
                    {td('Category')}
                  </label>
                  <select
                    id="poll-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as PollCategory)}
                    className="h-10 w-full rounded-lg border border-line bg-canvas px-3 text-xs text-ink focus:border-accent focus:outline-none"
                  >
                    <option value="destination">{td('Destination')}</option>
                    <option value="dates">{td('Dates')}</option>
                    <option value="budget">{td('Budget')}</option>
                    <option value="activity">{td('Activity')}</option>
                    <option value="general">{td('General')}</option>
                  </select>
                </div>
                <label className="flex cursor-pointer items-center gap-2 self-end rounded-lg border border-line bg-canvas px-3 py-2.5 text-xs font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={allowMultiple}
                    onChange={(e) => setAllowMultiple(e.target.checked)}
                    className="h-4 w-4 accent-accent"
                  />
                  <span>{tx('allowMultiple')}</span>
                </label>
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-medium text-ink-muted">
                  {tx('pollOptionsLabel')}
                </span>
                <div className="space-y-2">
                  {optionInputs.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={opt}
                        onChange={(e) => {
                          const next = [...optionInputs];
                          next[idx] = e.target.value;
                          setOptionInputs(next);
                        }}
                        placeholder={`${td('Option')} ${formatNumber(idx + 1)}`}
                        className="h-9 flex-1 rounded-lg border border-line bg-canvas px-3 text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                      />
                      {optionInputs.length > 2 && (
                        <button
                          type="button"
                          onClick={() => setOptionInputs((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label={`${td('Remove option')} ${formatNumber(idx + 1)}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line text-ink-subtle hover:text-rose-600"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                {optionInputs.length < 8 && (
                  <button
                    type="button"
                    onClick={() => setOptionInputs((prev) => [...prev, ''])}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-accent-text hover:underline"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{tx('addOption')}</span>
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                data-testid="create-poll-submit"
                className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
              >
                <Vote className="h-4 w-4" />
                <span>{submitting ? td('Creating…') : tx('createPoll')}</span>
              </button>
            </form>
          </div>

          {/* My Polls List */}
          <div className="rounded-2xl border border-line bg-surface p-5">
            <h2 className="font-display text-base font-semibold text-ink">{tx('myPolls')}</h2>
            {loadingList ? (
              <p className="mt-3 text-xs text-ink-subtle">{td('Loading polls…')}</p>
            ) : myPolls.length === 0 ? (
              <p className="mt-3 text-xs leading-relaxed text-ink-muted">{tx('noPollsYet')}</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {myPolls.map((poll) => {
                  const selected = activePoll?.id === poll.id;
                  return (
                    <li
                      key={poll.id}
                      className={`flex items-center justify-between gap-2 rounded-xl border p-3 transition-colors ${
                        selected
                          ? 'border-accent bg-accent-soft'
                          : 'border-line bg-surface-muted/60 hover:border-accent/40'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSearchParams({ poll: poll.id })}
                        className="min-w-0 flex-1 text-start"
                      >
                        <div className="truncate text-xs font-semibold text-ink">{poll.title}</div>
                        <div className="mt-0.5 text-[11px] text-ink-subtle">
                          {td(poll.category)} · {poll.status === 'open' ? tx('pollOpen') : tx('pollClosed')}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyInvite(poll.id)}
                        aria-label={tx('copyInviteLink')}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-ink-muted hover:text-accent-text"
                      >
                        {copiedId === poll.id ? <Check className="h-3.5 w-3.5 text-accent" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        {/* Right: Active Live Voting Card */}
        <section className="lg:col-span-7">
          {loadingActive ? (
            <div className="rounded-2xl border border-line bg-surface p-10 text-center text-sm text-ink-muted">
              {td('Loading poll…')}
            </div>
          ) : !activePoll ? (
            <div className="flex min-h-[340px] flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-surface p-10 text-center">
              <Vote className="h-10 w-10 text-ink-subtle" />
              <h2 className="mt-4 font-display text-lg font-semibold text-ink">
                {td('Select or create a friend poll')}
              </h2>
              <p className="mt-2 max-w-md text-sm text-ink-muted">
                {td('Every poll gets its own shareable link. Send it to friends so everyone can vote in real time and pick the winning plan together.')}
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-line bg-surface p-6" data-testid="active-poll-card">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-ink-subtle">
                    <span className="capitalize font-medium text-accent-text">{td(activePoll.category)}</span>
                    <span>·</span>
                    <span>{td('Created by')} {activePoll.creatorName}</span>
                    <span>·</span>
                    <span className={activePoll.status === 'open' ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-ink-subtle font-semibold'}>
                      {activePoll.status === 'open' ? tx('pollOpen') : tx('pollClosed')}
                    </span>
                  </div>
                  <h2 className="mt-2 font-display text-2xl font-semibold text-ink">{activePoll.title}</h2>
                  {activePoll.question && (
                    <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{activePoll.question}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleNativeShare(activePoll)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-white hover:bg-accent-hover"
                  >
                    {copiedId === activePoll.id ? <Check className="h-3.5 w-3.5" /> : <Share2 className="h-3.5 w-3.5" />}
                    <span>{copiedId === activePoll.id ? tx('linkCopied') : tx('copyInviteLink')}</span>
                  </button>
                  {isOwnerOrAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleTogglePollStatus()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-muted px-3 py-2 text-xs font-medium text-ink hover:border-accent-text"
                      >
                        {activePoll.status === 'open' ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                        <span>{activePoll.status === 'open' ? tx('closePoll') : tx('reopenPoll')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeletePoll(activePoll.id)}
                        aria-label={tx('deletePoll')}
                        className="inline-flex items-center justify-center rounded-lg border border-line bg-surface-muted p-2 text-ink-muted hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="mt-6 space-y-3">
                {tally?.results.map((opt) => {
                  const isChecked = selectedOptionIds.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={activePoll.status !== 'open'}
                      onClick={() => toggleOptionSelection(opt.id)}
                      className={`relative w-full overflow-hidden rounded-xl border p-3.5 text-start transition-colors ${
                        isChecked
                          ? 'border-accent bg-accent-soft/70'
                          : 'border-line bg-surface-muted/40 hover:border-accent/40'
                      } disabled:cursor-default`}
                    >
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-y-0 start-0 bg-accent/15 transition-all"
                        style={{ width: `${opt.percent}%` }}
                      />
                      <div className="relative flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold ${
                              isChecked
                                ? 'border-accent bg-accent text-white'
                                : 'border-line bg-surface text-transparent'
                            }`}
                          >
                            <Check className="h-3 w-3" />
                          </span>
                          <span className="truncate text-sm font-semibold text-ink">{opt.label}</span>
                          {opt.isLeader && (
                            <span className="shrink-0 rounded border border-gold/50 bg-gold-soft px-1.5 py-0.5 text-[10px] font-semibold text-ink">
                              {td('Leading')}
                            </span>
                          )}
                        </div>
                        <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-ink">
                          {formatNumber(opt.votes)} · {formatNumber(opt.percent)}%
                        </span>
                      </div>
                      {opt.voters.length > 0 && (
                        <p className="relative mt-1.5 ps-7 text-[11px] text-ink-subtle truncate">
                          {opt.voters.join(', ')}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                <span className="text-xs font-medium text-ink-muted tabular-nums">
                  {tx('totalVotes', { count: tally?.totalVoters ?? 0 })}
                  {activePoll.allowMultiple ? ` · ${td('Multiple choice allowed')}` : ` · ${td('Single choice')}`}
                </span>
                {activePoll.status === 'open' && (
                  <button
                    type="button"
                    onClick={() => void handleCastVote()}
                    data-testid="submit-vote-btn"
                    className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-accent-hover"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>{tx('submitVote')}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
