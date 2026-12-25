import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Search, Compass, Map, Route, Maximize2, X, LogIn, UserPlus, PlusCircle } from 'lucide-react';
import { DESTINATION_CATEGORIES, TRAVEL_COLLECTIONS } from '../config/appConfig';
import { useAppState } from '../modules/auth/AuthContext';
import { DestinationCard } from '../components/ui/DestinationCard';
import { DestinationMedia } from '../components/ui/DestinationMedia';
import { SectionHeading } from '../components/ui/SectionHeading';
import { TopLeftBackButton } from '../components/layout/TopBackBar';
import { useLanguage } from '../modules/i18n/LanguageContext';
import { useSuggestPlace } from '../modules/suggestions/SuggestPlaceContext';

const HERO_IMAGE = '/src/assets/images/dest_srisailam_hd_1798008334275.jpg';
const SHOWCASE_IDS = ['tirumala-temple', 'taj-mahal', 'charminar', 'baga-beach', 'hampi', 'munnar'];

export function HomePage() {
  const { destinations, user, openAuthModal } = useAppState();
  const { t, tx, td, translateCategoryShort, translateRegion, translateType } = useLanguage();
  const { openSuggestPlace } = useSuggestPlace();
  const navigate = useNavigate();
  const [heroQuery, setHeroQuery] = useState('');
  const [activeShowcaseId, setActiveShowcaseId] = useState('tirumala-temple');
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const featured = destinations.filter((d) => d.isFeatured).slice(0, 6);
  const trending = destinations.filter((d) => d.isTrending).slice(0, 4);
  const hiddenGems = destinations.filter((d) => d.isHiddenGem).slice(0, 4);
  const statesCount = useMemo(
    () => new Set(destinations.map((d) => d.state)).size,
    [destinations],
  );

  const showcaseCandidates = SHOWCASE_IDS.map((id) =>
    destinations.find((d) => d.id === id),
  ).filter((d): d is NonNullable<typeof d> => Boolean(d));
  const activeShowcase =
    showcaseCandidates.find((d) => d.id === activeShowcaseId) ??
    showcaseCandidates[0] ??
    destinations[0];

  const regions = [
    { name: 'South India', note: 'Andhra Pradesh, Telangana, Tamil Nadu, Karnataka, Kerala & Puducherry' },
    { name: 'West India', note: 'Goa beaches, Rajasthan palaces, Gujarat & Maharashtra heritage' },
    { name: 'North India', note: 'Agra monuments, Himalayan passes, Punjab, Delhi & Ladakh' },
    { name: 'Northeast India', note: 'All Seven Sisters, Sikkim valleys & living root bridges' },
  ].map((r) => ({
    ...r,
    count: destinations.filter((d) => d.region === r.name).length,
  }));

  const handleHeroSearch = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = heroQuery.trim();
    const target = trimmed ? `/explore?q=${encodeURIComponent(trimmed)}` : '/explore';
    if (!user) {
      openAuthModal('login', {
        reason: tx('loginRequiredMsg'),
        redirectTo: target,
      });
      return;
    }
    navigate(target);
  };

  return (
    <div className="bg-canvas text-ink">
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-[#0e1512]">
        <img
          src={HERO_IMAGE}
          alt="Sunrise aerial photograph of Srisailam temple above the misty Nallamala hills and Krishna River gorge"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover object-center opacity-70"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#0e1512]/90 via-[#0e1512]/50 to-[#0e1512]/35"
          aria-hidden="true"
        />

        <div className="relative mx-auto max-w-7xl px-4 pt-6 pb-20 sm:px-6 sm:pt-7 sm:pb-28 lg:px-8">
          <div className="mb-10 flex flex-wrap items-center justify-between gap-3 sm:mb-14">
            <TopLeftBackButton variant="hero" />
            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                data-testid="home-suggest-place-btn"
                onClick={() => openSuggestPlace()}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/30 bg-[#0e1512]/50 px-3.5 py-2 text-sm font-medium text-white backdrop-blur-md transition-colors hover:border-[#D4AF6A] hover:bg-[#0e1512]/75"
              >
                <PlusCircle className="h-4 w-4 shrink-0 text-[#D4AF6A]" />
                <span>{td('Suggest a Missing Place')}</span>
              </button>
              {!user && (
                <div className="flex items-center gap-2.5" data-testid="home-auth-actions">
                  <button
                    type="button"
                    onClick={() => openAuthModal('login')}
                    data-testid="home-login-btn"
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/30 bg-[#0e1512]/50 px-4 py-2 text-sm font-medium text-white backdrop-blur-md transition-colors hover:border-[#D4AF6A] hover:bg-[#0e1512]/75"
                  >
                    <LogIn className="h-4 w-4 shrink-0" />
                    <span>{tx('logIn')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openAuthModal('signup')}
                    data-testid="home-signup-btn"
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#C5A059] px-4 py-2 text-sm font-semibold text-[#15241D] transition-colors hover:bg-[#D4AF6A]"
                  >
                    <UserPlus className="h-4 w-4 shrink-0" />
                    <span>{tx('signUp')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
          <div className="max-w-3xl">
            <h1 className="font-display text-4xl font-semibold tracking-tight text-white sm:text-5xl lg:text-[3.5rem] lg:leading-[1.08] [text-wrap:balance]">
              {t('heroTitle')}
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-200 sm:text-lg">
              {t('heroSubtitle')}
            </p>

            {/* Primary Search Bar */}
            <form
              onSubmit={handleHeroSearch}
              className="mt-8 flex flex-col gap-2 rounded-xl border border-white/10 bg-surface p-2 shadow-xl sm:flex-row sm:items-center"
              role="search"
              aria-label="Search destinations"
            >
              <div className="relative flex flex-1 items-center">
                <Search className="pointer-events-none absolute start-3 h-5 w-5 text-ink-subtle" />
                <input
                  type="text"
                  value={heroQuery}
                  onChange={(e) => setHeroQuery(e.target.value)}
                  placeholder={t('heroSearchPlaceholder')}
                  aria-label="Destination search query"
                  className="h-12 w-full rounded-lg bg-transparent pe-4 ps-10 text-sm text-ink placeholder:text-ink-subtle focus:outline-none sm:text-base"
                />
              </div>
              <button
                type="submit"
                className="h-12 shrink-0 whitespace-nowrap rounded-lg bg-accent px-6 text-sm font-medium text-white transition-colors hover:bg-accent-hover"
              >
                {t('heroExploreBtn')}
              </button>
            </form>

            {/* Quiet text metadata strip & Journey CTA */}
            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-medium text-slate-200">
              <span className="tabular-nums">{t('destinationsIndexed', { count: destinations.length })}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{t('statesCovered', { count: statesCount })}</span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <Link
                to="/journey"
                className="inline-flex items-center gap-1 text-[#D4AF6A] hover:text-[#E5C98E] hover:underline"
              >
                <Route className="h-3.5 w-3.5" />
                <span>{t('planMultiStop')}</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Popular Categories */}
      <section className="border-b border-line bg-surface">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-2">
            {DESTINATION_CATEGORIES.slice(0, 10).map((cat) => (
              <Link
                key={cat.id}
                to={`/explore?category=${cat.id}`}
                className="shrink-0 whitespace-nowrap rounded-lg border border-line bg-surface-muted px-3.5 py-2 text-xs font-medium text-ink-muted transition-colors hover:border-accent-text hover:bg-accent-soft hover:text-accent-text"
              >
                {translateCategoryShort(cat.id, cat.shortLabel)}
              </Link>
            ))}
            <Link
              to="/explore"
              className="shrink-0 whitespace-nowrap px-2 py-2 text-xs font-medium text-accent-text hover:underline"
            >
              {t('viewAllCategories')}
            </Link>
          </div>
        </div>
      </section>

      {/* Explore India Regions */}
      <section className="border-b border-line">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <SectionHeading
            title={t('exploreByRegionTitle')}
            description={t('exploreByRegionDesc')}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {regions.map((region) => (
              <Link
                key={region.name}
                to={`/explore?region=${encodeURIComponent(region.name)}`}
                className="group flex flex-col justify-between rounded-xl border border-line bg-surface p-5 transition-colors hover:border-accent hover:bg-surface-muted"
              >
                <div>
                  <div className="font-mono text-xs text-ink-subtle tabular-nums">
                    {region.count} {region.count === 1 ? t('placeSingular') : t('placePlural')}
                  </div>
                  <h3 className="mt-2 font-display text-lg font-semibold text-ink group-hover:text-accent">
                    {translateRegion(region.name)}
                  </h3>
                  <p className="mt-1.5 text-sm text-ink-muted">{td(region.note)}</p>
                </div>
                <span className="mt-5 inline-flex items-center gap-1 text-xs font-medium text-accent">
                  {t('exploreRegion')} <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Featured Destinations */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <SectionHeading
          title={t('featuredTitle')}
          description={t('featuredDesc')}
          action={
            <Link
              to="/explore"
              className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-medium text-accent-text hover:underline"
            >
              <span>{t('browseAllPlaces', { count: destinations.length })}</span>
              <ArrowRight className="h-4 w-4 rtl:rotate-180" />
            </Link>
          }
        />
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {featured.map((dest) => (
            <DestinationCard key={dest.id} destination={dest} />
          ))}
        </div>
      </section>

      {/* Signature HD Photo Gallery Showcase */}
      {activeShowcase && (
        <section className="border-y border-line bg-surface">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
            <SectionHeading
              title={t('hdShowcaseTitle')}
              description={t('hdShowcaseDesc')}
              action={
                <Link
                  to="/explore"
                  className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-medium text-accent hover:underline"
                >
                  <span>{t('browseFullGallery')}</span>
                  <ArrowRight className="h-4 w-4 rtl:rotate-180" />
                </Link>
              }
            />

            <div className="mb-4 flex flex-wrap items-center gap-2" role="tablist" aria-label="Select featured destination photo">
              {showcaseCandidates.map((dest) => (
                <button
                  key={dest.id}
                  type="button"
                  role="tab"
                  aria-selected={activeShowcase.id === dest.id}
                  onClick={() => setActiveShowcaseId(dest.id)}
                  className={`shrink-0 whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                    activeShowcase.id === dest.id
                      ? 'bg-accent text-white'
                      : 'border border-line bg-surface-muted text-ink-muted hover:border-accent/40 hover:text-ink'
                  }`}
                >
                  {td(dest.name)}
                </button>
              ))}
            </div>

            <div className="relative h-[420px] w-full overflow-hidden rounded-2xl border border-line bg-slate-950 sm:h-[520px]">
              <DestinationMedia destination={activeShowcase} loading="eager" />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-black/80 via-black/40 to-transparent"
              />
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                aria-label={`${t('viewFullHd')}: ${td(activeShowcase.name)}`}
                className="absolute top-4 end-4 inline-flex items-center gap-1.5 rounded-lg bg-black/60 px-3 py-2 text-xs font-medium text-white backdrop-blur-sm transition-colors hover:bg-black/80"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                <span>{t('viewFullHd')}</span>
              </button>
              <div className="absolute inset-x-0 bottom-0 flex flex-col gap-3 p-6 text-white sm:flex-row sm:items-end sm:justify-between">
                <div className="max-w-2xl">
                  <div className="text-xs text-slate-200">
                    {td(activeShowcase.city)}, {td(activeShowcase.state)} · {translateType(activeShowcase.type)}
                  </div>
                  <h3 className="mt-1 font-display text-2xl font-semibold sm:text-3xl">
                    {td(activeShowcase.name)}
                  </h3>
                  <p className="mt-1.5 line-clamp-2 text-sm text-slate-200">
                    {td(activeShowcase.shortDescription)}
                  </p>
                </div>
                <Link
                  to={`/destinations/${activeShowcase.slug}`}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-white px-4 py-2.5 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-100"
                >
                  <span>{t('openDestinationGuide')}</span>
                  <ArrowRight className="h-4 w-4 rtl:rotate-180" />
                </Link>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Trending Destinations */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <SectionHeading
          title={t('trendingTitle')}
          description={t('trendingDesc')}
          action={
            <Link
              to="/explore?trending=true"
              className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-medium text-accent hover:underline"
            >
              <span>{t('seeAllTrending')}</span>
              <ArrowRight className="h-4 w-4 rtl:rotate-180" />
            </Link>
          }
        />
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {trending.map((dest) => (
            <DestinationCard key={dest.id} destination={dest} />
          ))}
        </div>
      </section>

      {/* Hidden Gems */}
      <section className="border-t border-line bg-canvas">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <SectionHeading
          title={t('hiddenGemsTitle')}
          description={t('hiddenGemsDesc')}
          action={
            <Link
              to="/explore?hidden=true"
              className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-medium text-accent hover:underline"
            >
              <span>{t('allHiddenGems')}</span>
              <ArrowRight className="h-4 w-4 rtl:rotate-180" />
            </Link>
          }
        />
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {hiddenGems.map((dest) => (
            <DestinationCard key={dest.id} destination={dest} />
          ))}
        </div>
        </div>
      </section>

      {/* Curated Collections & Multi-Stop Route Planner Section */}
      <section className="border-t border-line bg-surface">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <SectionHeading
            title={t('collectionsTitle')}
            description={t('collectionsDesc')}
          />
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {TRAVEL_COLLECTIONS.map((col, idx) => (
              <Link
                key={col.id}
                to={`/explore?${col.filterParams}`}
                className="group flex flex-col rounded-xl border border-line bg-surface-muted p-6 transition-colors hover:border-accent hover:bg-surface"
              >
                <span className="font-mono text-xs text-ink-subtle tabular-nums">
                  0{idx + 1}. {td(col.subtitle)}
                </span>
                <h3 className="mt-2 font-display text-xl font-semibold text-ink group-hover:text-accent">
                  {td(col.title)}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-muted">{td(col.description)}</p>
                <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-accent">
                  {t('browseCollection')} <ArrowRight className="h-4 w-4 rtl:rotate-180" />
                </span>
              </Link>
            ))}
          </div>

          {/* Multi-Destination Route Planner + AI Planner Banner */}
          <div className="mt-16 grid grid-cols-1 items-center gap-8 rounded-2xl border border-[#D4AF6A]/25 bg-[#15241D] p-8 text-[#F6F2EA] shadow-sm sm:p-12 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <h2 className="font-serif-display text-2xl font-semibold tracking-tight sm:text-3xl">
                {t('routeBannerTitle')}
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#D8D3C8] sm:text-base">
                {t('routeBannerDesc')}
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-6 text-xs text-[#D8D3C8]">
                <span className="inline-flex items-center gap-1.5"><Route className="h-4 w-4 text-[#D4AF6A]" /> {td('Car, Bike, Bus, Train & Walk')}</span>
                <span className="inline-flex items-center gap-1.5"><Map className="h-4 w-4 text-[#D4AF6A]" /> {td('Corridor stop recommendations')}</span>
                <span className="inline-flex items-center gap-1.5"><Compass className="h-4 w-4 text-[#D4AF6A]" /> {td('AI itinerary assistant')}</span>
              </div>
            </div>
            <div className="flex flex-col gap-3 lg:col-span-4 lg:items-end">
              <Link
                to="/journey"
                className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#C5A059] px-6 py-3.5 text-sm font-semibold text-[#15241D] transition-colors hover:bg-[#D4AF6A] sm:w-auto"
              >
                <span>{t('footerPlanJourney')}</span>
                <ArrowRight className="h-4 w-4 rtl:rotate-180" />
              </Link>
              <Link
                to="/planner"
                className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-white/20 px-6 py-2.5 text-xs font-medium text-[#F6F2EA] transition-colors hover:border-[#D4AF6A]/60 hover:text-[#D4AF6A] sm:w-auto"
              >
                <span>{t('openAiBuilder')}</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Fullscreen HD Lightbox */}
      {lightboxOpen && activeShowcase && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${activeShowcase.name} fullscreen photograph`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 p-4"
          onClick={() => setLightboxOpen(false)}
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            aria-label={td('Close fullscreen view')}
            className="absolute top-4 end-4 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="relative max-h-[88vh] w-full max-w-6xl" onClick={(e) => e.stopPropagation()}>
            <div className="overflow-hidden rounded-xl bg-black">
              <img
                src={activeShowcase.imageUrl}
                alt={activeShowcase.name}
                referrerPolicy="no-referrer"
                className="mx-auto max-h-[78vh] w-full object-contain"
              />
            </div>
            <div className="mt-3 flex items-center justify-between text-sm text-white">
              <span>{td(activeShowcase.name)} · {td(activeShowcase.city)}, {td(activeShowcase.state)}</span>
              <Link
                to={`/destinations/${activeShowcase.slug}`}
                className="text-[#D4AF6A] hover:underline"
              >
                {t('openDestinationGuide')}
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
