import { Link } from 'react-router-dom';
import { Github, Mail, PlusCircle } from 'lucide-react';
import { APP_CONFIG } from '../../config/appConfig';
import { useLanguage } from '../../modules/i18n/LanguageContext';
import { useSuggestPlace } from '../../modules/suggestions/SuggestPlaceContext';
import { useAppState } from '../../modules/auth/AuthContext';
import { BrandLogoTrigger } from '../ui/BrandLogoTrigger';

export function Footer() {
  const { t, td } = useLanguage();
  const { openSuggestPlace } = useSuggestPlace();
  const { isAdmin } = useAppState();

  return (
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-4">
          <div className="md:col-span-2">
            <BrandLogoTrigger className="inline-flex items-center gap-4 font-display text-xl font-bold tracking-tight text-ink">
              <img
                src="/logo.png"
                alt="TravelMate AI logo"
                className="h-24 w-24 shrink-0 rounded-2xl bg-[#071018] object-cover shadow-md ring-1 ring-line"
              />
              <span>{APP_CONFIG.brandName}</span>
            </BrandLogoTrigger>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-ink-muted">
              {t('footerTagline')}
            </p>
            <div className="mt-5 space-y-1.5 text-xs text-ink-muted">
              <p className="font-medium text-ink">
                {td('Created by')} {APP_CONFIG.developerName}
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                <a
                  href={`mailto:${APP_CONFIG.contactEmail}`}
                  className="inline-flex items-center gap-1.5 text-ink-muted transition-colors hover:text-accent-text"
                >
                  <Mail className="h-3.5 w-3.5 shrink-0" />
                  <span>{APP_CONFIG.contactEmail}</span>
                </a>
                <a
                  href={APP_CONFIG.developerGithub}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-ink-muted transition-colors hover:text-accent-text"
                >
                  <Github className="h-3.5 w-3.5 shrink-0" />
                  <span>GitHub</span>
                </a>
              </div>
            </div>
          </div>

          <div>
            <h3 className="font-display text-sm font-semibold text-ink">{t('footerExplore')}</h3>
            <ul className="mt-3 space-y-2.5 text-sm text-ink-muted">
              <li><Link to="/explore" className="hover:text-ink">{t('footerAllDestinations')}</Link></li>
              <li><Link to="/journey" className="hover:text-ink">{t('footerPlanJourney')}</Link></li>
              <li><Link to="/map" className="hover:text-ink">{t('footerMapExplorer')}</Link></li>
              <li><Link to="/explore?hidden=true" className="hover:text-ink">{t('footerHiddenGems')}</Link></li>
              <li>
                <button
                  type="button"
                  data-testid="footer-suggest-place-btn"
                  onClick={() => openSuggestPlace()}
                  className="inline-flex items-center gap-1.5 font-medium text-accent-text hover:underline"
                >
                  <PlusCircle className="h-3.5 w-3.5" />
                  <span>{td('Suggest a Missing Place')}</span>
                </button>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-display text-sm font-semibold text-ink">{t('footerPlatform')}</h3>
            <ul className="mt-3 space-y-2.5 text-sm text-ink-muted">
              <li><Link to="/planner" className="hover:text-ink">{t('footerAiPlanner')}</Link></li>
              <li><Link to="/dashboard?tab=journeys" className="hover:text-ink">{t('footerMyJourneys')}</Link></li>
              <li><Link to="/privacy" className="hover:text-ink">{td('Privacy Policy')}</Link></li>
              <li><Link to="/terms" className="hover:text-ink">{td('Terms of Service')}</Link></li>
              {isAdmin && (
                <li><Link to="/admin" className="hover:text-ink">{t('footerAdmin')}</Link></li>
              )}
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-2 border-t border-line pt-6 text-xs text-ink-subtle sm:flex-row sm:items-center sm:justify-between">
          <p>{t('footerDisclaimer', { brand: APP_CONFIG.brandName })}</p>
          <p>{t('footerStorage')}</p>
        </div>
      </div>
    </footer>
  );
}
