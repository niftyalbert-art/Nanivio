import React from 'react';
import { AccountDeletionPage } from './components/settings/AccountDeletionRequest';
import { PasswordResetPage } from './components/auth/PasswordResetPage';
import { NanivioProvider, useNanivio } from './context/NanivioContext';
import { NanivioCelebrationVideoEffect } from './components/common/NanivioCelebrationVideoEffect';
import { prepareNanivioSignature } from './lib/nanivioSignatureMedia';
import { NanivioAuthScreen } from './components/auth/NanivioAuthScreen';
import { Navbar } from './components/Navbar';
import { BottomNavigationBar } from './components/BottomNavigationBar';
import { LanguageSelectorModal } from './components/LanguageSelectorModal';
import { NewUserInstallPrompt } from './components/common/NewUserInstallPrompt';
import { ActiveCallModal } from './components/calls/ActiveCallModal';
import { IncomingCallBanner } from './components/calls/IncomingCallBanner';
import { ChatToastNotification } from './components/chat/ChatToastNotification';
import { ChatView } from './components/chat/ChatView';
import { CallsView } from './components/calls/CallsView';
import { ContactsView } from './components/contacts/ContactsView';
import { ServicesView } from './components/services/ServicesView';
import { AccountView } from './components/account/AccountView';
import { AdminControlCenter } from './components/admin/AdminControlCenter';
import { UniversalBillingHub } from './components/billing/UniversalBillingHub';
import { HomeView } from './components/home/HomeView';
import { NVNumberView } from './components/nvnumber/NVNumberView';
import { NanivioRidePreview } from './components/ride/NanivioRidePreview';
import { MalviView } from './components/malvi/MalviView';
import { MalviFloatingWidget } from './components/malvi/MalviFloatingWidget';
import { MalviLiveAssistantProvider } from './components/malvi/MalviLiveAssistant';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { BillingPaymentConfirmation } from './components/billing/BillingPaymentConfirmation';
import { NanivioWelcome } from './components/landing/NanivioWelcome';
import { isNanivioJoinLink } from './lib/nanivioOfficial';
import { WorkspaceRail, readWorkspaceTheme } from './components/common/WorkspaceRail';

const MainLayout: React.FC = () => {
  const { activeTab, incomingCall, acceptIncomingCall, declineIncomingCall, isAdmin, authUser, refreshBilling, setActiveTab, setPendingBillingAction } = useNanivio();
  const adminWorkspace = isAdmin && activeTab === 'admin';
  const [midnight, setMidnight] = React.useState(readWorkspaceTheme);
  const [tapFeedback, setTapFeedback] = React.useState(() => {
    try { return localStorage.getItem('nanivio-tap-feedback') === 'on'; } catch { return false; }
  });
  const toggleTapFeedback = () => {
    const next = !tapFeedback;
    setTapFeedback(next);
    try { localStorage.setItem('nanivio-tap-feedback', next ? 'on' : 'off'); } catch { /* session-only */ }
  };
  const onWorkspaceTap: React.MouseEventHandler<HTMLDivElement> = (event) => {
    if (!tapFeedback || !('pointerType' in event.nativeEvent) || event.nativeEvent.pointerType !== 'touch'
      || window.matchMedia('(prefers-reduced-motion: reduce)').matches || !(event.target instanceof Element)) return;
    const button = event.target.closest('button[data-nv-tap], .nv-atlas button, button.nv-rail-link, button.nv-atlas-dock-key, button.nv-answer-control, button.chat-send-button');
    if (button instanceof HTMLButtonElement && !button.disabled && button.getAttribute('aria-disabled') !== 'true') navigator.vibrate?.(8);
  };
  const toggleTheme = () => {
    const next = !midnight;
    setMidnight(next);
    try { localStorage.setItem('nanivio-workspace-theme', next ? 'midnight' : 'light'); } catch { /* session-only when storage is unavailable */ }
  };

  return (
    <MalviLiveAssistantProvider>
    <div onClickCapture={onWorkspaceTap} data-nv-premium={midnight ? 'midnight' : 'light'} data-nv-layout={adminWorkspace ? 'admin' : 'member'} className={`nanivio-app nv-theme-dark ${activeTab === 'chat' ? 'chat-app-shell h-[100dvh] max-h-[100dvh]' : 'min-h-[100dvh]'} flex flex-col selection:bg-blue-200 selection:text-slate-900 w-full max-w-full overflow-x-hidden relative`}>
      {!adminWorkspace && <WorkspaceRail midnight={midnight} toggleTheme={toggleTheme} tapFeedback={tapFeedback} toggleTapFeedback={toggleTapFeedback} />}
      {!adminWorkspace && <Navbar compact={activeTab==='chat'} />}

      {/* Real-time Incoming Call Banner Overlay */}
      {incomingCall && (
        <IncomingCallBanner
          caller={incomingCall.caller}
          callType={incomingCall.callType}
          onAccept={() => acceptIncomingCall(incomingCall.callId)}
          onDecline={() => declineIncomingCall(incomingCall.callId)}
        />
      )}

      <main data-nanivio-page={activeTab} className={`nanivio-main ${adminWorkspace ? 'flex-1' : activeTab === 'chat' ? 'chat-main flex min-h-0 flex-1 flex-col overflow-hidden pb-[calc(4.5rem+env(safe-area-inset-bottom))]' : 'nv-workspace-content flex-1 pb-[calc(6rem+env(safe-area-inset-bottom))]'} w-full max-w-full overflow-x-hidden`}>
        <ErrorBoundary
          key={activeTab}
          fallbackTitle={`Nanivio ${activeTab.charAt(0).toUpperCase() + activeTab.slice(1)} Workspace`}
        >
          {activeTab === 'home' && <HomeView />}
          {activeTab === 'chat' && <ChatView />}
          {activeTab === 'calls' && <CallsView />}
          {activeTab === 'contacts' && <ContactsView />}
          {activeTab === 'nvnumber' && <NVNumberView />}
          {activeTab === 'ride' && <NanivioRidePreview />}
          {activeTab === 'services' && <ServicesView />}
          {activeTab === 'billing' && <UniversalBillingHub />}
          {activeTab === 'account' && <AccountView />}
          {activeTab === 'admin' && <AdminControlCenter midnight={midnight} toggleTheme={toggleTheme} />}
          {activeTab === 'malvi' && <MalviView />}
        </ErrorBoundary>
      </main>

      {/* Malvi AI Floating Assistant Widget */}
      {!adminWorkspace && <MalviFloatingWidget />}

      {/* Bottom Unified Navigation Bar */}
      {!adminWorkspace && <BottomNavigationBar midnight={midnight} toggleTheme={toggleTheme} tapFeedback={tapFeedback} toggleTapFeedback={toggleTapFeedback} />}

      {/* Global Modals */}
      <ChatToastNotification />
      <BillingPaymentConfirmation key={authUser?.id || 'signed-out'} owner={authUser?.id || ''} refresh={refreshBilling} onViewBilling={purpose => {
        setPendingBillingAction({ purpose: purpose as any, subTab: purpose === 'MALVI_SUBSCRIPTION' ? 'malvi' : purpose === 'SUBSCRIPTION' ? 'plans' : 'overview' });
        setActiveTab('billing');
      }}/>
      <ActiveCallModal />
      <LanguageSelectorModal />
      <NewUserInstallPrompt />
    </div>
    </MalviLiveAssistantProvider>
  );
};

const AppOrchestrator: React.FC = () => {
  const {
    isAuthenticated,
    isAuthModalOpen,
    setIsAuthModalOpen,
    activeCelebrationEffect,
    clearCelebrationEffect,
  } = useNanivio();
  const [socialCallbackPending, setSocialCallbackPending] = React.useState(() => typeof window !== 'undefined' && window.location.pathname === '/auth/callback');
  const [entry, setEntry] = React.useState<'welcome' | 'signin' | 'personal'>(() =>
    typeof window !== 'undefined' && isNanivioJoinLink() ? 'personal' : 'welcome');
  const isAdminRoute = typeof window !== 'undefined' && window.location.pathname === '/admin';
  React.useEffect(() => {
    if (!isAuthenticated) prepareNanivioSignature();
  }, [isAuthenticated]);

  // Finish the selected provider even if another stored account is still
  // restoring. Never accidentally replace this callback with that dashboard.
  if (socialCallbackPending) return <NanivioAuthScreen onSuccess={() => {
    setSocialCallbackPending(false); setIsAuthModalOpen(false);
  }} />;

  // The signature belongs only to a successful authentication, never app startup.
  if (isAuthenticated && activeCelebrationEffect?.show) {
    return (
      <NanivioCelebrationVideoEffect
        mode={activeCelebrationEffect.mode}
        onComplete={clearCelebrationEffect}
      />
    );
  }

  // Protected Super Admin Gateway
  if (isAdminRoute && !isAuthenticated) {
    return (
      <>
        <NanivioAuthScreen onSuccess={() => setIsAuthModalOpen(false)} />
        <NewUserInstallPrompt />
      </>
    );
  }

  // Public app entry is authentication-first. The signature effect is only
  // displayed by the successful-authentication branch above.
  if (!isAuthenticated) {
    return (
      <>
        {entry === 'welcome'
          ? <NanivioWelcome onSignUp={() => setEntry('personal')} onSignIn={() => setEntry('signin')} />
          : <NanivioAuthScreen initialTab={entry} onBack={() => setEntry('welcome')} onSuccess={() => setIsAuthModalOpen(false)} />}
        <NewUserInstallPrompt />
      </>
    );
  }

  // Phase 3: Main Nanivio Application (with modal support for switching identities)
  return (
    <>
      <MainLayout />
      {isAuthModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/90 backdrop-blur-md">
          <div className="min-h-screen relative flex flex-col justify-center">
            <button
              onClick={() => setIsAuthModalOpen(false)}
              className="absolute top-6 right-6 z-50 px-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white text-xs font-bold shadow-lg"
            >
              âœ• Close Switcher
            </button>
            <NanivioAuthScreen onSuccess={() => setIsAuthModalOpen(false)} />
          </div>
        </div>
      )}
    </>
  );
};

export default function App() {
  if (typeof window !== 'undefined' && window.location.pathname.replace(/\/$/, '') === '/reset-password') {
    return <ErrorBoundary fallbackTitle="Nanivio password recovery"><PasswordResetPage /></ErrorBoundary>;
  }
  if (typeof window !== 'undefined' && window.location.pathname === '/delete-account') {
    return <ErrorBoundary fallbackTitle="Nanivio account deletion"><AccountDeletionPage /></ErrorBoundary>;
  }
  return (
    <ErrorBoundary fallbackTitle="Nanivio Platform Experience">
      <NanivioProvider>
        <AppOrchestrator />
      </NanivioProvider>
    </ErrorBoundary>
  );
}
