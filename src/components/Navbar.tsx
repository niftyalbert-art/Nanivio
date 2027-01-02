import React from 'react';
import {
  AlertTriangle,
  Globe2,
  User,
} from 'lucide-react';
import { useNanivio } from '../context/NanivioContext';
import { SUPPORTED_LANGUAGES } from '../types';
import { NanivioLogo } from './common/NanivioLogo';
import { LangpretationIcon } from './common/LangpretationIcon';
import { PWAInstallButton } from './common/PWAInstallButton';
import { MalviFloatingWidget } from './malvi/MalviFloatingWidget';

export const Navbar: React.FC<{compact?:boolean}> = ({compact=false}) => {
  const {
    activeTab,
    setActiveTab,
    myLanguage,
    setIsLanguageModalOpen,
    globalLangpretationEnabled,
    setGlobalLangpretationEnabled,
    adminFeatures,
    currentUser,
  } = useNanivio();

  const currentLangObj = SUPPORTED_LANGUAGES.find((l) => l.code === myLanguage) || SUPPORTED_LANGUAGES[0];

  if(compact)return (
    <header className="nv-chat-toolbar flex h-14 shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-[#121417] px-3" aria-label="Chat navigation">
      <button type="button" onClick={()=>setActiveTab('home')} className="min-h-11 px-1 text-sm font-semibold text-white" aria-label="Nanivio home">Nanivio</button>
      <div className="nv-reference-pills flex min-w-0 items-center gap-2" aria-label="Conversation settings">
        <button type="button" onClick={()=>setIsLanguageModalOpen(true)} className="min-h-11 px-1 text-xs text-white" aria-label="Select your language">{currentLangObj.flag} <span className="hidden sm:inline">{currentLangObj.name}</span><span className="sm:hidden">{currentLangObj.code.toUpperCase()}</span></button>
        <button id="toggle-global-langpretation" type="button" role="switch" aria-checked={globalLangpretationEnabled} onClick={()=>setGlobalLangpretationEnabled(!globalLangpretationEnabled)} className="min-h-11 rounded-lg border border-white/15 px-2 text-xs text-white">Langpretation {globalLangpretationEnabled?'ON':'OFF'}</button>
        {adminFeatures.malviAiAssistantEnabled&&<MalviFloatingWidget placement="header"/>}
      </div>
    </header>
  );

  const labels = { home: 'Overview', chat: 'Messages', calls: 'Calls', contacts: 'Contacts', nvnumber: 'NV Number',
    services: 'Services', billing: 'Billing', account: 'Account', admin: 'Operations', ride: 'Rides', malvi: 'Malvi' };
  const firstName = currentUser?.name?.trim().split(/\s+/)[0] || 'Account';
  return (
    <header className="nv-glass-header sticky top-0 z-40 shrink-0 border-b border-white/10 bg-[#0b1026]/80 backdrop-blur-xl">
      {adminFeatures.maintenanceMode && (
        <div className="flex items-center justify-center gap-2 border-b border-amber-300/20 bg-amber-400/10 px-4 py-1.5 text-center text-xs text-amber-200">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>Maintenance in progress</span>
        </div>
      )}
      <div className="nanivio-navbar-inner mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between gap-3">
          <button type="button" onClick={() => setActiveTab('home')} className="navbar-brand flex shrink-0 items-center" aria-label="Nanivio home">
            <NanivioLogo size="md" showTagline={false} />
          </button>
          <div className="nv-toolbar-location hidden lg:flex items-center gap-3 min-w-0">
            <span>Workspace</span><span aria-hidden="true">/</span><strong>{labels[activeTab]}</strong>
          </div>
          <div className="navbar-actions flex shrink-0 items-center gap-2">
            <span className="navbar-install"><PWAInstallButton compact={true} /></span>
            <button
              id="btn-select-my-language"
              type="button"
              onClick={() => setIsLanguageModalOpen(true)}
              className="nv-toolbar-key"
              aria-label={`Language: ${currentLangObj.name}`}
            >
              <Globe2 size={17} aria-hidden="true" />
              <span className="hidden sm:inline">{currentLangObj.name}</span>
            </button>
            <button
                id="toggle-global-langpretation"
                type="button"
                role="switch"
                aria-checked={globalLangpretationEnabled}
                aria-label="Langpretation"
                onClick={() => setGlobalLangpretationEnabled(!globalLangpretationEnabled)}
                className="nv-toolbar-key nv-toolbar-interpretation"
                data-nv-tap
              >
                <LangpretationIcon size={18} glow={false} />
                <span className="hidden md:inline">Langpretation</span>
                <span className="nv-toolbar-switch" aria-hidden="true"><span /></span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('account')}
              className={`nv-profile-chip ${activeTab === 'account' ? 'is-active' : ''}`}
              aria-label="My account"
            >
              <span className="nv-profile-chip-avatar">
                <span>{currentUser?.initials || <User className="h-4 w-4" />}</span>
                {currentUser?.avatar && <img src={currentUser.avatar} alt="" onError={(event) => { event.currentTarget.hidden = true; }} />}
              </span>
              <span className="nv-profile-chip-name hidden xl:inline">{firstName}</span>
            </button>
          </div>
        </div>
        {activeTab === 'chat' && adminFeatures.malviAiAssistantEnabled && (
          <div className="flex justify-end pb-2" data-malvi-chat-dock>
            <MalviFloatingWidget placement="header" />
          </div>
        )}
      </div>
    </header>
  );
};
