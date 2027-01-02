import React, { useRef, useState } from 'react';
import { AudioLines, Clock3, Users, Video, Phone, Trash2, ArrowUpRight, Radio, Check, Award, MessageCircle, Search, X, MessageSquareText } from 'lucide-react';
import { useNanivio } from '../../context/NanivioContext';
import { CallLogRecord, Participant } from '../../types';
import { PhoneDialerModal } from './PhoneDialerModal';
import { lookupNanivioUser, normalizeNanivioNumber } from '../../utils/userLookup';
import { aggregateRecentCommunications } from '../../lib/recentCommunication';

type CallsSection = 'keypad' | 'history' | 'recent' | 'contacts' | 'groups' | 'specialists';
const directions = ['all', 'missed', 'outgoing', 'incoming'] as const;

export const CommunicationSpaceView: React.FC = () => {
  const {
    currentUser, authUser, callLogs, clearCallLogs, contacts, experts, start1on1Call, startGroupCall,
    adminFeatures, startDirectChatWithUser, setActiveTab, conversations, messages, setActiveConversationId,
  } = useNanivio();
  const [section, setSection] = useState<CallsSection>('history');
  const [direction, setDirection] = useState<(typeof directions)[number]>('all');
  const history = callLogs.filter(log => direction === 'all' || log.direction === direction).sort((a, b) => b.timestamp - a.timestamp);
  const [selected, setSelected] = useState<string[]>([]);
  const [groupGuests, setGroupGuests] = useState<Participant[]>([]);
  const [groupLookup, setGroupLookup] = useState('');
  const [groupLookupPending, setGroupLookupPending] = useState(false);
  const groupLookupInFlight = useRef(false);
  const [groupMode, setGroupMode] = useState<'audio' | 'video'>('audio');
  const [groupError, setGroupError] = useState('');
  const audioEnabled = adminFeatures?.audioCallsEnabled !== false;
  const videoEnabled = adminFeatures?.videoCallsEnabled !== false;
  const recentCommunications = aggregateRecentCommunications({
    callLogs,
    conversations,
    messages,
    selfIds: [currentUser?.id, authUser?.id],
    selfNumbers: [currentUser?.nvId, currentUser?.nanivioNumber, authUser?.nvId],
  });
  const startRecentCall = (record: Pick<CallLogRecord, 'participantId' | 'participantNvId' | 'participantName' | 'participantAvatar'>, type: 'audio' | 'video') => {
    const id = record.participantId || record.participantNvId;
    if (!id || (type === 'audio' ? !audioEnabled : !videoEnabled)) return;
    start1on1Call({
      id,
      nvId: record.participantNvId,
      name: record.participantName,
      avatar: record.participantAvatar || '',
      initials: record.participantName.slice(0, 2).toUpperCase(),
      myLanguage: currentUser.myLanguage || 'en',
      role: 'user',
    }, type);
  };
  const startRecentChat = (record: (typeof recentCommunications)[number]) => {
    const id = record.participantId || record.participantNvId;
    if (!id) return;
    const convId = startDirectChatWithUser({
      id,
      nvId: record.participantNvId,
      name: record.participantName,
      avatar: record.participantAvatar || '',
      initials: record.participantName.slice(0, 2).toUpperCase(),
      myLanguage: currentUser.myLanguage || 'en',
      role: 'user',
    });
    if (convId) setActiveConversationId(convId);
    setActiveTab('chat');
  };
  const formatActivityTime = (timestamp?: number) => timestamp
    ? new Date(timestamp).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    : '';
  const nav = [
    { id: 'history' as const, label: 'History', icon: Clock3 },
    { id: 'keypad' as const, label: 'Keypad', icon: Phone },
    { id: 'recent' as const, label: 'Recent', icon: MessageCircle },
    { id: 'contacts' as const, label: 'Contacts', icon: Users },
    { id: 'groups' as const, label: 'Groups', icon: Users },
    { id: 'specialists' as const, label: 'Specialists', icon: Award },
  ];

  const isCurrentUser = (candidate: { id?: string; nvId?: string; nanivioNumber?: string }) => {
    const selfIds = [currentUser?.id, authUser?.id].filter(Boolean);
    const selfNumbers = [currentUser?.nvId, currentUser?.nanivioNumber, authUser?.nvId].filter(Boolean).map((value) => normalizeNanivioNumber(value!));
    const candidateNumber = normalizeNanivioNumber(candidate.nvId || candidate.nanivioNumber || '');
    return (!!candidate.id && selfIds.includes(candidate.id)) || (!!candidateNumber && selfNumbers.includes(candidateNumber));
  };
  const toggleContact = (id: string) => {
    const contact = contacts.find((item) => item.id === id);
    if (!contact || isCurrentUser({ id: contact.id, nvId: contact.nvId || contact.nanivioNumber })) {
      setGroupError('You cannot add yourself to a group call.');
      return;
    }
    if (groupGuests.some((guest) => guest.id === id)) {
      setGroupError('This member is already in the group.');
      return;
    }
    setGroupError('');
    setSelected((items) => items.includes(id) ? items.filter((item) => item !== id) : [...items, id]);
  };
  const startGroup = () => {
    const staged: Participant[] = [...contacts.filter((contact) => selected.includes(contact.id) && !isCurrentUser({ id: contact.id, nvId: contact.nvId || contact.nanivioNumber })).map((contact) => ({
      id: contact.id,
      name: contact.name,
      avatar: contact.avatar,
      initials: contact.initials || contact.name.slice(0, 2).toUpperCase(),
      myLanguage: contact.preferredLanguage || contact.language || 'en',
      role: 'user',
    })), ...groupGuests.filter((guest) => !isCurrentUser(guest))];
    const members = [...new Map(staged.map((member) => [normalizeNanivioNumber(member.nvId || member.nanivioNumber || '') || member.id, member])).values()];
    if (!members.length) { setGroupError('Choose one or more saved contacts to start a group call.'); return; }
    if ((groupMode === 'audio' && !audioEnabled) || (groupMode === 'video' && !videoEnabled)) return;
    setGroupError('');
    startGroupCall(members, groupMode);
  };
  const findGroupGuest = async (event: React.FormEvent) => {
    event.preventDefault();
    const value = groupLookup.trim();
    if (!value || groupLookupInFlight.current) return;
    groupLookupInFlight.current = true;
    setGroupLookupPending(true);
    setGroupError('');
    try {
      const user = await lookupNanivioUser(value);
      if (!user) {
        setGroupError(`No Nanivio member found for “${value}”.`);
        return;
      }
      if (isCurrentUser(user)) {
        setGroupError('You cannot add yourself to a group call.');
        return;
      }
      const userNumber = normalizeNanivioNumber(user.nvId || user.nanivioNumber || '');
      const alreadyAdded = selected.includes(user.id)
        || contacts.some((contact) => selected.includes(contact.id) && contact.id === user.id)
        || (!!userNumber && contacts.some((contact) => selected.includes(contact.id) && normalizeNanivioNumber(contact.nvId || contact.nanivioNumber || '') === userNumber))
        || groupGuests.some((person) => person.id === user.id || (!!userNumber && normalizeNanivioNumber(person.nvId || person.nanivioNumber || '') === userNumber));
      if (alreadyAdded) {
        setGroupError(`${user.name} is already in this group.`);
        return;
      }
      setGroupGuests((guests) => [...guests, {
        id: user.id,
        name: user.name,
        avatar: user.avatar,
        initials: user.initials || user.name.slice(0, 2).toUpperCase(),
        myLanguage: user.myLanguage || 'en',
        role: 'user',
      }]);
      setGroupLookup('');
    } catch {
      setGroupError('Nanivio directory is unavailable. Try again shortly.');
    } finally {
      groupLookupInFlight.current = false;
      setGroupLookupPending(false);
    }
  };
  return (
    <div className="nv-calls-page">
      <header className="nv-calls-heading">
        <div className="nv-calls-title"><span className="nv-call-mark"><Phone size={18} /></span><div><h1>Calls</h1></div></div>
        <div className="nv-calls-line"><span>YOUR LINE</span><strong>{currentUser?.nvId || currentUser?.nanivioNumber || 'Not assigned'}</strong></div>
      </header>
      <nav className="nv-call-tabs" aria-label="Calls">
        {nav.map(({ id, label, icon: Icon }) => <button key={id} aria-current={section === id ? 'page' : undefined} onClick={() => setSection(id)} className={section === id ? 'is-active' : ''}><Icon size={16} /><span>{label}</span>{id === 'history' && callLogs.some((log) => log.direction === 'missed') && <i className="nv-missed-dot" aria-label="Missed calls" />}</button>)}
      </nav>
      {section === 'keypad' && <section className="nv-call-stage">
        <div className="nv-call-stage-copy"><span className="nv-section-index">01 / DIRECT CONNECTION</span><h2>Type a number.<br /><em>Hear a voice.</em></h2><p>Reach Nanivio members by their number. Your recent calls and saved contacts are close at hand.</p><div className="nv-call-capability"><span className={audioEnabled ? 'available' : 'unavailable'}><AudioLines size={15} /> Audio {audioEnabled ? 'available' : 'off'}</span><span className={videoEnabled ? 'available' : 'unavailable'}><Video size={15} /> Video {videoEnabled ? 'available' : 'off'}</span></div></div>
        <PhoneDialerModal isOpen onClose={() => {}} presentation="inline" />
      </section>}
      {section === 'history' && <section className="nv-calls-content">
        <div className="nv-content-heading"><h2>Calls History</h2>{callLogs.length > 0 && <button className="nv-danger-quiet" onClick={clearCallLogs}><Trash2 size={15} /> Clear history</button>}</div>
        <div role="group" aria-label="Filter call history" className="mb-3 flex flex-wrap gap-1">
          {directions.map(filter => <button key={filter} type="button" onClick={() => setDirection(filter)} aria-pressed={direction === filter} className={`min-h-11 rounded-full px-3 text-sm font-bold capitalize focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${filter === direction ? 'bg-[#0754cc] text-white' : 'bg-[#e7f1ff] text-[#0c3476]'}`}>{filter}</button>)}
        </div>
        <div className="divide-y divide-[#dce7f5]">
          {!history.length && <p className="p-4 text-sm text-[#415579]">No {direction === 'all' ? 'saved' : direction} calls yet.</p>}
          {history.map(log => (
            <article key={log.id} className="flex min-h-16 items-center gap-3 py-2.5 text-[#0a214d]">
              <span className={`grid size-11 shrink-0 place-items-center rounded-full ${log.direction === 'missed' ? 'bg-[#fce4eb] text-[#a1173b]' : 'bg-[#e0edff] text-[#0b4599]'}`}>
                {log.callType === 'video' ? <Video size={19} aria-hidden="true" /> : <Phone size={19} aria-hidden="true" />}
              </span>
              <div className="min-w-0 flex-1"><h3 className="break-words text-sm font-bold">{log.participantName}</h3><p className="text-sm capitalize text-[#415579]">{log.direction} · {formatActivityTime(log.timestamp)}</p></div>
              <button type="button" aria-label={`Call ${log.participantName} back by ${log.callType}`} disabled={!(log.participantId || log.participantNvId) || (log.callType === 'video' ? !videoEnabled : !audioEnabled)} onClick={() => startRecentCall(log, log.callType)} className="grid size-11 shrink-0 place-items-center rounded-full bg-[#e7f1ff] text-[#0c3476] hover:bg-[#cfe3ff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-50"><Phone size={18} aria-hidden="true" /></button>
            </article>
          ))}
        </div>
      </section>}
      {section === 'recent' && <section className="nv-calls-content">
        <div className="nv-content-heading"><div><span className="nv-section-index">YOUR COMMUNICATIONS</span><h2>Recent conversations</h2><p className="nv-recent-note">Call counts reflect saved history. Unread totals count messages.</p></div>{callLogs.length > 0 && <button className="nv-danger-quiet" onClick={clearCallLogs}><Trash2 size={15} /> Clear history</button>}</div>
        {!recentCommunications.length ? <div className="nv-call-empty"><Clock3 size={24} /><strong>No recent communications</strong><p>Calls and direct conversations will appear here when you connect with someone.</p><button onClick={() => setSection('keypad')}>Open keypad <ArrowUpRight size={15} /></button></div> :
          <div className="nv-history-list">{recentCommunications.map((record) => {
            const hasContactRoute = Boolean(record.participantId || record.participantNvId);
            const latestActivity = record.latestTimestamp ? formatActivityTime(record.latestTimestamp) : '';
            return <article className="nv-history-row nv-recent-row" key={record.key}>
              <span className={`nv-history-icon ${record.missedCount ? 'missed' : ''}`} aria-hidden="true"><Radio size={17} /></span>
              <div className="nv-history-person nv-recent-person">
                <strong>{record.participantName}</strong>
                <small>{record.participantNvId || 'Nanivio contact'}{latestActivity ? ` · Latest ${latestActivity}` : ''}</small>
                <div className="nv-recent-counts" aria-label="Communication activity">
                  <span><Phone size={12} /> {record.audioCount} audio</span>
                  <span><Video size={12} /> {record.videoCount} video</span>
                  <span className={record.unreadCount ? 'has-unread' : ''}><MessageSquareText size={12} /> {record.unreadCount} unread {record.unreadCount === 1 ? 'message' : 'messages'}</span>
                  {record.missedCount > 0 && <span className="has-missed">{record.missedCount} missed ({record.missedAudioCount} audio, {record.missedVideoCount} video)</span>}
                </div>
                <div className="nv-recent-times">
                  {record.latestAudioTimestamp && <span>Audio {formatActivityTime(record.latestAudioTimestamp)}</span>}
                  {record.latestVideoTimestamp && <span>Video {formatActivityTime(record.latestVideoTimestamp)}</span>}
                  {record.latestChatTimestamp && <span>Chat {formatActivityTime(record.latestChatTimestamp)}</span>}
                  {record.latestMissedTimestamp && <span>Missed {formatActivityTime(record.latestMissedTimestamp)}</span>}
                </div>
              </div>
              <div className="nv-recent-actions" aria-label={`Contact ${record.participantName}`}>
                <button disabled={!hasContactRoute || !audioEnabled} aria-label={`Audio call ${record.participantName}`} onClick={() => startRecentCall(record, 'audio')}><Phone size={15} /><span>Audio call</span></button>
                <button disabled={!hasContactRoute || !videoEnabled} aria-label={`Video call ${record.participantName}`} onClick={() => startRecentCall(record, 'video')}><Video size={15} /><span>Video call</span></button>
                <button disabled={!hasContactRoute} aria-label={`Chat back with ${record.participantName}`} onClick={() => startRecentChat(record)}><MessageCircle size={15} /><span>Chat back</span></button>
              </div>
            </article>;
          })}</div>}
      </section>}
      {section === 'contacts' && <section className="nv-calls-content">
        <div className="nv-content-heading"><div><span className="nv-section-index">SAVED PEOPLE</span><h2>Contacts</h2></div><span className="nv-history-time">{contacts.length} saved</span></div>
        {!contacts.length ? <div className="nv-call-empty"><Users size={24} /><strong>Your contacts live here</strong><p>Saved Nanivio contacts appear here for quick calling and chat.</p></div> : <div className="nv-specialists-list">{contacts.map((contact) => <article key={contact.id}>
          <span className="nv-contact-initials">{contact.initials || contact.name.slice(0, 2).toUpperCase()}</span><div className="nv-contact-meta"><strong>{contact.name}</strong><small>{contact.nvId || contact.nanivioNumber || 'Nanivio contact'}</small></div>
          <button disabled={!audioEnabled} aria-label={`Audio call ${contact.name}`} onClick={() => audioEnabled && start1on1Call(contact, 'audio')}><Phone size={15} /></button>
          <button disabled={!videoEnabled} aria-label={`Video call ${contact.name}`} onClick={() => videoEnabled && start1on1Call(contact, 'video')}><Video size={15} /></button>
          <button aria-label={`Chat with ${contact.name}`} onClick={() => startDirectChatWithUser({
            ...contact,
            myLanguage: contact.preferredLanguage || contact.language || 'en',
            role: 'user',
          })}><MessageCircle size={15} /></button>
        </article>)}</div>}
      </section>}
      {section === 'groups' && <section className="nv-calls-content">
        <div className="nv-content-heading"><div><span className="nv-section-index">TOGETHER, LIVE</span><h2>Start a group call</h2></div></div>
        <p className="nv-tool-intro">Select people from your saved contacts. Group calls use your existing Nanivio calling controls.</p>
        <form className="nv-group-lookup" onSubmit={findGroupGuest}>
          <Search size={16} />
          <input aria-label="Add group participant by Nanivio ID" value={groupLookup} onChange={(event) => setGroupLookup(event.target.value)} placeholder="Add a member by Nanivio ID" />
          <button disabled={!groupLookup.trim() || groupLookupPending} type="submit">{groupLookupPending ? 'Looking…' : 'Find'}</button>
        </form>
        <div className="nv-mode-select" role="group" aria-label="Call type">
          <button className={groupMode === 'audio' ? 'is-active' : ''} disabled={!audioEnabled} onClick={() => setGroupMode('audio')}><AudioLines size={16} /> Audio</button>
          <button className={groupMode === 'video' ? 'is-active' : ''} disabled={!videoEnabled} onClick={() => setGroupMode('video')}><Video size={16} /> Video</button>
        </div>
        {!contacts.length ? <div className="nv-call-empty"><Users size={24} /><strong>No saved contacts</strong><p>Add people in Contacts before starting a group call.</p></div> : <div className="nv-group-contacts">{contacts.map((contact) => {
          const isSelf = isCurrentUser({ id: contact.id, nvId: contact.nvId || contact.nanivioNumber });
          const contactNumber = normalizeNanivioNumber(contact.nvId || contact.nanivioNumber || '');
          const isGuest = groupGuests.some((guest) => guest.id === contact.id || (!!contactNumber && normalizeNanivioNumber(guest.nvId || guest.nanivioNumber || '') === contactNumber));
          return <button className={selected.includes(contact.id) ? 'is-selected' : ''} key={contact.id} disabled={isSelf || isGuest} aria-label={isSelf ? `${contact.name}, your account` : isGuest ? `${contact.name}, already added` : contact.name} onClick={() => toggleContact(contact.id)}><span className="nv-contact-initials">{contact.initials || contact.name.slice(0, 2).toUpperCase()}</span><span className="nv-contact-meta"><strong>{contact.name}</strong><small>{isSelf ? 'Your account' : contact.nvId || contact.nanivioNumber || 'Nanivio contact'}</small></span><span className="nv-check">{selected.includes(contact.id) && <Check size={15} />}</span></button>;
        })}</div>}
        {groupGuests.length > 0 && <div className="nv-group-guests">{groupGuests.map((guest) => <span key={guest.id}>{guest.name}<button type="button" aria-label={`Remove ${guest.name}`} onClick={() => setGroupGuests((items) => items.filter((item) => item.id !== guest.id))}><X size={13} /></button></span>)}</div>}
        {groupError && <p className="nv-group-error" role="alert">{groupError}</p>}
        <button className="nv-group-launch" disabled={groupLookupPending || selected.length + groupGuests.length === 0 || (groupMode === 'audio' ? !audioEnabled : !videoEnabled)} onClick={startGroup}><Phone size={16} /> Start {groupMode} call <span>{selected.length + groupGuests.length || ''}</span></button>
      </section>}
      {section === 'specialists' && <section className="nv-calls-content">
        <div className="nv-content-heading"><div><span className="nv-section-index">PEOPLE WITH EXPERTISE</span><h2>Live specialists</h2></div></div>
        {!experts.length ? <div className="nv-call-empty"><Award size={24} /><strong>No specialists to show</strong><p>Available specialists will appear here when the directory has listings.</p></div> : <div className="nv-specialists-list">{experts.map((expert) => {
          const canCall = audioEnabled && expert.isOnline && expert.availableFor.includes('audio');
          return <article key={expert.id}><span className="nv-contact-initials">{expert.initials || expert.name.slice(0, 2).toUpperCase()}</span><div className="nv-contact-meta"><strong>{expert.name}</strong><small>{expert.title} · {canCall ? 'Available for audio' : 'Audio unavailable'}</small></div><button disabled={!canCall} aria-label={`${canCall ? 'Call' : 'Audio unavailable for'} ${expert.name}`} onClick={() => canCall && start1on1Call(expert, 'audio', true, expert)}><Phone size={15} /></button></article>;
        })}</div>}
      </section>}
    </div>
  );
};
