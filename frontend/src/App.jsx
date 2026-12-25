import { useEffect, useState } from "react";
import "@/App.css";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { useAuthStore, useThemeStore, useReferenceStore, useInstitutionStore, useLanguageStore } from "@/store";
import { Navbar } from "@/components/Navbar";
import { AppLoader } from "@/components/AppLoader";
import { GamificationLockedScreen } from "@/components/GamificationGate";
import { isSectionLockedForUser } from "@/lib/gamification";
import { Toaster, toast } from "sonner";

// Pages
import Home from "@/pages/Home";
import Login from "@/pages/Login";
import Register from "@/pages/Register";
import ForgotPassword from "@/pages/ForgotPassword";
import ResetPassword from "@/pages/ResetPassword";
import Discover from "@/pages/Discover";
import ArtistProfile from "@/pages/ArtistProfile";
import VisitorProfile from "@/pages/VisitorProfile";
import Dashboard from "@/pages/Dashboard";
import Messages from "@/pages/Messages";
import Settings from "@/pages/Settings";
import Projects from "@/pages/Projects";
import Statistics from "@/pages/Statistics";
import Feed from "@/pages/Feed";
import Checkout from "@/pages/Checkout";
import AdminApproval from "@/pages/AdminApproval";
import AdminPartnerCreate from "@/pages/AdminPartnerCreate";
import Actualites from "@/pages/Actualites";
import AdminNews from "@/pages/AdminNews";
import AdminInstitutions from "@/pages/AdminInstitutions";
import AdminSubscriptions from "@/pages/AdminSubscriptions";
import Subscription from "@/pages/Subscription";
import ArticleDetail from "@/pages/ArticleDetail";
import EventDetail from "@/pages/EventDetail";
import PartnersPage from "@/pages/PartnersPage";

function RouteLoadingSpinner() {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="w-6 h-6 rounded-full border-2 border-primary border-t-transparent animate-spin" />
    </div>
  );
}

function RedirectWithToast({ to, message }) {
  useEffect(() => {
    if (message) {
      toast.error(message);
    }
  }, [message]);

  return <Navigate to={to} replace />;
}

function ProtectedRoute({ children }) {
  const { token } = useAuthStore();
  if (!token) return <Navigate to="/login" replace />;
  return children;
}

function AdminRoute({ children }) {
  const { user, token } = useAuthStore();
  const { t } = useLanguageStore();

  if (!token) return <Navigate to="/login" replace />;
  if (token && user === null) return <RouteLoadingSpinner />;
  if (user?.role !== 'admin') {
    return (
      <RedirectWithToast
        to="/"
        message={t?.common?.isFrench ? "Accès réservé aux administrateurs." : "Administrator access required."}
      />
    );
  }
  return children;
}

function InstitutionStatsRoute({ children }) {
  const { user, token } = useAuthStore();
  const { hasPaid, hasHydrated, organizationAccount } = useInstitutionStore();
  const { t } = useLanguageStore();

  if (!token) return <Navigate to="/login" replace />;
  if (token && user === null) return <RouteLoadingSpinner />;

  const isEligibleStatsUser =
    user?.role === 'admin' ||
    user?.role === 'partenaire' ||
    user?.role === 'personne_morale' ||
    user?.account_type === 'partner';

  if (!isEligibleStatsUser) {
    return (
      <RedirectWithToast
        to="/discover"
        message={t?.common?.isFrench
          ? "Accès réservé aux institutions, organisations et partenaires."
          : "Access restricted to institutions, organizations, and partners."}
      />
    );
  }

  const isOrgRole = user?.role === 'personne_morale' || user?.role === 'partenaire' || user?.account_type === 'partner';
  if (user?.role !== 'admin' && isOrgRole && !hasHydrated) {
    return <RouteLoadingSpinner />;
  }

  const isOrgActive = organizationAccount ? Boolean(organizationAccount.is_access_active) : Boolean(hasPaid);
  if (user?.role !== 'admin' && isOrgRole && !isOrgActive) {
    return <Navigate to="/checkout" replace />;
  }

  return children;
}

function VisitorRestrictedRoute({ children }) {
  const { user, token } = useAuthStore();
  const { t } = useLanguageStore();

  if (token && user === null) return <RouteLoadingSpinner />;

  if (token && user?.role === 'visitor') {
    const msg = t?.common?.search
      ? `${t.nav.visitorBadge || 'Visitor'} accounts cannot access this page`
      : 'Visitor accounts cannot access this feature';
    return <RedirectWithToast to="/discover" message={msg} />;
  }

  return children;
}

function ApprovalRoute({ children }) {
  const { user, token } = useAuthStore();
  const { t } = useLanguageStore();

  if (!token) return <Navigate to="/login" replace />;
  if (token && user === null) return <RouteLoadingSpinner />;

  if (user?.approval_status === 'pending') {
    return (
      <RedirectWithToast
        to="/"
        message={t?.auth?.awaitingApproval || 'Your account is awaiting approval. Please check your email.'}
      />
    );
  }

  if (user?.approval_status === 'rejected') {
    return (
      <RedirectWithToast
        to="/"
        message={t?.auth?.accountRejected || 'Your account has been rejected. Please contact support.'}
      />
    );
  }

  return children;
}

function GamificationRoute({ sectionKey, sectionLabelFr, sectionLabelEn, children }) {
  const { user, token } = useAuthStore();
  const { language, t } = useLanguageStore();

  if (token && user === null) return <RouteLoadingSpinner />;
  if (token && user && isSectionLockedForUser(user, sectionKey)) {
    const isFrench = language === 'fr' || t?.common?.isFrench;
    return <GamificationLockedScreen sectionName={isFrench ? sectionLabelFr : sectionLabelEn} />;
  }
  return children;
}

function SeoUrlSync() {
  const { pathname } = useLocation();
  const { setLanguage } = useLanguageStore();

  useEffect(() => {
    if (pathname === '/en' || pathname.startsWith('/en/')) {
      setLanguage('en');
    } else if (pathname.startsWith('/fr/')) {
      setLanguage('fr');
    }
  }, [pathname, setLanguage]);

  return null;
}

function App() {
  const { fetchUser, token, user } = useAuthStore();
  const { theme } = useThemeStore();
  const { fetchReferenceData } = useReferenceStore();
  const { hydrateFromBackend } = useInstitutionStore();
  const [initialLoading, setInitialLoading] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setInitialLoading(false), 900);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (token) {
      fetchUser();
    }
  }, [token, fetchUser]);

  useEffect(() => {
    const isEligibleInstitution =
      user &&
      (user.role === 'admin' ||
        user.role === 'partenaire' ||
        user.role === 'personne_morale' ||
        user.account_type === 'partner');
    if (token && isEligibleInstitution) {
      hydrateFromBackend();
    }
  }, [token, user, hydrateFromBackend]);

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  useEffect(() => {
    fetchReferenceData();
  }, [fetchReferenceData]);

  return (
    <BrowserRouter>
      <SeoUrlSync />
      {initialLoading && <AppLoader />}
      <div className="App min-h-screen bg-background text-foreground">
        <Navbar />
        <main>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/en" element={<Home />} />
            <Route path="/fr" element={<Home />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />

            {/* Public Artists (FR + EN) */}
            <Route path="/discover" element={<Discover />} />
            <Route path="/fr/artistes" element={<Discover />} />
            <Route path="/en/artists" element={<Discover />} />
            <Route path="/artist/:id" element={<ArtistProfile />} />
            <Route path="/fr/artistes/:id" element={<ArtistProfile />} />
            <Route path="/en/artists/:id" element={<ArtistProfile />} />

            {/* Public Projects & Cultural Events (Gated for incomplete authenticated members) */}
            <Route path="/projects" element={
              <GamificationRoute sectionKey="projects" sectionLabelFr="Projets & Événements" sectionLabelEn="Projects & Events">
                <Projects />
              </GamificationRoute>
            } />
            <Route path="/fr/evenements" element={
              <GamificationRoute sectionKey="projects" sectionLabelFr="Projets & Événements" sectionLabelEn="Projects & Events">
                <Projects />
              </GamificationRoute>
            } />
            <Route path="/en/events" element={
              <GamificationRoute sectionKey="projects" sectionLabelFr="Projets & Événements" sectionLabelEn="Projects & Events">
                <Projects />
              </GamificationRoute>
            } />
            <Route path="/fr/evenements/:slug" element={<EventDetail />} />
            <Route path="/en/events/:slug" element={<EventDetail />} />

            {/* Public Guides, Artist Portraits & Editorial News */}
            <Route path="/actualites" element={<Actualites />} />
            <Route path="/fr/guides" element={<Actualites />} />
            <Route path="/en/guides" element={<Actualites />} />
            <Route path="/fr/guides/:slug" element={<ArticleDetail />} />
            <Route path="/en/guides/:slug" element={<ArticleDetail />} />

            {/* Public Partners & Backlink Hub */}
            <Route path="/fr/partenaires" element={<PartnersPage />} />
            <Route path="/en/partners" element={<PartnersPage />} />

            <Route path="/visitor/:id" element={<VisitorProfile />} />
            <Route path="/statistics" element={
              <ApprovalRoute>
                <GamificationRoute sectionKey="statistics" sectionLabelFr="Statistiques" sectionLabelEn="Statistics">
                  <InstitutionStatsRoute>
                    <Statistics />
                  </InstitutionStatsRoute>
                </GamificationRoute>
              </ApprovalRoute>
            } />
            <Route path="/statistics/geographic/:region" element={
              <ApprovalRoute>
                <GamificationRoute sectionKey="statistics" sectionLabelFr="Statistiques" sectionLabelEn="Statistics">
                  <InstitutionStatsRoute>
                    <Statistics />
                  </InstitutionStatsRoute>
                </GamificationRoute>
              </ApprovalRoute>
            } />
            <Route path="/statistics/geographic/:region/:country" element={
              <ApprovalRoute>
                <GamificationRoute sectionKey="statistics" sectionLabelFr="Statistiques" sectionLabelEn="Statistics">
                  <InstitutionStatsRoute>
                    <Statistics />
                  </InstitutionStatsRoute>
                </GamificationRoute>
              </ApprovalRoute>
            } />
            <Route path="/checkout" element={
              <ApprovalRoute><ProtectedRoute><Checkout /></ProtectedRoute></ApprovalRoute>
            } />
            <Route path="/subscription" element={
              <ApprovalRoute><ProtectedRoute><Subscription /></ProtectedRoute></ApprovalRoute>
            } />
            <Route path="/abonnement" element={
              <ApprovalRoute><ProtectedRoute><Subscription /></ProtectedRoute></ApprovalRoute>
            } />
            <Route path="/feed" element={
              <ApprovalRoute>
                <VisitorRestrictedRoute>
                  <GamificationRoute sectionKey="feed" sectionLabelFr="Fil Communauté" sectionLabelEn="Community Feed">
                    <Feed />
                  </GamificationRoute>
                </VisitorRestrictedRoute>
              </ApprovalRoute>
            } />
            <Route path="/dashboard" element={
              <ApprovalRoute>
                <VisitorRestrictedRoute>
                  <ProtectedRoute><Dashboard /></ProtectedRoute>
                </VisitorRestrictedRoute>
              </ApprovalRoute>
            } />
            <Route path="/messages" element={
              <ApprovalRoute>
                <ProtectedRoute>
                  <GamificationRoute sectionKey="messages" sectionLabelFr="Messagerie" sectionLabelEn="Messages">
                    <Messages />
                  </GamificationRoute>
                </ProtectedRoute>
              </ApprovalRoute>
            } />
            <Route path="/messages/:id" element={
              <ApprovalRoute>
                <ProtectedRoute>
                  <GamificationRoute sectionKey="messages" sectionLabelFr="Messagerie" sectionLabelEn="Messages">
                    <Messages />
                  </GamificationRoute>
                </ProtectedRoute>
              </ApprovalRoute>
            } />
            <Route path="/settings" element={
              <ApprovalRoute><ProtectedRoute><Settings /></ProtectedRoute></ApprovalRoute>
            } />
            <Route path="/admin/approvals" element={
              <AdminRoute><AdminApproval /></AdminRoute>
            } />
            <Route path="/admin/create-partner" element={
              <AdminRoute><AdminPartnerCreate /></AdminRoute>
            } />
            <Route path="/admin/news" element={
              <AdminRoute><AdminNews /></AdminRoute>
            } />
            <Route path="/admin/institutions" element={
              <AdminRoute><AdminInstitutions /></AdminRoute>
            } />
            <Route path="/admin/subscriptions" element={
              <AdminRoute><AdminSubscriptions /></AdminRoute>
            } />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        <Toaster
          position="bottom-right"
          toastOptions={{
            style: {
              background: 'hsl(var(--card))',
              color: 'hsl(var(--foreground))',
              border: '1px solid hsl(var(--border))',
            },
          }}
        />
      </div>
    </BrowserRouter>
  );
}

export default App;
