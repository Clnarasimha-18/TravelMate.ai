import { Link } from 'react-router-dom';
import { ArrowUpRight, Github, Mail, PlusCircle } from 'lucide-react';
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
            <div className="tm-creator-card mt-5 max-w-sm">
              <div className="tm-creator-card-inner p-3.5">
                <span className="tm-creator-shimmer" aria-hidden="true" />
                <div className="relative flex items-center gap-3">
                  <div
                    className="tm-creator-avatar flex h-11 w-11 shrink-0 items-center justify-center rounded-xl font-display text-sm font-bold tracking-wider text-[#f3efe6]"
                    aria-hidden="true"
                  >
                    CL
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-gold">
                      <span className="tm-creator-dot inline-block h-1.5 w-1.5 rounded-full bg-gold" aria-hidden="true" />
                      <span>{td('Created by')}</span>
                    </div>
                    <p className="tm-creator-name truncate font-display text-base font-bold tracking-tight">
                      {APP_CONFIG.developerName}
                    </p>
                  </div>
                </div>

                <div className="relative mt-3 flex flex-wrap items-center gap-2">
                  <a
                    href={`mailto:${APP_CONFIG.contactEmail}`}
                    className="group/pill inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface/80 px-2.5 py-1.5 text-[11px] font-medium text-ink-muted backdrop-blur-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-gold/60 hover:bg-gold-soft hover:text-ink"
                  >
                    <Mail className="h-3.5 w-3.5 shrink-0 text-gold transition-transform duration-200 group-hover/pill:scale-110" />
                    <span className="truncate">{APP_CONFIG.contactEmail}</span>
                  </a>
                  <a
                    href={APP_CONFIG.developerGithub}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group/pill inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface/80 px-2.5 py-1.5 text-[11px] font-medium text-ink-muted backdrop-blur-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/70 hover:bg-accent-soft hover:text-accent-text"
                  >
                    <Github className="h-3.5 w-3.5 shrink-0 transition-transform duration-200 group-hover/pill:scale-110" />
                    <span>GitHub</span>
                    <ArrowUpRight className="h-3 w-3 opacity-60 transition-transform duration-200 group-hover/pill:translate-x-0.5 group-hover/pill:-translate-y-0.5 group-hover/pill:opacity-100" />
                  </a>
                </div>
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
