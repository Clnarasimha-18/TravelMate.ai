import { Link } from 'react-router-dom';
import { Shield } from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';

export function PrivacyPolicyPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="rounded-2xl border border-line bg-surface p-6 sm:p-10">
        <div className="flex items-center gap-2 text-xs font-medium text-gold">
          <Shield className="h-4 w-4" aria-hidden="true" />
          <span>{APP_CONFIG.brandName}</span>
        </div>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
          Privacy Policy
        </h1>
        <p className="mt-2 text-xs text-ink-subtle">Last updated: December 26, 2026</p>

        <div className="mt-8 space-y-6 text-sm leading-7 text-ink-muted">
          <section>
            <h2 className="font-display text-lg font-semibold text-ink">1. Information We Collect</h2>
            <p className="mt-2">
              When you sign in to {APP_CONFIG.brandName} using Google Sign-In or email and password,
              we receive basic account details from Firebase Authentication: your display name,
              email address, profile photo URL (if provided), and unique account ID. We also store
              travel content you choose to save, such as favourite destinations, itineraries,
              multi-stop journeys, trip preferences, group polls, and missing-place suggestions.
            </p>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-ink">2. How We Use Your Information</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>Authenticate your account and protect access to your saved trips and profile.</li>
              <li>Sync your favourites, journeys, and preferences across sessions via Supabase Postgres.</li>
              <li>Generate custom itineraries and travel suggestions when you use AI planning features.</li>
              <li>Review and publish community place suggestions submitted voluntarily by users.</li>
            </ul>
            <p className="mt-2">We do not sell your personal information or use it for third-party advertising.</p>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-ink">3. Third-Party Services</h2>
            <p className="mt-2">
              {APP_CONFIG.brandName} relies on trusted services to deliver core features:
            </p>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li><strong>Firebase Authentication (Google):</strong> Secure sign-in and account verification.</li>
              <li><strong>Supabase Postgres:</strong> Access-controlled cloud storage for user trips and catalog data.</li>
              <li><strong>OpenStreetMap &amp; Photon:</strong> Interactive maps and public attraction coordinate lookups.</li>
              <li><strong>Open-Meteo:</strong> Weather forecasts based on destination coordinates.</li>
              <li><strong>Google Gemini API:</strong> Optional AI itinerary and travel tips generated from your prompts.</li>
            </ul>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-ink">4. Local Browser Storage</h2>
            <p className="mt-2">
              Certain preferences such as theme, language, cached attraction coordinates, uploaded
              profile avatar previews, and optional contact details edited in your profile are stored
              locally in your browser&apos;s storage for a faster experience.
            </p>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-ink">5. Security &amp; Data Access</h2>
            <p className="mt-2">
              Account data is protected using verified Firebase authentication tokens and row-level
              security rules in Supabase so each user can access only their own private records.
              Administrative tools are strictly restricted to the authorized website owner.
            </p>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-ink">6. Your Choices &amp; Contact</h2>
            <p className="mt-2">
              You may edit your profile details, delete saved trips, or sign out at any time from your
              dashboard. To request deletion of your account data or ask privacy questions, contact us
              at{' '}
              <a
                href={`mailto:${APP_CONFIG.contactEmail}`}
                className="font-medium text-accent-text hover:underline"
              >
                {APP_CONFIG.contactEmail}
              </a>
              .
            </p>
          </section>
        </div>

        <div className="mt-10 flex flex-wrap gap-3 border-t border-line pt-6 text-sm">
          <Link to="/" className="font-medium text-accent-text hover:underline">
            Back to Home
          </Link>
          <span className="text-ink-subtle" aria-hidden="true">·</span>
          <Link to="/terms" className="font-medium text-ink-muted hover:text-ink hover:underline">
            Terms of Service
          </Link>
        </div>
      </div>
    </div>
  );
}
