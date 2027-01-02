import React, { useRef, useEffect, useState } from 'react';
import {
  Home,
  MessageSquare,
  PhoneCall,
  Users,
  Fingerprint,
  User,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Bot,
  CreditCard,
  MoreHorizontal,
  Plus,
  UserPlus,
} from 'lucide-react';
import { useNanivio } from '../context/NanivioContext';
import { WorkspaceFeedbackButton, WorkspaceThemeButton, type WorkspaceThemeProps } from './common/WorkspaceRail';

const PRIMARY_TABS = ['home', 'chat', 'calls', 'malvi'];

export const BottomNavigationBar: React.FC<WorkspaceThemeProps> = (theme) => {
  const { activeTab, setActiveTab, callLogs, conversations, adminFeatures } = useNanivio();
  const navScrollRef = useRef<HTMLDivElement | null>(null);
  const navRef = useRef<HTMLElement | null>(null);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const [showMore, setShowMore] = useState(false);
  const [showCreate, setShowCreate] = useState(false);

  useEffect(() => {
    if (!showMore && !showCreate) return;
    const close = () => { setShowMore(false); setShowCreate(false); };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && !navRef.current?.contains(target)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        close();
        if (showMore) moreButtonRef.current?.focus();
        else navRef.current?.querySelector<HTMLButtonElement>('#nav-create')?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [showMore, showCreate]);

  // Auto-scroll active tab into view inside the bottom bar if it is partially offscreen on small phones
  useEffect(() => {
    if (navScrollRef.current) {
      const activeEl = navScrollRef.current.querySelector(`#nav-tab-${activeTab}`) as HTMLElement;
      if (activeEl) {
        activeEl.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', inline: 'center', block: 'nearest' });
      }
    }
  }, [activeTab]);

  // Determine indicator status for calls:
  // User requirement: Notification dot MUST ONLY appear when there is a missed call.
  const missedCalls = callLogs.filter((l) => l.direction === 'missed');
  const hasMissedCall = missedCalls.length > 0;

  // Determine indicator status for chat:
  const unreadChatCount = conversations.reduce((acc, c) => acc + (c.unreadCount || 0), 0);

  const handleTabClick = (tabId: string) => {
    setActiveTab(tabId as any);
    setShowMore(false);
  };

  const navItems = [
    {
      id: 'home',
      mobileLabel: 'Home',
      desktopLabel: 'Home',
      icon: Home,
      color: 'emerald',
      activeClass: 'bg-emerald-500/25 text-emerald-300 border-emerald-500/50 shadow-md shadow-emerald-500/20',
      iconClass: 'text-emerald-400',
    },
    {
      id: 'chat',
      mobileLabel: 'Chat',
      desktopLabel: 'Chat',
      icon: MessageSquare,
      color: 'emerald',
      activeClass: 'bg-emerald-500/25 text-emerald-300 border-emerald-500/50 shadow-md shadow-emerald-500/20',
      iconClass: 'text-emerald-400',
      indicator: unreadChatCount > 0 ? 'red' : null,
      indicatorCount: unreadChatCount > 0 ? unreadChatCount : null,
    },
    {
      id: 'calls',
      mobileLabel: 'Calls',
      desktopLabel: 'Calls',
      icon: PhoneCall,
      color: 'emerald',
      activeClass: 'bg-emerald-500/25 text-emerald-300 border-emerald-500/50 shadow-md shadow-emerald-500/20',
      iconClass: 'text-emerald-400',
      indicator: hasMissedCall ? 'red' : null,
      indicatorCount: hasMissedCall ? missedCalls.length : null,
    },
    {
      id: 'contacts',
      mobileLabel: 'Contacts',
      desktopLabel: 'Contacts',
      icon: Users,
      color: 'emerald',
      activeClass: 'bg-emerald-500/25 text-emerald-300 border-emerald-500/50 shadow-md shadow-emerald-500/20',
      iconClass: 'text-emerald-400',
    },
    {
      id: 'nvnumber',
      mobileLabel: 'NV ID',
      desktopLabel: 'NV Number',
      icon: Fingerprint,
      color: 'cyan',
      activeClass: 'bg-cyan-500/25 text-cyan-300 border-cyan-500/50 shadow-md shadow-cyan-500/20',
      iconClass: 'text-cyan-400',
    },
    {
      id: 'malvi',
      mobileLabel: 'Malvi',
      desktopLabel: 'Malvi',
      icon: Bot,
      color: 'cyan',
      activeClass: 'bg-gradient-to-r from-cyan-500/30 to-teal-500/30 text-cyan-300 border-cyan-400/60 shadow-md shadow-cyan-500/20',
      iconClass: 'text-cyan-400',
    },
    {
      id: 'billing',
      mobileLabel: 'Billing',
      desktopLabel: 'Billing',
      icon: CreditCard,
      color: 'emerald',
      activeClass: 'bg-emerald-500/25 text-emerald-300 border-emerald-500/50 shadow-md shadow-emerald-500/20',
      iconClass: 'text-emerald-400',
    },
    {
      id: 'services',
      mobileLabel: 'Services',
      desktopLabel: 'Services',
      icon: Sparkles,
      color: 'amber',
      activeClass: 'bg-amber-500/25 text-amber-300 border-amber-500/50 shadow-md shadow-amber-500/20',
      iconClass: 'text-amber-400',
    },
    {
      id: 'account',
      mobileLabel: 'Account',
      desktopLabel: 'Account',
      icon: User,
      color: 'slate',
      activeClass: 'bg-slate-700/80 text-white border-slate-500/60 shadow-md',
      iconClass: 'text-slate-200',
    },
  ];

  const handleScrollLeft = () => {
    if (navScrollRef.current) {
      navScrollRef.current.scrollBy({ left: -140, behavior: 'smooth' });
    }
  };

  const handleScrollRight = () => {
    if (navScrollRef.current) {
      navScrollRef.current.scrollBy({ left: 140, behavior: 'smooth' });
    }
  };

  return (
    <nav
      ref={navRef}
      id="nanivio-bottom-navigation"
      aria-label="Bottom Navigation"
      className="nv-atlas-dock fixed bottom-0 inset-x-0 z-40 select-none max-w-full overflow-visible"
    >
      <div className="max-w-6xl mx-auto px-1 sm:px-4 relative flex items-center">
        {/* Left Scroll Assist Arrow (Mobile/Small Screen) */}
        <button
          onClick={handleScrollLeft}
          className="hidden sm:hidden p-1 text-slate-500 hover:text-slate-200 shrink-0"
          aria-label="Scroll navigation left"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        {/* Primary destinations stay visible; less-used destinations live under More. */}
        <div
          ref={navScrollRef}
          className="nv-atlas-dock-track"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {navItems.filter((item) => PRIMARY_TABS.includes(item.id) && (item.id !== 'malvi' || adminFeatures.malviAiAssistantEnabled)).map((item) => {
            const isActive = activeTab === item.id;
            const Icon = item.icon;

            return (
              <React.Fragment key={item.id}>
              <button
                id={`nav-tab-${item.id}`}
                onClick={() => handleTabClick(item.id)}
                className="nv-atlas-dock-key"
                aria-current={isActive ? 'page' : undefined}
                title={item.desktopLabel}
              >
                <div className="relative shrink-0 flex items-center justify-center">
                  {Icon && <Icon className="w-5 h-5 shrink-0" strokeWidth={1.9} />}
                    {/* Status Indicator Light (Green Pulse / Red Missed Call / None) */}
                    {item.indicator === 'green-pulse' && (
                      <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500 shadow-sm shadow-emerald-400"></span>
                      </span>
                    )}
                    {item.indicator === 'green' && (
                        <span className="absolute -top-0.5 -right-0.5 inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500 ring-2 ring-[#0b1026]"></span>
                    )}
                    {item.indicator === 'red' && (
                        <span className="absolute -top-1.5 -right-1.5 flex items-center justify-center min-w-4 h-4 px-1 rounded-full bg-rose-600 ring-2 ring-[#0b1026] text-[10px] text-white font-bold">
                        {item.indicatorCount && item.indicatorCount > 0 ? (item.indicatorCount > 9 ? '9+' : item.indicatorCount) : '!'}
                      </span>
                    )}
                  </div>
                <span className="leading-tight whitespace-nowrap">
                  <span className="sm:hidden">{item.mobileLabel}</span>
                  <span className="hidden sm:inline">{item.desktopLabel}</span>
                </span>
              </button>
              </React.Fragment>
            );
          })}
          <button
            type="button"
            ref={moreButtonRef}
            aria-expanded={showMore}
            aria-controls={showMore ? 'nv-mobile-more-panel' : undefined}
            onClick={(event) => {
              if (!showMore && event.detail === 0) requestAnimationFrame(() => navRef.current?.querySelector<HTMLButtonElement>('#nv-mobile-more-panel button')?.focus());
              setShowMore((value) => !value); setShowCreate(false);
            }}
            className="nv-atlas-dock-key"
            data-selected={showMore || !PRIMARY_TABS.includes(activeTab)}
          >
            <MoreHorizontal className="w-5 h-5" strokeWidth={1.9} aria-hidden="true" />
            <span>More</span>
          </button>
          <button type="button" id="nav-create" className="nv-atlas-dock-key nv-atlas-dock-new" aria-label="Start something new"
            aria-expanded={showCreate} aria-controls={showCreate ? 'nv-mobile-create-panel' : undefined}
            onClick={(event) => {
              if (!showCreate && event.detail === 0) requestAnimationFrame(() => navRef.current?.querySelector<HTMLButtonElement>('#nv-mobile-create-panel button')?.focus());
              setShowCreate((value) => !value); setShowMore(false);
            }}>
            <Plus className="w-5 h-5" strokeWidth={2.2} aria-hidden="true" />
            <span>New</span>
          </button>
        </div>

        {showCreate && (
          <div id="nv-mobile-create-panel" role="group" aria-label="Start something new" className="nv-mobile-more absolute bottom-full right-3 mb-2 w-56 max-w-[calc(100vw-1rem)] rounded-2xl p-1.5">
            <p className="nv-mobile-panel-title">Start something</p>
            {[
              { id: 'chat', label: 'New chat', icon: MessageSquare },
              { id: 'calls', label: 'New call', icon: PhoneCall },
              { id: 'contacts', label: 'Contacts', icon: UserPlus },
            ].map(({ id, label, icon: Icon }) => (
              <button type="button" className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold" key={id} onClick={() => { handleTabClick(id); setShowCreate(false); }}>
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        )}

        {showMore && (
          <div id="nv-mobile-more-panel" role="group" aria-label="More destinations" className="nv-mobile-more absolute bottom-full right-3 mb-2 w-56 max-w-[calc(100vw-1rem)] max-h-[min(22rem,60dvh)] overflow-y-auto rounded-2xl p-1.5">
            <p className="nv-mobile-panel-title">Your workspace</p>
            {navItems.filter((item) => !PRIMARY_TABS.includes(item.id)).map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => { handleTabClick(item.id); setShowMore(false); }}
                  className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold ${
                    isActive ? 'bg-cyan-500/20 text-white' : 'text-slate-200 hover:bg-white/5'
                  }`}
                >
                  <Icon className={`h-4 w-4 ${isActive ? 'text-cyan-300' : 'text-slate-400'}`} />
                  <span className="flex-1">{item.desktopLabel}</span>
                  {item.id === 'chat' && unreadChatCount > 0 && <span>{unreadChatCount}</span>}
                </button>
              );
            })}
            <WorkspaceThemeButton {...theme} />
            <WorkspaceFeedbackButton {...theme} />
          </div>
        )}
        {/* Right Scroll Assist Arrow (Mobile/Small Screen) */}
        <button
          onClick={handleScrollRight}
          className="hidden sm:hidden p-1 text-slate-500 hover:text-slate-200 shrink-0"
          aria-label="Scroll navigation right"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

    </nav>
  );
};
