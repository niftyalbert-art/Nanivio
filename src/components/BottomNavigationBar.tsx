import { Contact, MessageSquareText, Phone, Wallet } from 'lucide-react';
import { useNanivio } from '../context/NanivioContext';
import type { NavigationTab } from '../types';

// Follows the owner's supplied strip: four described keys and the blue Nanivio key.
const destinations = [
  { id: 'chat', label: 'Chat', hint: 'Instant messaging', icon: MessageSquareText },
  { id: 'calls', label: 'Calls', hint: 'Voice & video', icon: Phone },
  { id: 'contacts', label: 'Contacts', hint: 'Stay in touch', icon: Contact },
  { id: 'billing', label: 'Payments', hint: 'Secure & easy', icon: Wallet },
] as const satisfies readonly { id: NavigationTab; label: string; hint: string; icon: typeof Phone }[];

const focus = 'focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0057d6]';

export function BottomNavigationBar() {
  const { activeTab, setActiveTab, callLogs, conversations } = useNanivio();
  const unread = conversations.reduce((count, conversation) => count + (conversation.unreadCount || 0), 0);
  const missed = callLogs.filter(call => call.direction === 'missed').length;

  return (
    <nav aria-label="Bottom navigation" className="pointer-events-none fixed inset-x-0 bottom-[max(.375rem,env(safe-area-inset-bottom))] z-40 mx-auto w-full px-1.5 lg:pl-[calc(226px+.375rem)]">
      <div className="pointer-events-auto mx-auto flex max-w-[46rem] items-stretch rounded-[2rem] border border-[#ccdff6] bg-white shadow-[0_7px_25px_#15468930]">
        {destinations.map(({ id, label, hint, icon: Icon }, index) => {
          const active = activeTab === id;
          const badge = id === 'chat' ? unread : id === 'calls' ? missed : 0;
          return (
            <button key={id} id={`nav-tab-${id}`} type="button" data-nv-tap
              aria-current={active ? 'page' : undefined}
              aria-label={badge ? `${label}, ${badge} ${id === 'chat' ? 'unread messages' : 'missed calls'}` : label}
              onClick={() => setActiveTab(id)}
              className={`relative flex min-h-[4.5rem] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 py-1.5 text-center sm:flex-row sm:gap-2.5 sm:text-left ${index === 0 ? 'rounded-l-[2rem]' : 'before:absolute before:inset-y-1/4 before:left-0 before:w-px before:bg-[#cfdff5]'} ${active ? 'bg-[#e3efff] text-[#0757d8]' : 'text-[#092858] hover:bg-[#f1f7ff]'} ${focus}`}
            >
              <span className="relative"><Icon aria-hidden="true" className="size-6 sm:size-7" strokeWidth={2.6} />
                {badge > 0 && <span aria-hidden="true" className="absolute -top-1.5 -right-3 grid h-5 min-w-5 place-items-center rounded-full bg-[#be143e] px-0.5 text-xs leading-none text-white ring-1 ring-white">{badge > 9 ? '9+' : badge}</span>}
              </span>
              <span className="min-w-0">
                <span className="block text-[.8rem] font-extrabold leading-tight sm:text-sm">{label}</span>
                <span className="block text-[.6rem] font-medium leading-tight sm:text-xs">{hint}</span>
              </span>
            </button>
          );
        })}
        <button id="nav-tab-home" type="button" data-nv-tap aria-label="Nanivio home"
          aria-current={activeTab === 'home' ? 'page' : undefined}
          onClick={() => setActiveTab('home')}
          className={`nv-blue-key flex min-h-[4.5rem] w-[23%] shrink-0 flex-col items-center justify-center gap-0.5 rounded-l-[1.9rem] rounded-r-[2rem] sm:flex-row sm:gap-2 ${focus}`}
        >
          <img src="/brand/nanivio-emblem.png" alt="" className="size-8 rounded-full object-cover sm:size-10" />
          <span className="text-[.8rem] font-extrabold leading-tight sm:text-lg">Nanivio</span>
        </button>
      </div>
    </nav>
  );
}
