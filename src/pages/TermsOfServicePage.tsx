import { Link } from 'react-router-dom';
import { FileText } from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';

export function TermsOfServicePage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="rounded-2xl border border-line bg-surface p-6 sm:p-10">
        <div className="flex items-center gap-2 text-xs font-medium text-gold">
          <FileText className="h-4 w-4" aria-hidden="true" />
          <span>{APP_CONFIG.brandName}</span>
        </div>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
          Terms of Service
        </h1>
        <p className="mt-2 text-xs text-ink-subtle">Last updated: December 26, 2026</p>

        <div className="mt-8 space-y-6 text-sm leading-7 text-ink-muted">
          <section>
            <h2 className="font-display text-lg font-semibold text-ink">1. Acceptance of Terms</h2>
            <p className="mt-2">
              By accessing or using {APP_CONFIG.brandName}, you agree to these Terms of Service and
              our{' '}
              <Link to="/privacy" className="font-medium text-accent-text hover:underline">
                Privacy Policy
              </Link>
              . If you do not agree, please discontinue use of the service.
            </p>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-ink">2. Accounts &amp; Acceptable Use</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>You are responsible for keeping your sign-in credentials secure.</li>
              <li>Do not submit harmful, unlawful, misleading, or copyrighted content without permission.</li>
              <li>Do not attempt to access restricted administrative routes, bypass security rules, or disrupt the service.</li>
            </ul>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-ink">3. Travel Information Disclaimer</h2>
            <p className="mt-2">
              Destination details, weather forecasts, approximate map pins, route estimates, and
              AI-generated itineraries are provided for planning convenience only. Opening hours,
              permits, entry fees, road conditions, and safety advisories can change at any time —
              always confirm directly with official local authorities before travelling.
            </p>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-ink">4. Community Suggestions</h2>
            <p className="mt-2">
              Missing-place suggestions you submit may be reviewed, edited, approved, or rejected by
              the website owner before appearing in the public destination catalog.
            </p>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-ink">5. Availability &amp; Changes</h2>
            <p className="mt-2">
              {APP_CONFIG.brandName} is provided on an &ldquo;as is&rdquo; basis without warranties of
              uninterrupted availability. Features or these terms may be updated periodically.
            </p>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-ink">6. Contact</h2>
            <p className="mt-2">
              For questions about these terms, contact{' '}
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
          <Link to="/privacy" className="font-medium text-ink-muted hover:text-ink hover:underline">
            Privacy Policy
          </Link>
        </div>
      </div>
    </div>
  );
}
