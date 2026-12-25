import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  Plus,
  Receipt,
  Trash2,
  UserPlus,
  Users,
  Vote,
} from 'lucide-react';
import type {
  ExpenseCategory,
  ExpenseSplitMode,
  GroupExpense,
  GroupTrip,
  GroupTripMember,
} from '../../types/domain';
import { OperationType, reportSupabaseError, supabase } from '../../lib/supabase';
import {
  clampStr,
  FIRESTORE_ID_REGEX,
  groupExpenseWriteSchema,
  groupTripWriteSchema,
  joinedTripPointerSchema,
  LIMITS,
  sanitizeFirestoreId,
  tripInviteWriteSchema,
} from '../../lib/firestoreValidation';
import { useAppState } from '../auth/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';
import {
  calculateMemberBalances,
  calculateSettlements,
  formatExpensesCsv,
  generateInviteCode,
  summarizeExpensesByCategory,
} from './groupLogic';

interface JoinedTripRow {
  tripId: string;
  tripTitle: string;
  role: 'organizer' | 'participant';
}

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Accommodation',
  'Food',
  'Transportation',
  'Tickets',
  'Shopping',
  'Activities',
  'Other',
];

export function GroupTripsPage() {
  const { user, profile, isAdmin, resendVerificationEmail } = useAppState();
  const { tx, td, formatCurrencyInr, formatDate, formatNumber } = useLanguage();

  const [tripPointers, setTripPointers] = useState<JoinedTripRow[]>([]);
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [activeTrip, setActiveTrip] = useState<GroupTrip | null>(null);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [members, setMembers] = useState<GroupTripMember[]>([]);
  const [expenses, setExpenses] = useState<GroupExpense[]>([]);
  const [loadingTrips, setLoadingTrips] = useState(true);

  // Forms
  const [newTitle, setNewTitle] = useState('');
  const [newOrigin, setNewOrigin] = useState(profile.homeCity || 'Hyderabad');
  const [newStart, setNewStart] = useState('');
  const [newEnd, setNewEnd] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');

  const [expTitle, setExpTitle] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('Food');
  const [expPaidBy, setExpPaidBy] = useState('');
  const [expSplitMode, setExpSplitMode] = useState<ExpenseSplitMode>('equal');
  const [expParticipants, setExpParticipants] = useState<string[]>([]);
  const [expCustomValues, setExpCustomValues] = useState<Record<string, string>>({});
  const [expNotes, setExpNotes] = useState('');

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [verifySent, setVerifySent] = useState(false);

  const showToast = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  const loadJoinedTrips = useCallback(async () => {
    if (!user || !supabase) {
      setLoadingTrips(false);
      return;
    }
    setLoadingTrips(true);
    try {
      const { data, error: fetchErr } = await supabase
        .from('joined_trips')
        .select('*')
        .eq('owner_id', user.uid)
        .order('joined_at', { ascending: false })
        .limit(40);
      if (fetchErr) throw fetchErr;
      const rows: JoinedTripRow[] = (data ?? []).map((row) => ({
        tripId: String(row.trip_id ?? ''),
        tripTitle: String(row.trip_title ?? 'Group Trip'),
        role: row.role === 'organizer' ? 'organizer' : 'participant',
      }));
      setTripPointers(rows);
      setSelectedTripId((cur) => cur ?? rows[0]?.tripId ?? null);
    } catch (err) {
      setError(reportSupabaseError(err, OperationType.LIST, 'joined_trips'));
    } finally {
      setLoadingTrips(false);
    }
  }, [user]);

  useEffect(() => {
    void loadJoinedTrips();
  }, [loadJoinedTrips]);

  // Load selected group trip root & invite code
  useEffect(() => {
    if (!user || !selectedTripId) {
      setActiveTrip(null);
      setInviteCode(null);
      setMembers([]);
      setExpenses([]);
      return;
    }

    let cancelled = false;
    setInviteCode(null);
    async function loadDetails() {
      if (!supabase) return;
      try {
        const { data: d, error: tripErr } = await supabase
          .from('trips')
          .select('*')
          .eq('id', selectedTripId!)
          .maybeSingle();
        if (cancelled) return;
        if (tripErr) throw tripErr;
        if (!d) {
          setActiveTrip(null);
          return;
        }
        setActiveTrip({
          id: String(d.id),
          organizerId: String(d.organizer_id ?? ''),
          title: String(d.title ?? 'Group Trip'),
          startingLocation: String(d.starting_location ?? ''),
          startDate: String(d.start_date ?? ''),
          endDate: String(d.end_date ?? ''),
          status:
            d.status === 'Upcoming' || d.status === 'Completed' ? d.status : 'Planning',
          currency: String(d.currency ?? 'INR'),
          createdAt: String(d.created_at ?? ''),
          updatedAt: String(d.updated_at ?? ''),
        });

        // Organizer can look up their active invite code
        if (user && (d.organizer_id === user.uid || isAdmin)) {
          const { data: invRows } = await supabase
            .from('trip_invites')
            .select('code')
            .eq('trip_id', String(d.id))
            .eq('active', true)
            .limit(1);
          if (!cancelled && invRows && invRows.length > 0) {
            setInviteCode(String(invRows[0].code));
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : td('Unable to load group trip details.'));
        }
      }
    }
    void loadDetails();
    return () => {
      cancelled = true;
    };
  }, [user, selectedTripId, isAdmin]);

  // Live members & expenses subscriptions via Supabase Realtime
  useEffect(() => {
    if (!user || !selectedTripId || !supabase) return;
    const client = supabase;
    let cancelled = false;

    const refreshMembers = async () => {
      const { data, error: memErr } = await client
        .from('trip_members')
        .select('*')
        .eq('trip_id', selectedTripId)
        .limit(50);
      if (cancelled) return;
      if (memErr) {
        setError(reportSupabaseError(memErr, OperationType.LIST, `trip_members/${selectedTripId}`));
        return;
      }
      const list: GroupTripMember[] = (data ?? []).map((row) => ({
        userId: String(row.user_id ?? ''),
        displayName: String(row.display_name ?? 'Member'),
        role: row.role === 'organizer' ? 'organizer' : 'participant',
        joinedAt: String(row.joined_at ?? ''),
      }));
      setMembers(list);
      setExpParticipants((cur) =>
        cur.length > 0
          ? cur.filter((id) => list.some((m) => m.userId === id))
          : list.map((m) => m.userId),
      );
      setExpPaidBy((cur) => (cur && list.some((m) => m.userId === cur) ? cur : user.uid));
    };

    const refreshExpenses = async () => {
      const { data, error: expErr } = await client
        .from('trip_expenses')
        .select('*')
        .eq('trip_id', selectedTripId)
        .order('created_at', { ascending: false })
        .limit(100);
      if (cancelled) return;
      if (expErr) {
        setError(reportSupabaseError(expErr, OperationType.LIST, `trip_expenses/${selectedTripId}`));
        return;
      }
      const list: GroupExpense[] = (data ?? []).map((row) => ({
        id: String(row.id),
        tripId: String(row.trip_id ?? selectedTripId),
        title: String(row.title ?? ''),
        amount: Number(row.amount ?? 0),
        currency: String(row.currency ?? 'INR'),
        category: (row.category as ExpenseCategory) ?? 'Other',
        date: String(row.expense_date ?? ''),
        paidByUserId: String(row.paid_by_user_id ?? ''),
        createdBy: typeof row.created_by === 'string' ? row.created_by : undefined,
        splitMode:
          row.split_mode === 'custom' || row.split_mode === 'percentage'
            ? row.split_mode
            : 'equal',
        participantIds: Array.isArray(row.participant_ids) ? row.participant_ids.map(String) : [],
        customShares:
          row.custom_shares && typeof row.custom_shares === 'object'
            ? (row.custom_shares as Record<string, number>)
            : undefined,
        notes: typeof row.notes === 'string' ? row.notes : undefined,
        createdAt: String(row.created_at ?? ''),
      }));
      setExpenses(list);
    };

    void refreshMembers();
    void refreshExpenses();

    const channel = client
      .channel(`group-trip-${selectedTripId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'trip_members', filter: `trip_id=eq.${selectedTripId}` },
        () => void refreshMembers(),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'trip_expenses', filter: `trip_id=eq.${selectedTripId}` },
        () => void refreshExpenses(),
      )
      .subscribe();

    return () => {
      cancelled = true;
      void client.removeChannel(channel);
    };
  }, [user, selectedTripId]);

  const memberNames = useMemo(
    () => Object.fromEntries(members.map((m) => [m.userId, m.displayName])),
    [members],
  );
  const totalSpent = useMemo(
    () => Math.round(expenses.reduce((s, e) => s + e.amount, 0) * 100) / 100,
    [expenses],
  );
  const balances = useMemo(() => calculateMemberBalances(members, expenses), [members, expenses]);
  const settlements = useMemo(() => calculateSettlements(balances), [balances]);
  const categoryBreakdown = useMemo(() => summarizeExpensesByCategory(expenses), [expenses]);

  const handleCreateTrip = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);
    if (!user.emailVerified) {
      setError(tx('verifyEmailNotice'));
      return;
    }
    const cleanTitle = clampStr(newTitle, LIMITS.titleMax);
    if (cleanTitle.length < 2) {
      setError(td('Please enter a group trip name.'));
      return;
    }
    const tripId = sanitizeFirestoreId(`trip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
    const code = generateInviteCode(8);
    const displayName = clampStr(profile.name || user.displayName || 'Organizer', LIMITS.displayNameMax);

    const validTrip = groupTripWriteSchema.safeParse({
      organizerId: user.uid,
      title: cleanTitle,
      startingLocation: clampStr(newOrigin, 120),
      startDate: clampStr(newStart, 32),
      endDate: clampStr(newEnd, 32),
      status: 'Planning',
      currency: 'INR',
    });
    const validPointer = joinedTripPointerSchema.safeParse({
      ownerId: user.uid,
      tripId,
      tripTitle: cleanTitle,
      role: 'organizer',
    });
    const validInvite = tripInviteWriteSchema.safeParse({
      code,
      tripId,
      tripTitle: cleanTitle,
      organizerId: user.uid,
      active: true,
    });
    if (!validTrip.success || !validPointer.success || !validInvite.success) {
      setError(td('Please check your trip details and try again.'));
      return;
    }

    if (!supabase) {
      setError(td('Supabase is not configured.'));
      return;
    }
    setBusy(true);
    try {
      const { error: tripErr } = await supabase.from('trips').insert({
        id: tripId,
        organizer_id: user.uid,
        title: cleanTitle,
        starting_location: validTrip.data.startingLocation,
        start_date: validTrip.data.startDate,
        end_date: validTrip.data.endDate,
        status: 'Planning',
        currency: 'INR',
      });
      if (tripErr) throw tripErr;

      const { error: memErr } = await supabase.from('trip_members').insert({
        trip_id: tripId,
        user_id: user.uid,
        display_name: displayName,
        role: 'organizer',
        invite_code: '',
      });
      if (memErr) throw memErr;

      const { error: ptrErr } = await supabase.from('joined_trips').insert({
        owner_id: user.uid,
        trip_id: tripId,
        trip_title: cleanTitle,
        role: 'organizer',
      });
      if (ptrErr) throw ptrErr;

      const { error: invErr } = await supabase.from('trip_invites').insert({
        code,
        trip_id: tripId,
        trip_title: cleanTitle,
        organizer_id: user.uid,
        active: true,
      });
      if (invErr) throw invErr;

      setTripPointers((prev) => [{ tripId, tripTitle: cleanTitle, role: 'organizer' }, ...prev]);
      setSelectedTripId(tripId);
      setInviteCode(code);
      setNewTitle('');
      setNewStart('');
      setNewEnd('');
      showToast(`${td('Created')} "${cleanTitle}". ${td('Share invite code')}: ${code}`);
    } catch (err) {
      setError(reportSupabaseError(err, OperationType.WRITE, `trips/${tripId}`));
    } finally {
      setBusy(false);
    }
  };

  const handleJoinByCode = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);
    if (!user.emailVerified) {
      setError(tx('verifyEmailNotice'));
      return;
    }
    const cleanCode = joinCodeInput.trim().toUpperCase();
    if (cleanCode.length < 6 || cleanCode.length > 32 || !FIRESTORE_ID_REGEX.test(cleanCode)) {
      setError(td('Enter a valid invite code (6–32 letters, numbers, underscores, or hyphens).'));
      return;
    }
    if (!supabase) {
      setError(td('Supabase is not configured.'));
      return;
    }
    setBusy(true);
    try {
      const displayName = clampStr(profile.name || user.displayName || 'Friend', LIMITS.displayNameMax);
      const { data: inv, error: joinErr } = await supabase.rpc('join_trip_by_code', {
        p_code: cleanCode,
        p_display_name: displayName,
      });
      if (joinErr || !inv) {
        setError(joinErr?.message || td('Invite code not found or no longer active.'));
        return;
      }
      const targetTripId = String(inv.trip_id);
      const targetTitle = String(inv.trip_title ?? 'Group Trip');

      setTripPointers((prev) =>
        prev.some((p) => p.tripId === targetTripId)
          ? prev
          : [{ tripId: targetTripId, tripTitle: targetTitle, role: 'participant' }, ...prev],
      );
      setSelectedTripId(targetTripId);
      setJoinCodeInput('');
      showToast(`${td('Joined')} "${targetTitle}".`);
    } catch (err) {
      setError(reportSupabaseError(err, OperationType.WRITE, `trip_invites/${cleanCode}`));
    } finally {
      setBusy(false);
    }
  };

  const handleAddExpense = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !selectedTripId) return;
    setError(null);
    if (!user.emailVerified) {
      setError(tx('verifyEmailNotice'));
      return;
    }
    const amt = Number(expAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError(td('Enter a valid expense amount greater than 0.'));
      return;
    }
    const participants = expParticipants;
    if (participants.length === 0) {
      setError(td('Select at least one member sharing this expense.'));
      return;
    }

    const customShares: Record<string, number> = {};
    if (expSplitMode !== 'equal') {
      for (const uid of participants) {
        const val = Number(expCustomValues[uid] ?? 0);
        if (!Number.isFinite(val) || val < 0) {
          setError(td('Share values must be valid non-negative numbers.'));
          return;
        }
        customShares[uid] = val;
      }
      if (expSplitMode === 'custom') {
        const sum = Object.values(customShares).reduce((a, b) => a + b, 0);
        if (Math.abs(sum - amt) > 0.5) {
          setError(`${td('Custom split amounts should match total')}: ${formatCurrencyInr(sum)} / ${formatCurrencyInr(amt)}`);
          return;
        }
      } else if (expSplitMode === 'percentage') {
        const pctSum = Object.values(customShares).reduce((a, b) => a + b, 0);
        if (Math.abs(pctSum - 100) > 0.5) {
          setError(`${td('Percentage split should add up to 100%')}: ${formatNumber(Math.round(pctSum * 100) / 100)}%`);
          return;
        }
      }
    }

    const expenseId = sanitizeFirestoreId(`exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
    const payload: Record<string, unknown> = {
      tripId: selectedTripId,
      title: clampStr(expTitle, LIMITS.titleMax) || expCategory,
      amount: amt,
      currency: activeTrip?.currency ?? 'INR',
      category: expCategory,
      date: new Date().toISOString().slice(0, 10),
      paidByUserId: expPaidBy || user.uid,
      createdBy: user.uid,
      splitMode: expSplitMode,
      participantIds: participants,
      notes: clampStr(expNotes, 500),
    };
    if (expSplitMode !== 'equal') {
      payload.customShares = customShares;
    }

    const parsed = groupExpenseWriteSchema.safeParse(payload);
    if (!parsed.success) {
      setError(td('Please check the expense fields and try again.'));
      return;
    }

    if (!supabase) return;
    setBusy(true);
    try {
      const d = parsed.data;
      const { error: expErr } = await supabase.from('trip_expenses').insert({
        id: expenseId,
        trip_id: selectedTripId,
        title: d.title,
        amount: d.amount,
        currency: d.currency,
        category: d.category,
        expense_date: d.date,
        paid_by_user_id: d.paidByUserId,
        created_by: d.createdBy,
        split_mode: d.splitMode,
        participant_ids: d.participantIds,
        custom_shares: d.customShares ?? {},
        notes: d.notes,
      });
      if (expErr) throw expErr;
      setExpTitle('');
      setExpAmount('');
      setExpNotes('');
      setExpCustomValues({});
      showToast(td('Expense added and balances updated.'));
    } catch (err) {
      setError(reportSupabaseError(err, OperationType.CREATE, `trip_expenses/${expenseId}`));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteExpense = async (expenseId: string) => {
    if (!selectedTripId || !supabase) return;
    try {
      const { error: delErr } = await supabase.from('trip_expenses').delete().eq('id', expenseId);
      if (delErr) throw delErr;
      showToast(td('Expense removed.'));
    } catch (err) {
      setError(reportSupabaseError(err, OperationType.DELETE, `trip_expenses/${expenseId}`));
    }
  };

  const handleExportCsv = () => {
    if (expenses.length === 0) return;
    const csv = formatExpensesCsv(expenses, memberNames);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(activeTrip?.title || 'group-trip').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-expenses.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleParticipant = (uid: string) => {
    setExpParticipants((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid],
    );
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            {tx('groupsTitle')}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-muted sm:text-base">
            {tx('groupsSubtitle')}
          </p>
        </div>
        <Link
          to="/polls"
          className="inline-flex items-center gap-1.5 rounded-lg border border-gold/50 bg-gold-soft px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-accent hover:text-white"
        >
          <Vote className="h-4 w-4" />
          <span>{tx('askFriendsPoll')}</span>
        </Link>
      </div>

      {user && !user.emailVerified && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300/70 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-100">
          <span>{tx('verifyEmailNotice')}</span>
          <button
            type="button"
            disabled={verifySent}
            onClick={() => void resendVerificationEmail().then((ok) => ok && setVerifySent(true))}
            className="rounded-md bg-amber-900 px-3 py-1.5 font-semibold text-white hover:bg-amber-800 disabled:opacity-60"
          >
            {verifySent ? td('Verification sent') : td('Resend email')}
          </button>
        </div>
      )}

      {notice && (
        <div role="status" className="mb-5 rounded-xl border border-accent/40 bg-accent-soft px-4 py-2.5 text-xs font-medium text-accent-text">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="mb-5 rounded-xl border border-red-300/70 bg-red-50 px-4 py-2.5 text-xs text-red-800 dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-200">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left rail: Create, Join, Trip list */}
        <div className="space-y-5 lg:col-span-4">
          <section className="rounded-2xl border border-line bg-surface p-5">
            <h2 className="font-display text-base font-semibold text-ink">{tx('createGroupTrip')}</h2>
            <form onSubmit={handleCreateTrip} className="mt-3 space-y-2.5">
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder={td('Trip name (e.g., Goa Friends Weekend)')}
                className="h-9 w-full rounded-lg border border-line bg-canvas px-3 text-xs text-ink"
              />
              <input
                type="text"
                value={newOrigin}
                onChange={(e) => setNewOrigin(e.target.value)}
                placeholder={td('Starting city')}
                className="h-9 w-full rounded-lg border border-line bg-canvas px-3 text-xs text-ink"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={newStart}
                  onChange={(e) => setNewStart(e.target.value)}
                  className="h-9 rounded-lg border border-line bg-canvas px-2 text-xs text-ink"
                />
                <input
                  type="date"
                  value={newEnd}
                  onChange={(e) => setNewEnd(e.target.value)}
                  className="h-9 rounded-lg border border-line bg-canvas px-2 text-xs text-ink"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-60"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{tx('createGroupTrip')}</span>
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-line bg-surface p-5">
            <h2 className="font-display text-base font-semibold text-ink">{tx('joinWithCode')}</h2>
            <form onSubmit={handleJoinByCode} className="mt-3 flex gap-2">
              <input
                type="text"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                placeholder="AB12CD34"
                maxLength={16}
                className="h-9 flex-1 rounded-lg border border-line bg-canvas px-3 font-mono text-xs uppercase text-ink"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-line bg-surface-muted px-3 text-xs font-semibold text-ink hover:border-accent-text disabled:opacity-60"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>{tx('joinTrip')}</span>
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-line bg-surface p-5">
            <h2 className="font-display text-base font-semibold text-ink">{tx('groupTrips')}</h2>
            {loadingTrips ? (
              <p className="mt-3 text-xs text-ink-subtle">{td('Loading…')}</p>
            ) : tripPointers.length === 0 ? (
              <p className="mt-3 text-xs text-ink-muted">{tx('noGroupsYet')}</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {tripPointers.map((tp) => (
                  <li key={tp.tripId}>
                    <button
                      type="button"
                      onClick={() => setSelectedTripId(tp.tripId)}
                      className={`w-full rounded-xl border p-3 text-start transition-colors ${
                        selectedTripId === tp.tripId
                          ? 'border-accent bg-accent-soft'
                          : 'border-line bg-surface-muted/60 hover:border-accent/40'
                      }`}
                    >
                      <div className="truncate text-xs font-semibold text-ink">{tp.tripTitle}</div>
                      <div className="mt-0.5 text-[11px] capitalize text-ink-subtle">{td(tp.role)}</div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Right workspace */}
        <div className="space-y-5 lg:col-span-8">
          {!activeTrip ? (
            <div className="flex min-h-[340px] flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-surface p-10 text-center">
              <Users className="h-10 w-10 text-ink-subtle" />
              <p className="mt-3 max-w-sm text-sm text-ink-muted">{tx('noGroupsYet')}</p>
            </div>
          ) : (
            <>
              {/* Header + KPI strip */}
              <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-2xl font-semibold text-ink">{activeTrip.title}</h2>
                    <p className="mt-1 text-xs text-ink-muted">
                      {activeTrip.startingLocation ? td(activeTrip.startingLocation) : td('Flexible origin')}
                      {activeTrip.startDate ? ` · ${formatDate(activeTrip.startDate, { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
                      {activeTrip.endDate ? ` → ${formatDate(activeTrip.endDate, { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {inviteCode && (
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(inviteCode);
                          setCopiedCode(true);
                          showToast(`${td('Invite code copied')}: ${inviteCode}`);
                          window.setTimeout(() => setCopiedCode(false), 2000);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-gold/50 bg-gold-soft px-3 py-1.5 font-mono text-xs font-semibold text-ink"
                      >
                        {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        <span>{inviteCode}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleExportCsv}
                      disabled={expenses.length === 0}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-muted px-3 py-1.5 text-xs font-medium text-ink disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>{tx('exportCsv')}</span>
                    </button>
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-line bg-surface-muted/70 p-3.5">
                    <div className="text-[11px] font-medium text-ink-subtle">{tx('totalSpent')}</div>
                    <div className="mt-1 font-display text-xl font-bold tabular-nums text-ink">
                      {formatCurrencyInr(totalSpent)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-line bg-surface-muted/70 p-3.5">
                    <div className="text-[11px] font-medium text-ink-subtle">{tx('membersLabel')}</div>
                    <div className="mt-1 font-display text-xl font-bold tabular-nums text-ink">
                      {formatNumber(members.length)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-line bg-surface-muted/70 p-3.5">
                    <div className="text-[11px] font-medium text-ink-subtle">{td('Per person avg')}</div>
                    <div className="mt-1 font-display text-xl font-bold tabular-nums text-ink">
                      {formatCurrencyInr(Math.round(totalSpent / Math.max(1, members.length)))}
                    </div>
                  </div>
                </div>
              </section>

              {/* Add Shared Expense */}
              <section className="rounded-2xl border border-line bg-surface p-5">
                <div className="flex items-center gap-2">
                  <Receipt className="h-4 w-4 text-accent-text" />
                  <h3 className="font-display text-base font-semibold text-ink">{tx('addExpense')}</h3>
                </div>
                <form onSubmit={handleAddExpense} className="mt-3 space-y-3">
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                    <input
                      type="text"
                      value={expTitle}
                      onChange={(e) => setExpTitle(e.target.value)}
                      placeholder={td('Expense title (e.g., Resort stay)')}
                      className="h-9 rounded-lg border border-line bg-canvas px-3 text-xs text-ink sm:col-span-2"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={expAmount}
                      onChange={(e) => setExpAmount(e.target.value)}
                      placeholder={td('Amount (₹)')}
                      className="h-9 rounded-lg border border-line bg-canvas px-3 text-xs text-ink tabular-nums"
                    />
                    <select
                      value={expCategory}
                      onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                      className="h-9 rounded-lg border border-line bg-canvas px-2 text-xs text-ink"
                    >
                      {EXPENSE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>{td(c)}</option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <select
                      value={expPaidBy}
                      onChange={(e) => setExpPaidBy(e.target.value)}
                      className="h-9 rounded-lg border border-line bg-canvas px-2.5 text-xs text-ink"
                      aria-label={tx('paidBy')}
                    >
                      {members.map((m) => (
                        <option key={m.userId} value={m.userId}>
                          {tx('paidBy')}: {m.displayName}
                        </option>
                      ))}
                    </select>
                    <div className="grid grid-cols-3 rounded-lg border border-line bg-surface-muted p-0.5 text-[11px] font-medium">
                      {(['equal', 'custom', 'percentage'] as ExpenseSplitMode[]).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setExpSplitMode(mode)}
                          className={`rounded-md py-1.5 transition-colors ${
                            expSplitMode === mode
                              ? 'bg-surface text-ink shadow-sm'
                              : 'text-ink-muted hover:text-ink'
                          }`}
                        >
                          {mode === 'equal'
                            ? tx('splitEqual')
                            : mode === 'custom'
                              ? tx('splitCustom')
                              : tx('splitPercentage')}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {members.map((m) => {
                      const active = expParticipants.includes(m.userId);
                      return (
                        <div key={m.userId} className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => toggleParticipant(m.userId)}
                            className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                              active
                                ? 'border-accent bg-accent-soft text-accent-text'
                                : 'border-line bg-canvas text-ink-subtle'
                            }`}
                          >
                            {m.displayName}
                          </button>
                          {active && expSplitMode !== 'equal' && (
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder={expSplitMode === 'percentage' ? '%' : '₹'}
                              value={expCustomValues[m.userId] ?? ''}
                              onChange={(e) =>
                                setExpCustomValues((prev) => ({
                                  ...prev,
                                  [m.userId]: e.target.value,
                                }))
                              }
                              className="h-7 w-16 rounded border border-line bg-canvas px-1.5 text-[11px] tabular-nums text-ink"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-4 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-60"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{tx('addExpense')}</span>
                  </button>
                </form>
              </section>

              {/* Balances & Settlements */}
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <section className="rounded-2xl border border-line bg-surface p-5">
                  <h3 className="font-display text-base font-semibold text-ink">{tx('balancesLabel')}</h3>
                  <ul className="mt-3 divide-y divide-line">
                    {balances.map((b) => (
                      <li key={b.userId} className="flex items-center justify-between py-2.5 text-xs">
                        <div>
                          <div className="font-semibold text-ink">{b.displayName}</div>
                          <div className="text-[11px] text-ink-subtle tabular-nums">
                            {td('Paid')} {formatCurrencyInr(b.paid)} · {td('Share')} {formatCurrencyInr(b.owed)}
                          </div>
                        </div>
                        <span
                          className={`font-mono font-semibold tabular-nums ${
                            b.net > 0.01
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : b.net < -0.01
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-ink-subtle'
                          }`}
                        >
                          {b.net > 0.01
                            ? `+${formatCurrencyInr(b.net)}`
                            : b.net < -0.01
                              ? `-${formatCurrencyInr(Math.abs(b.net))}`
                              : formatCurrencyInr(0)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>

                <section className="rounded-2xl border border-line bg-surface p-5">
                  <h3 className="font-display text-base font-semibold text-ink">{tx('settlementsLabel')}</h3>
                  {settlements.length === 0 ? (
                    <p className="mt-3 text-xs text-ink-muted">{tx('allSettled')}</p>
                  ) : (
                    <ul className="mt-3 space-y-2.5">
                      {settlements.map((s, idx) => (
                        <li
                          key={`${s.fromUserId}-${s.toUserId}-${idx}`}
                          className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-muted/70 px-3 py-2.5 text-xs"
                        >
                          <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                            <span>{s.fromName}</span>
                            <ArrowRight className="h-3.5 w-3.5 text-ink-subtle rtl:rotate-180" />
                            <span>{s.toName}</span>
                          </span>
                          <span className="font-mono font-bold tabular-nums text-accent-text">
                            {formatCurrencyInr(s.amount)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>

              {/* Expense Log & Category Breakdown */}
              <section className="rounded-2xl border border-line bg-surface p-5">
                <h3 className="font-display text-base font-semibold text-ink">{tx('expensesLabel')}</h3>
                {categoryBreakdown.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {categoryBreakdown.map((c) => (
                      <span
                        key={c.category}
                        className="rounded-lg border border-line bg-surface-muted px-2.5 py-1 text-[11px] font-medium text-ink-muted tabular-nums"
                      >
                        {td(c.category)}: {formatCurrencyInr(c.total)} ({formatNumber(c.percent)}%)
                      </span>
                    ))}
                  </div>
                )}
                {expenses.length === 0 ? (
                  <p className="mt-4 text-xs text-ink-muted">{tx('noExpensesYet')}</p>
                ) : (
                  <ul className="mt-4 divide-y divide-line">
                    {expenses.map((e) => (
                      <li key={e.id} className="flex items-center justify-between gap-3 py-3 text-xs">
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-semibold text-ink">{e.title}</div>
                          <div className="mt-0.5 text-[11px] text-ink-subtle">
                            {td(e.category)} · {tx('paidBy')} {memberNames[e.paidByUserId] ?? td('Member')} · {td(e.splitMode === 'equal' ? 'Equal' : e.splitMode === 'custom' ? 'Custom' : 'Percentage')}
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono font-semibold tabular-nums text-ink">
                            {formatCurrencyInr(e.amount)}
                          </span>
                          {user && (activeTrip.organizerId === user.uid || e.createdBy === user.uid || isAdmin) && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteExpense(e.id)}
                              aria-label={`${td('Delete')} ${e.title}`}
                              className="text-ink-subtle hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
