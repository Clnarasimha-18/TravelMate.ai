import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ThemeProvider } from './modules/theme/ThemeContext';
import { LanguageProvider } from './modules/i18n/LanguageContext';
import { AppStateProvider } from './modules/auth/AuthContext';
import { NavigationHistoryProvider } from './modules/navigation/NavigationHistoryContext';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { TopBackBar } from './components/layout/TopBackBar';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthModal } from './modules/auth/AuthModal';
import { RequireAuth } from './modules/auth/RequireAuth';
import { HomePage } from './pages/HomePage';
import { ExplorePage } from './pages/ExplorePage';
import { DestinationDetailPage } from './pages/DestinationDetailPage';
import { AiPlannerPage } from './modules/planner/AiPlannerPage';
import { PlanJourneyPage } from './modules/journey/PlanJourneyPage';
import { MapExplorerView } from './modules/map/MapExplorerView';
import { DashboardPage } from './modules/dashboard/DashboardPage';
import { AdminPage } from './modules/admin/AdminPage';
import { AdminLoginPage } from './modules/admin/AdminLoginPage';
import { PrivacyPolicyPage } from './pages/PrivacyPolicyPage';
import { TermsOfServicePage } from './pages/TermsOfServicePage';
import { PollsPage } from './modules/polls/PollsPage';
import { GroupTripsPage } from './modules/groups/GroupTripsPage';
import { SuggestPlaceProvider } from './modules/suggestions/SuggestPlaceContext';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function App() {
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  return (
    <ThemeProvider>
      <LanguageProvider>
      <AppStateProvider>
        <BrowserRouter>
          <NavigationHistoryProvider>
            <SuggestPlaceProvider>
            <ScrollToTop />
            <div className="flex min-h-screen flex-col bg-canvas text-ink transition-colors md:flex-row">
              <Navbar />
              <div className="flex min-w-0 flex-1 flex-col">
              {mapsQuotaExceeded && (
                <div className="sticky top-0 z-50 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-center text-xs text-amber-900 shadow-sm md:text-sm dark:border-amber-500/30 dark:bg-amber-950/90 dark:text-amber-100">
                  <span>
                    Google Maps Platform quota reached. If you are the app owner, visit{' '}
                    <a
                      href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold underline hover:opacity-80"
                    >
                      maps developer site
                    </a>{' '}
                    for instructions to update your account.
                  </span>
                </div>
              )}
              <main className="flex-1">
                <ErrorBoundary>
                  <TopBackBar />
                  <Routes>
                    <Route path="/" element={<HomePage />} />
                    <Route path="/explore" element={<RequireAuth><ExplorePage /></RequireAuth>} />
                    <Route path="/world-3d" element={<Navigate to="/explore" replace />} />
                    <Route path="/destinations/:slug" element={<RequireAuth><DestinationDetailPage /></RequireAuth>} />
                    <Route path="/journey" element={<RequireAuth><PlanJourneyPage /></RequireAuth>} />
                    <Route path="/planner" element={<RequireAuth><AiPlannerPage /></RequireAuth>} />
                    <Route path="/map" element={<RequireAuth><MapExplorerView /></RequireAuth>} />
                    <Route path="/polls" element={<RequireAuth><PollsPage /></RequireAuth>} />
                    <Route path="/groups" element={<RequireAuth><GroupTripsPage /></RequireAuth>} />
                    <Route path="/dashboard" element={<RequireAuth><DashboardPage /></RequireAuth>} />
                    <Route path="/admin/login" element={<AdminLoginPage />} />
                    <Route path="/admin" element={<AdminPage />} />
                    <Route path="/privacy" element={<PrivacyPolicyPage />} />
                    <Route path="/terms" element={<TermsOfServicePage />} />
                    <Route path="*" element={<HomePage />} />
                  </Routes>
                </ErrorBoundary>
              </main>
              <Footer />
            </div>
          </div>
          <AuthModal />
          </SuggestPlaceProvider>
          </NavigationHistoryProvider>
        </BrowserRouter>
      </AppStateProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}
