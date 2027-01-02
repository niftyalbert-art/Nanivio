import React from 'react';
import { Bot, ContactRound, CreditCard, Fingerprint, House, LayoutGrid, MessageCircle, Phone, Settings, ShieldCheck } from 'lucide-react';
import { Moon, Sun, Vibrate } from 'lucide-react';
import { useNanivio } from '../../context/NanivioContext';
import type { NavigationTab } from '../../types';
import { NanivioLogo } from './NanivioLogo';

export type WorkspaceThemeProps = {
  midnight?: boolean;
  toggleTheme?: () => void;
  tapFeedback?: boolean;
  toggleTapFeedback?: () => void;
};

export const readWorkspaceTheme = () => {
  try { return localStorage.getItem('nanivio-workspace-theme') === 'midnight'; } catch { return false; }
};

const sections = [
  { title: 'Workspace', items: [
    { id: 'home', label: 'Home', icon: House },
    { id: 'chat', label: 'Messages', icon: MessageCircle },
    { id: 'calls', label: 'Calls', icon: Phone },
    { id: 'contacts', label: 'Contacts', icon: ContactRound },
    { id: 'services', label: 'Services', icon: LayoutGrid },
  ] },
  { title: 'Personal', items: [
    { id: 'malvi', label: 'Malvi', icon: Bot },
    { id: 'nvnumber', label: 'NV Number', icon: Fingerprint },
    { id: 'billing', label: 'Billing', icon: CreditCard },
    { id: 'account', label: 'Account', icon: Settings },
    { id: 'admin', label: 'Operations', icon: ShieldCheck },
  ] },
] as const;

export function WorkspaceThemeButton({ midnight, toggleTheme }: WorkspaceThemeProps) {
  if (!toggleTheme) return null;
  const Icon = midnight ? Sun : Moon;
  return (
    <button type="button" className="nv-appearance-button" onClick={toggleTheme} aria-pressed={midnight} aria-label="Midnight theme">
      <Icon size={18} aria-hidden="true" /> <span>{midnight ? 'Midnight' : 'Light appearance'}</span>
    </button>
  );
}

export function WorkspaceFeedbackButton({ tapFeedback, toggleTapFeedback }: WorkspaceThemeProps) {
  const [supported, setSupported] = React.useState(false);
  React.useEffect(() => { setSupported(typeof navigator.vibrate === 'function' && navigator.maxTouchPoints > 0); }, []);
  if (!toggleTapFeedback || !supported) return null;
  return (
    <button type="button" className="nv-appearance-button" onClick={toggleTapFeedback} aria-pressed={tapFeedback}>
      <Vibrate size={18} aria-hidden="true" /> <span>Tap vibration</span>
    </button>
  );
}

export function WorkspaceRail(props: WorkspaceThemeProps) {
  const { activeTab, setActiveTab, conversations, callLogs, isAdmin, adminFeatures } = useNanivio();
  const unread = conversations.reduce((total, item) => total + (item.unreadCount || 0), 0);
  const missed = callLogs.filter(({ direction }) => direction === 'missed').length;
  const counts: Partial<Record<NavigationTab, number>> = { chat: unread, calls: missed };
  return (
    <aside className="nv-workspace-rail" aria-label="Workspace sidebar">
      <button type="button" className="nv-rail-brand" onClick={() => setActiveTab('home')} aria-label="Nanivio home">
        <NanivioLogo size="md" showTagline={false} />
      </button>
      <nav aria-label="Workspace" className="flex flex-1 flex-col gap-5">
        {sections.map(({ title, items }) => (
          <div key={title}>
            <p className="nv-rail-label">{title}</p>
            {items.filter(({ id }) => (id !== 'admin' || isAdmin) && (id !== 'malvi' || adminFeatures.malviAiAssistantEnabled)).map(({ id, label, icon: Icon }) => {
              const count = counts[id];
              return (
                <button key={id} type="button" className="nv-rail-link" aria-current={activeTab === id ? 'page' : undefined}
                  aria-label={count ? `${label}: ${count} ${id === 'chat' ? 'unread' : 'missed'}` : label} onClick={() => setActiveTab(id)}>
                  <Icon size={18} aria-hidden="true" />
                  <span className="flex-1">{label}</span>
                  {!!count && <span className="nv-rail-count" aria-hidden="true">{count > 99 ? '99+' : count}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="grid gap-2">
        <WorkspaceThemeButton {...props} />
        <WorkspaceFeedbackButton {...props} />
      </div>
    </aside>
  );
}
