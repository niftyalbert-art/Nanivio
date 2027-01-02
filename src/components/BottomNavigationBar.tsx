import { House, MessagesSquare, Phone, UserRound, UsersRound } from 'lucide-react';
import { useNanivio } from '../context/NanivioContext';
import type { NavigationTab } from '../types';

const destinations = [
  { id: 'home', label: 'Home', icon: House },
  { id: 'chat', label: 'Chat', icon: MessagesSquare },
  { id: 'calls', label: 'Calls', icon: Phone },
  { id: 'contacts', label: 'Contacts', icon: UsersRound },
  { id: 'account', label: 'Profile', icon: UserRound },
] as const satisfies readonly { id: NavigationTab; label: string; icon: typeof House }[];

export function BottomNavigationBar() {
  const { activeTab, setActiveTab, callLogs, conversations } = useNanivio();
  const unread = conversations.reduce((count, conversation) => count + (conversation.unreadCount || 0), 0);
  const missed = callLogs.filter(call => call.direction === 'missed').length;

  return (
    <nav aria-label="Bottom navigation" className="pointer-events-none fixed inset-x-0 bottom-[max(.375rem,env(safe-area-inset-bottom))] z-40 mx-auto w-full px-1.5 lg:pl-[calc(226px+.375rem)]">
      <div className="pointer-events-auto mx-auto grid max-w-[44rem] grid-cols-5 items-stretch rounded-[1.7rem] border border-[#ccdff6] bg-white shadow-[0_7px_25px_#15468930]">
        {destinations.map(({ id, label, icon: Icon }, index) => {
          const active = activeTab === id;
          const badge = id === 'chat' ? unread : id === 'calls' ? missed : 0;
          return (
            <button key={id} id={`nav-tab-${id}`} type="button" data-nv-tap
              aria-current={active ? 'page' : undefined}
              aria-label={badge ? `${label}, ${badge} ${id === 'chat' ? 'unread messages' : 'missed calls'}` : label}
              onClick={() => setActiveTab(id)}
              className={`group relative flex min-h-[4.25rem] min-w-0 flex-col items-center justify-center gap-1 rounded-[1.6rem] px-0.5 pb-2 pt-1.5 text-sm font-extrabold focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0057d6] ${active ? 'bg-[#0757d8] text-white' : 'text-[#092858] hover:bg-[#eaf3ff]'} ${index > 0 && !active ? 'before:pointer-events-none before:absolute before:top-1/4 before:bottom-1/4 before:left-0 before:w-px before:bg-[#d7e5f7]' : ''}`}
            >
              <span className="relative"><Icon aria-hidden="true" className="size-[1.3rem] sm:size-6" strokeWidth={2.7} />
                {badge > 0 && <span aria-hidden="true" className="absolute -top-1.5 -right-3 grid h-5 min-w-5 place-items-center rounded-full bg-[#be143e] px-0.5 text-xs leading-none text-white ring-1 ring-white">{badge > 9 ? '9+' : badge}</span>}
              </span>
              <span className="leading-tight">{label}</span>
              {active && <span aria-hidden="true" className="absolute bottom-1.5 h-0.5 w-6 rounded-full bg-white" />}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
