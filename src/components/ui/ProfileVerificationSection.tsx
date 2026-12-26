import { useEffect, useRef, useState } from 'react';
import {
  linkWithPhoneNumber,
  RecaptchaVerifier,
  type ConfirmationResult,
} from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Mail,
  Phone,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { auth } from '../../lib/firebase';
import { useAppState } from '../../modules/auth/AuthContext';
import { useLanguage } from '../../modules/i18n/LanguageContext';

interface ProfileVerificationSectionProps {
  phoneValue: string;
  onPhoneChange: (next: string) => void;
  onNotice: (msg: string) => void;
}

function mapPhoneError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Phone verification is not enabled yet in Firebase Console (Authentication → Sign-in method → Phone).';
    case 'auth/billing-not-enabled':
      return 'Live SMS OTP requires Firebase Blaze billing (or add test phone numbers in Firebase Console for free testing).';
    case 'auth/invalid-phone-number':
      return 'Enter a valid phone number including country code (e.g. +919876543210).';
    case 'auth/too-many-requests':
      return 'Too many OTP attempts. Please wait a bit before trying again.';
    case 'auth/invalid-verification-code':
      return 'Incorrect 6-digit OTP code. Please check and try again.';
    case 'auth/code-expired':
      return 'This OTP has expired. Please request a new code.';
    case 'auth/credential-already-in-use':
    case 'auth/phone-number-already-exists':
      return 'This phone number is already linked to another account.';
    case 'auth/provider-already-linked':
      return 'A phone number is already verified on this account.';
    default:
      return err instanceof Error ? err.message : 'Unable to complete phone verification right now.';
  }
}

export function ProfileVerificationSection({
  phoneValue,
  onPhoneChange,
  onNotice,
}: ProfileVerificationSectionProps) {
  const { user, profile, resendVerificationEmail, reloadUserSession } = useAppState();
  const { td } = useLanguage();

  const [emailBusy, setEmailBusy] = useState(false);
  const [refreshBusy, setRefreshBusy] = useState(false);
  const [emailMsg, setEmailMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [phoneBusy, setPhoneBusy] = useState(false);
  const [otpInput, setOtpInput] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [phoneMsg, setPhoneMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);
  const recaptchaContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return () => {
      try {
        recaptchaRef.current?.clear();
      } catch {
        // ignore cleanup error
      }
      recaptchaRef.current = null;
    };
  }, []);

  if (!user) return null;

  const isEmailVerified = Boolean(user.emailVerified);
  const verifiedPhone = auth.currentUser?.phoneNumber || (profile.phoneVerified ? profile.phone : '');
  const isPhoneVerified = Boolean(verifiedPhone);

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

  const handleSendOtp = async () => {
    if (!auth.currentUser) return;
    setPhoneMsg(null);
    const cleanPhone = phoneValue.replace(/\s+/g, '');
    if (!/^\+[1-9]\d{7,14}$/.test(cleanPhone)) {
      setPhoneMsg({
        type: 'err',
        text: td('Enter phone number with country code, e.g. +919876543210.'),
      });
      return;
    }

    setPhoneBusy(true);
    try {
      if (!recaptchaRef.current && recaptchaContainerRef.current) {
        recaptchaRef.current = new RecaptchaVerifier(auth, recaptchaContainerRef.current, {
          size: 'invisible',
        });
      }
      if (!recaptchaRef.current) {
        throw new Error('Could not initialize security check.');
      }
      const result = await linkWithPhoneNumber(auth.currentUser, cleanPhone, recaptchaRef.current);
      setConfirmation(result);
      setOtpInput('');
      setPhoneMsg({ type: 'ok', text: `${td('OTP sent to')} ${cleanPhone}.` });
    } catch (err) {
      try {
        recaptchaRef.current?.clear();
      } catch {
        // ignore
      }
      recaptchaRef.current = null;
      setPhoneMsg({ type: 'err', text: td(mapPhoneError(err)) });
    } finally {
      setPhoneBusy(false);
    }
  };

  const handleConfirmOtp = async () => {
    if (!confirmation) return;
    const code = otpInput.trim();
    if (!/^\d{6}$/.test(code)) {
      setPhoneMsg({ type: 'err', text: td('Enter the 6-digit OTP code.') });
      return;
    }
    setPhoneBusy(true);
    setPhoneMsg(null);
    try {
      await confirmation.confirm(code);
      await reloadUserSession();
      setConfirmation(null);
      setOtpInput('');
      setPhoneMsg({ type: 'ok', text: td('Phone number verified and linked to your account!') });
      onNotice(td('Phone number verified.'));
    } catch (err) {
      setPhoneMsg({ type: 'err', text: td(mapPhoneError(err)) });
    } finally {
      setPhoneBusy(false);
    }
  };

  return (
    <div className="space-y-4 rounded-xl border border-line bg-canvas/60 p-4">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-accent-text" />
        <h3 className="font-display text-sm font-semibold text-ink">
          {td('Email & Phone Verification')}
        </h3>
      </div>

      {/* Email Verification */}
      <div className="space-y-2.5 rounded-lg border border-line bg-surface p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Mail className="h-4 w-4 shrink-0 text-ink-subtle" />
            <span className="truncate text-xs font-medium text-ink">{user.email || td('No email')}</span>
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

      {/* Phone Number & OTP Verification */}
      <div className="space-y-2.5 rounded-lg border border-line bg-surface p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Phone className="h-4 w-4 shrink-0 text-ink-subtle" />
            <span className="text-xs font-medium text-ink">{td('Phone number')}</span>
          </div>
          {isPhoneVerified ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-3 w-3" />
              {td('Verified')}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2.5 py-0.5 text-[11px] font-medium text-ink-muted">
              {td('Not verified')}
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            type="tel"
            value={isPhoneVerified ? verifiedPhone ?? phoneValue : phoneValue}
            onChange={(e) => onPhoneChange(e.target.value)}
            disabled={isPhoneVerified || phoneBusy}
            placeholder="+919876543210"
            className="h-9 min-w-[180px] flex-1 rounded-lg border border-line bg-surface-muted px-3 text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:bg-surface focus:outline-none disabled:opacity-75"
          />
          {!isPhoneVerified && (
            <button
              type="button"
              disabled={phoneBusy}
              onClick={() => void handleSendOtp()}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-60"
            >
              {phoneBusy && <Loader2 className="h-3 w-3 animate-spin" />}
              <span>{confirmation ? td('Resend OTP') : td('Verify via OTP')}</span>
            </button>
          )}
        </div>

        {confirmation && !isPhoneVerified && (
          <div className="flex flex-wrap gap-2 pt-1">
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={otpInput}
              onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder={td('Enter 6-digit OTP')}
              className="h-9 w-40 rounded-lg border border-line bg-surface-muted px-3 font-mono text-xs tracking-widest text-ink focus:border-accent focus:bg-surface focus:outline-none"
            />
            <button
              type="button"
              disabled={phoneBusy}
              onClick={() => void handleConfirmOtp()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              {phoneBusy && <Loader2 className="h-3 w-3 animate-spin" />}
              <span>{td('Confirm OTP')}</span>
            </button>
          </div>
        )}

        {phoneMsg && (
          <p
            className={`text-xs ${
              phoneMsg.type === 'ok'
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-amber-700 dark:text-amber-300'
            }`}
          >
            {phoneMsg.text}
          </p>
        )}

        <div ref={recaptchaContainerRef} />
      </div>
    </div>
  );
}
