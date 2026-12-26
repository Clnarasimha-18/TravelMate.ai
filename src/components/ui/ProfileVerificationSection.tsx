import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Loader2,
  Mail,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useAppState } from '../../modules/auth/AuthContext';
import { useLanguage } from '../../modules/i18n/LanguageContext';

interface ProfileVerificationSectionProps {
  onNotice: (msg: string) => void;
}

export function ProfileVerificationSection({ onNotice }: ProfileVerificationSectionProps) {
  const { user, profile, updateProfile, resendVerificationEmail, reloadUserSession } = useAppState();
  const { td } = useLanguage();

  // Email verification state (primary login email)
  const [emailBusy, setEmailBusy] = useState(false);
  const [refreshBusy, setRefreshBusy] = useState(false);
  const [emailMsg, setEmailMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Saved Phone Number (Add / Edit / Delete — no OTP verification)
  const savedPhone = (profile.phone ?? '').trim();
  const [editingPhone, setEditingPhone] = useState(false);
  const [phoneDraft, setPhoneDraft] = useState(savedPhone);
  const [phoneError, setPhoneError] = useState<string | null>(null);

  // Saved Contact Gmail / Email (Add / Edit / Delete)
  const savedContactEmail = (profile.contactEmail ?? '').trim();
  const [editingGmail, setEditingGmail] = useState(false);
  const [gmailDraft, setGmailDraft] = useState(savedContactEmail);
  const [gmailError, setGmailError] = useState<string | null>(null);

  useEffect(() => {
    setPhoneDraft(savedPhone);
  }, [savedPhone]);

  useEffect(() => {
    setGmailDraft(savedContactEmail);
  }, [savedContactEmail]);

  if (!user) return null;

  const isEmailVerified = Boolean(user.emailVerified);

  const handleSendEmailVerification = async () => {
    setEmailBusy(true);
    setEmailMsg(null);
    const ok = await resendVerificationEmail();
    setEmailBusy(false);
    setEmailMsg(
      ok
        ? { type: 'ok', text: td('Verification email sent! Open the link in your inbox (check Spam too), then click Refresh Status.') }
        : { type: 'err', text: td('Could not send verification email right now. Please wait a minute and try again.') },
    );
  };

  const handleRefreshVerification = async () => {
    setRefreshBusy(true);
    setEmailMsg(null);
    const status = await reloadUserSession();
    setRefreshBusy(false);
    if (status.emailVerified) {
      setEmailMsg({ type: 'ok', text: td('Your email is verified! Cloud syncing is now active.') });
      onNotice(td('Email verification confirmed.'));
    } else {
      setEmailMsg({ type: 'err', text: td('Not verified yet. Please click the link inside the email first, then refresh again.') });
    }
  };

  const handleSavePhone = () => {
    const clean = phoneDraft.trim();
    if (!clean) {
      setPhoneError(td('Please enter a phone number.'));
      return;
    }
    if (!/^[+\d\s\-()]{7,20}$/.test(clean)) {
      setPhoneError(td('Enter a valid phone number (7–20 digits, optional + country code).'));
      return;
    }
    setPhoneError(null);
    updateProfile({ phone: clean });
    setEditingPhone(false);
    onNotice(savedPhone ? td('Phone number updated.') : td('Phone number added.'));
  };

  const handleDeletePhone = () => {
    updateProfile({ phone: '' });
    setPhoneDraft('');
    setEditingPhone(false);
    setPhoneError(null);
    onNotice(td('Phone number removed.'));
  };

  const handleSaveGmail = () => {
    const clean = gmailDraft.trim().toLowerCase();
    if (!clean) {
      setGmailError(td('Please enter a Gmail or email address.'));
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      setGmailError(td('Enter a valid email address (e.g. name@gmail.com).'));
      return;
    }
    setGmailError(null);
    updateProfile({ contactEmail: clean });
    setEditingGmail(false);
    onNotice(savedContactEmail ? td('Gmail address updated.') : td('Gmail address added.'));
  };

  const handleDeleteGmail = () => {
    updateProfile({ contactEmail: '' });
    setGmailDraft('');
    setEditingGmail(false);
    setGmailError(null);
    onNotice(td('Gmail address removed.'));
  };

  return (
    <div className="space-y-4 rounded-xl border border-line bg-canvas/60 p-4">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-accent-text" />
        <h3 className="font-display text-sm font-semibold text-ink">
          {td('Email, Gmail & Phone Details')}
        </h3>
      </div>

      {/* Primary Account Email & Verification */}
      <div className="space-y-2.5 rounded-lg border border-line bg-surface p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Mail className="h-4 w-4 shrink-0 text-ink-subtle" />
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-ink-subtle">{td('Account login email')}</p>
              <p className="truncate text-xs font-medium text-ink">{user.email || td('No email')}</p>
            </div>
          </div>
          {isEmailVerified ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-3 w-3" />
              {td('Verified')}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
              <AlertCircle className="h-3 w-3" />
              {td('Not verified')}
            </span>
          )}
        </div>

        {!isEmailVerified && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={emailBusy}
              onClick={() => void handleSendEmailVerification()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-60"
            >
              {emailBusy && <Loader2 className="h-3 w-3 animate-spin" />}
              <span>{td('Send verification email')}</span>
            </button>
            <button
              type="button"
              disabled={refreshBusy}
              onClick={() => void handleRefreshVerification()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-muted px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface disabled:opacity-60"
            >
              <RefreshCw className={`h-3 w-3 ${refreshBusy ? 'animate-spin' : ''}`} />
              <span>{td("I've verified — refresh status")}</span>
            </button>
          </div>
        )}

        {emailMsg && (
          <p
            className={`text-xs ${
              emailMsg.type === 'ok'
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-rose-700 dark:text-rose-300'
            }`}
          >
            {emailMsg.text}
          </p>
        )}
      </div>

      {/* Contact Gmail (Add / Edit / Delete) */}
      <div className="space-y-2.5 rounded-lg border border-line bg-surface p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Mail className="h-4 w-4 shrink-0 text-ink-subtle" />
            <span className="text-xs font-medium text-ink">{td('Contact Gmail')}</span>
          </div>
          {!savedContactEmail && !editingGmail && (
            <button
              type="button"
              onClick={() => {
                setGmailDraft('');
                setGmailError(null);
                setEditingGmail(true);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-xs font-medium text-white hover:bg-accent-hover"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{td('Add Gmail')}</span>
            </button>
          )}
        </div>

        {editingGmail ? (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <input
                type="email"
                value={gmailDraft}
                onChange={(e) => setGmailDraft(e.target.value)}
                placeholder="name@gmail.com"
                className="h-9 min-w-[200px] flex-1 rounded-lg border border-line bg-surface-muted px-3 text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:bg-surface focus:outline-none"
              />
              <button
                type="button"
                onClick={handleSaveGmail}
                className="inline-flex h-9 items-center gap-1 rounded-lg bg-accent px-3 text-xs font-medium text-white hover:bg-accent-hover"
              >
                <Check className="h-3.5 w-3.5" />
                <span>{td('Save')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setGmailDraft(savedContactEmail);
                  setGmailError(null);
                  setEditingGmail(false);
                }}
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-line bg-surface-muted px-3 text-xs font-medium text-ink hover:bg-surface"
              >
                <X className="h-3.5 w-3.5" />
                <span>{td('Cancel')}</span>
              </button>
            </div>
            {gmailError && <p className="text-xs text-rose-700 dark:text-rose-300">{gmailError}</p>}
          </div>
        ) : savedContactEmail ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line/70 bg-canvas/50 px-3 py-2">
            <span className="truncate text-xs font-medium text-ink">{savedContactEmail}</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setGmailDraft(savedContactEmail);
                  setGmailError(null);
                  setEditingGmail(true);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-surface-muted"
              >
                <Pencil className="h-3 w-3" />
                <span>{td('Edit')}</span>
              </button>
              <button
                type="button"
                onClick={handleDeleteGmail}
                className="inline-flex items-center gap-1 rounded-md border border-rose-300/60 bg-rose-500/10 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-500/20 dark:text-rose-300"
              >
                <Trash2 className="h-3 w-3" />
                <span>{td('Delete')}</span>
              </button>
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-ink-subtle">{td('No contact Gmail added yet.')}</p>
        )}
      </div>

      {/* Phone Number (Add / Edit / Delete — no OTP verification) */}
      <div className="space-y-2.5 rounded-lg border border-line bg-surface p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Phone className="h-4 w-4 shrink-0 text-ink-subtle" />
            <span className="text-xs font-medium text-ink">{td('Phone number')}</span>
          </div>
          {!savedPhone && !editingPhone && (
            <button
              type="button"
              onClick={() => {
                setPhoneDraft('');
                setPhoneError(null);
                setEditingPhone(true);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-xs font-medium text-white hover:bg-accent-hover"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{td('Add number')}</span>
            </button>
          )}
        </div>

        {editingPhone ? (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <input
                type="tel"
                value={phoneDraft}
                onChange={(e) => setPhoneDraft(e.target.value)}
                placeholder="+91 98765 43210"
                className="h-9 min-w-[200px] flex-1 rounded-lg border border-line bg-surface-muted px-3 text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:bg-surface focus:outline-none"
              />
              <button
                type="button"
                onClick={handleSavePhone}
                className="inline-flex h-9 items-center gap-1 rounded-lg bg-accent px-3 text-xs font-medium text-white hover:bg-accent-hover"
              >
                <Check className="h-3.5 w-3.5" />
                <span>{td('Save')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPhoneDraft(savedPhone);
                  setPhoneError(null);
                  setEditingPhone(false);
                }}
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-line bg-surface-muted px-3 text-xs font-medium text-ink hover:bg-surface"
              >
                <X className="h-3.5 w-3.5" />
                <span>{td('Cancel')}</span>
              </button>
            </div>
            {phoneError && <p className="text-xs text-rose-700 dark:text-rose-300">{phoneError}</p>}
          </div>
        ) : savedPhone ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line/70 bg-canvas/50 px-3 py-2">
            <span className="font-mono text-xs font-medium text-ink tabular-nums">{savedPhone}</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setPhoneDraft(savedPhone);
                  setPhoneError(null);
                  setEditingPhone(true);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-surface-muted"
              >
                <Pencil className="h-3 w-3" />
                <span>{td('Edit')}</span>
              </button>
              <button
                type="button"
                onClick={handleDeletePhone}
                className="inline-flex items-center gap-1 rounded-md border border-rose-300/60 bg-rose-500/10 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-500/20 dark:text-rose-300"
              >
                <Trash2 className="h-3 w-3" />
                <span>{td('Delete')}</span>
              </button>
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-ink-subtle">{td('No phone number added yet.')}</p>
        )}
      </div>
    </div>
  );
}
