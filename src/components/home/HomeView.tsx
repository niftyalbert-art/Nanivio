import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Fingerprint,
  LayoutGrid,
  MessageSquare,
  Pause,
  Phone,
  Play,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import { useNanivio } from '../../context/NanivioContext';
import { LangpretationIcon } from '../common/LangpretationIcon';

const parseMoney = (value: unknown) => {
  if (typeof value !== 'number' && typeof value !== 'string') return undefined;
  if (typeof value === 'string' && !value.trim()) return undefined;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : undefined;
};

const artwork = '/brand/nanivio-workspace';

function WorkspaceArtwork() {
  const [failed, setFailed] = useState(false);
  const [paused, setPaused] = useState(false);
  return (
    <>
      <div className="nv-studio-sphere" aria-hidden="true">
        {failed ? (
          <svg className="nv-studio-fallback" viewBox="0 0 340 340" focusable="false">
            <g fill="none" stroke="currentColor" strokeWidth="1.5">
              <circle cx="170" cy="170" r="161" />
              <ellipse cx="170" cy="170" rx="80" ry="161" transform="rotate(-35 170 170)" />
              <ellipse cx="170" cy="170" rx="116" ry="161" transform="rotate(27 170 170)" />
              <ellipse cx="170" cy="170" rx="161" ry="54" transform="rotate(-22 170 170)" />
            </g>
          </svg>
        ) : (
          <div className="nv-studio-sphere-spin" data-paused={paused}>
            <img className="nv-studio-art" alt="" width={1536} height={864} fetchPriority="high" decoding="async"
              src={`${artwork}-768.webp`} srcSet={`${artwork}-768.webp 768w, ${artwork}-1536.webp 1536w`}
              sizes="(min-width: 1024px) 768px, (min-width: 640px) 65vw, 100vw"
              onError={() => setFailed(true)} />
          </div>
        )}
      </div>
      {!failed && (
        <button type="button" className="nv-studio-motion-control absolute end-3 top-3 z-20 size-11 place-items-center rounded-full"
          aria-label={paused ? 'Play sphere rotation' : 'Pause sphere rotation'} onClick={() => setPaused((value) => !value)}>
          {paused ? <Play size={17} aria-hidden="true" /> : <Pause size={17} aria-hidden="true" />}
        </button>
      )}
    </>
  );
}

export const HomeView: React.FC = () => {
  const {
    currentUser,
    authUser,
    setActiveTab,
    billingSummary,
    setPendingBillingAction,
    conversations,
    callLogs,
    adminFeatures,
  } = useNanivio();
  const [copied, setCopied] = useState(false);
  const [balanceVisible, setBalanceVisible] = useState(true);
  const nvId = authUser?.nvId || currentUser.nvId || currentUser.nanivioNumber || '';
  const firstName = currentUser?.name?.trim().split(/\s+/)[0];

  // Billing summaries are asynchronous and can briefly belong to the previous
  // account after a switch. Only render financial details for the current owner.
  const ownerId = authUser?.id || currentUser.id;
  const ownedSummary = billingSummary?.userId === ownerId ? billingSummary : null;
  const walletBalances = useMemo(() => {
    if (!ownedSummary) return [];
    const entries =
      ownedSummary.accounts?.communicationAccount?.wallets ??
      ownedSummary.communicationWallets ??
      [];
    return entries.filter((item) => parseMoney(item.available) !== undefined);
  }, [ownedSummary]);

  const goToWallet = () => {
    setPendingBillingAction({ subTab: 'overview' });
    setActiveTab('billing');
  };

  const copyId = async () => {
    if (!nvId) return;
    try {
      await navigator.clipboard.writeText(nvId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted browsers.
    }
  };

  const unreadCount = conversations.reduce((count, item) => count + (item.unreadCount || 0), 0);
  const missedCount = callLogs.filter(({ direction }) => direction === 'missed').length;
  const shortcuts = [
    { id: 'chat', title: 'Messages', description: unreadCount ? `${unreadCount} unread` : 'Your conversations', icon: MessageSquare },
    { id: 'calls', title: 'Calls', description: missedCount ? `${missedCount} missed` : 'Voice, video and recents', icon: Phone },
    { id: 'contacts', title: 'Contacts', description: 'Find someone to reach', icon: Users },
    { id: 'services', title: 'Services', description: 'Browse Nanivio services', icon: LayoutGrid },
  ] as const;
  const tools = [
    { id: 'chat', title: 'Langpretation', label: 'Live interpretation', description: 'Talk across languages with live interpretation in supported conversations.', action: 'Open conversations', icon: LangpretationIcon, tone: 'mint' },
    ...(adminFeatures.malviAiAssistantEnabled ? [{ id: 'malvi', title: 'Malvi', label: 'Personal AI assistant', description: 'Get help with a question, a draft, or your next idea.', action: 'Open Malvi', icon: Sparkles, tone: 'violet' } as const] : []),
  ] as const;

  return (
    <div className="nv-atlas nv-studio mx-auto grid w-full max-w-[90rem] gap-6 px-4 py-5 sm:gap-7 sm:px-7 sm:py-7">
      <header className="nv-studio-heading min-w-0">
        <p className="nv-studio-kicker">Personal workspace</p>
        <h1 id="home-title">{firstName ? `Hello, ${firstName}.` : 'Hello.'}</h1>
      </header>

      <div className="grid min-w-0 gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-5">
        <section className="nv-studio-feature relative isolate flex min-w-0 flex-col justify-end overflow-hidden rounded-[24px] px-5 py-6 sm:px-8 sm:py-8"
          aria-labelledby="workspace-feature-title">
          <WorkspaceArtwork />
          <div className="nv-studio-feature-copy relative z-10 grid min-w-0 justify-items-start gap-3">
            <p className="nv-studio-kicker">The Nanivio network</p>
            <h2 id="workspace-feature-title">Closer, across<br />languages.</h2>
            <p className="nv-studio-feature-summary max-w-[27ch]">Message and call the people who matter, wherever they are.</p>
            <button type="button" className="nv-studio-cta mt-2 inline-flex min-h-11 max-w-full items-center gap-2.5 rounded-full px-4 text-sm font-bold"
              onClick={() => setActiveTab('chat')}>
              <MessageSquare size={17} className="shrink-0" aria-hidden="true" />
              <span>Open messages</span>
              <ArrowUpRight size={16} className="shrink-0" aria-hidden="true" />
            </button>
          </div>
        </section>

        <section className="nv-studio-card grid min-w-0 content-center gap-1 rounded-[24px] p-3 sm:p-4" aria-labelledby="quick-actions-heading">
          <h2 className="nv-studio-section px-2 pb-2 pt-1" id="quick-actions-heading">Quick actions</h2>
          {shortcuts.map(({ id, title, description, icon: Icon }) => (
            <button type="button" className="nv-studio-shortcut grid min-h-14 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl p-2 text-start"
              key={id} onClick={() => setActiveTab(id)}>
              <span className="nv-studio-icon grid size-10 place-items-center rounded-xl"><Icon size={19} aria-hidden="true" /></span>
              <span className="grid min-w-0 break-words"><strong>{title}</strong><span className="nv-muted text-sm">{description}</span></span>
              <ChevronRight size={17} aria-hidden="true" />
            </button>
          ))}
        </section>
      </div>

      <section className="grid min-w-0 gap-3" aria-labelledby="tools-heading">
        <h2 className="nv-studio-section" id="tools-heading">More ways to connect</h2>
        <div className={`grid gap-3 ${tools.length > 1 ? 'sm:grid-cols-2' : ''}`}>
          {tools.map(({ id, title, label, description, action, icon: Icon, tone }) => (
            <button type="button" className="nv-studio-tool group grid min-w-0 gap-3 rounded-[20px] p-4 text-start sm:p-5" data-tone={tone}
              key={title} onClick={() => setActiveTab(id)}>
              <span className="flex items-center gap-3">
                <span className="nv-studio-icon grid size-10 shrink-0 place-items-center rounded-xl"><Icon size={21} aria-hidden="true" /></span>
                <span className="nv-studio-tool-label min-w-0 text-sm font-bold">{label}</span>
                <ArrowUpRight size={19} className="ms-auto shrink-0" aria-hidden="true" />
              </span>
              <span className="grid gap-1">
                <strong className="text-xl font-bold">{title}</strong>
                <span className="text-sm">{description}</span>
              </span>
              <span className="nv-studio-tool-label text-sm font-bold">{action}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="grid min-w-0 gap-3" aria-labelledby="essentials-heading">
        <h2 className="nv-studio-section" id="essentials-heading">Account essentials</h2>
        <div className="nv-studio-card grid min-w-0 rounded-[20px] sm:grid-cols-2">
            <section className="nv-studio-account-part min-w-0 p-4 sm:p-5" aria-labelledby="nv-identity-heading">
              <div className="nv-atlas-detail-top">
                <button type="button" className="nv-atlas-label" onClick={() => setActiveTab('nvnumber')} id="nv-identity-heading">
                  <Fingerprint size={19} aria-hidden="true" /> NV Number <ArrowUpRight size={15} aria-hidden="true" />
                </button>
                {nvId && <button type="button" className="nv-atlas-icon-button" onClick={copyId} aria-label="Copy Nanivio ID" title={copied ? 'Copied' : 'Copy Nanivio ID'}>
                  {copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
                </button>}
              </div>
              <p className="nv-atlas-number">{nvId || 'Not assigned'}</p>
              <span className="sr-only" role="status">{copied ? 'Nanivio ID copied' : ''}</span>
            </section>
            <section className="nv-studio-account-part min-w-0 p-4 sm:p-5" aria-labelledby="wallet-heading">
              <div className="nv-atlas-detail-top">
                <h3 id="wallet-heading" className="nv-atlas-label"><Wallet size={19} aria-hidden="true" /> My credits</h3>
                <button type="button" className="nv-atlas-icon-button" onClick={() => setBalanceVisible((visible) => !visible)}
                  aria-label="Hide credit balances" aria-pressed={!balanceVisible} title={balanceVisible ? 'Hide credit balances' : 'Show credit balances'}>
                  {balanceVisible ? <Eye size={18} aria-hidden="true" /> : <EyeOff size={18} aria-hidden="true" />}
                </button>
              </div>
              <div className="nv-atlas-balances" aria-live="polite">
                {!ownedSummary ? <p>Credit balance unavailable</p> : walletBalances.length ? (
                  walletBalances.slice(0, 3).map((item) => (
                    <div key={item.currency}>
                      <span>{item.currency}</span>
                      <strong>{balanceVisible ? `${Number(item.available).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} credits` : '••••••'}</strong>
                    </div>
                  ))
                ) : <p>No credit balances available</p>}
              </div>
              <button type="button" className="nv-atlas-text-button" onClick={goToWallet}>Manage credits <ArrowUpRight size={16} aria-hidden="true" /></button>
            </section>
        </div>
      </section>
    </div>
  );
};
