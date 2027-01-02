import React, { useId, useRef, useState } from 'react';
import {
  ArrowLeft, BadgeCheck, Bell, Bot, Camera, ChevronRight, CircleHelp, Crown, Fingerprint,
  Globe2, Info, LogOut, Mail, MessageSquare, Pause, Phone, Play, ShieldCheck, Sparkles, User, Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useNanivio } from '../../context/NanivioContext';
import { ALL_COUNTRY_CALLING_CODES } from '../../data/countryCallingCodes';
import { NanivioOfficialCard } from '../common/NanivioOfficialCard';
import { SettingsModal } from '../settings/SettingsModal';

const card = 'rounded-[1.65rem] border border-[#d1e0f1] bg-white shadow-[0_10px_28px_#123b8217]';
const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0057d6]';
const primary = `inline-flex min-h-11 items-center justify-center rounded-full bg-[#0754cc] px-5 py-2 text-center text-sm font-bold text-white hover:bg-[#063d9a] ${focus}`;
const tagline = 'Connect. Communicate. Belong.';

function GlobeArt({ className, paused }: { className: string; paused: boolean }) {
  const id = useId();
  return (
    <svg aria-hidden="true" viewBox="0 0 240 180" className={`pointer-events-none absolute ${className}`}>
      <defs>
        <radialGradient id={id} cx=".38" cy=".23" r=".76">
          <stop offset="0" stopColor="#50b6ff" />
          <stop offset=".53" stopColor="#115ab9" />
          <stop offset="1" stopColor="#06265e" />
        </radialGradient>
        <clipPath id={`${id}-edge`}><circle cx="126" cy="94" r="78" /></clipPath>
        <path id={`${id}-land`} d="m45 48 26-13 23 3 13-10 17 8-8 12-19 3-9 19-16 2-7 18 13 11 13-1 11 11 19 6 4 13-15 12-7 21-12-6-9-24-17-12-8-27-13-13Zm101-11 19-15 19 10 38 19 4 17-23 17-12-7-12 14-18-5-4 10 13 13-7 24-12 11-11-10-5-21-15-19 11-13 17 2 9-7-10-9-14 7-2-14 12-10Zm46 81 15-4 14 14-4 14-24 3-9-12Z" />
      </defs>
      <circle cx="126" cy="94" r="81" fill="none" stroke="#45afff" strokeOpacity=".35" strokeWidth="5" />
      <circle cx="126" cy="94" r="78" fill={`url(#${id})`} stroke="#83d7ff" strokeWidth="1.5" />
      <g clipPath={`url(#${id}-edge)`}>
        <g fill="#acdfff" fillOpacity=".64" className="motion-safe:animate-[nv-profile-globe-rotation_18s_linear_infinite]" style={{ animationPlayState: paused ? 'paused' : 'running' }}>
          <use href={`#${id}-land`} x={-180} />
          <use href={`#${id}-land`} />
          <use href={`#${id}-land`} x={180} />
        </g>
        <g fill="none" stroke="#a0e4ff" strokeOpacity=".42">
          <ellipse cx="126" cy="94" rx="36" ry="78" transform="rotate(-19 126 94)" />
          <ellipse cx="126" cy="94" rx="62" ry="78" transform="rotate(-19 126 94)" />
          <path d="M49 81q72-37 154-13M48 105q83-38 158-12M57 133q71-32 142-15" />
        </g>
      </g>
      <ellipse cx="125" cy="99" rx="105" ry="24" transform="rotate(-22 125 99)" fill="none" stroke="#7bd6ff" strokeOpacity=".65" />
      <circle cx="57" cy="110" r="3" fill="#d1f5ff" /><circle cx="184" cy="64" r="3" fill="#d1f5ff" />
    </svg>
  );
}

function SettingsRow({ icon: Icon, label, description, onClick }: {
  icon: LucideIcon; label: string; description: string; onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className={`grid min-h-[4.25rem] w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b border-[#dce7f5] py-2.5 text-left last:border-b-0 hover:bg-[#f5f9ff] sm:gap-4 ${focus}`}>
      <span className="grid size-11 shrink-0 place-items-center rounded-[.95rem] bg-[#dfedfd] text-[#083477]"><Icon aria-hidden="true" size={22} strokeWidth={2.5} /></span>
      <span className="min-w-0"><span className="block text-base font-extrabold leading-tight text-[#081d48]">{label}</span><span className="mt-0.5 block text-sm leading-snug text-[#415579]">{description}</span></span>
      <ChevronRight aria-hidden="true" className="size-5 text-[#0b3370]" />
    </button>
  );
}

type Page = 'profile' | 'privacy' | 'notifications' | 'calls' | 'chat' | 'help' | 'about';
type Preference = 'privacy' | 'notifications' | 'data' | 'language' | 'security' | 'account' | 'about';
const titles: Record<Page, string> = {
  profile: 'My Profile', privacy: 'Privacy & Security', notifications: 'Notifications',
  calls: 'Calls Settings', chat: 'Chat Settings', help: 'Help & Support', about: 'About Nanivio',
};

export function ProfileDashboard({ planName, planActive, nvId, children }: React.PropsWithChildren<{
  planName?: string; planActive: boolean; nvId: string;
}>) {
  const {
    currentUser, authUser, signOut, setActiveTab, setIsEditProfileModalOpen, setSettingsActiveTab,
    setPendingBillingAction, adminFeatures, isAdmin,
  } = useNanivio();
  const [page, setPage] = useState<Page | null>(null);
  const [preference, setPreference] = useState<Preference | null>(null);
  const [failedAvatar, setFailedAvatar] = useState<string | null>(null);
  const [globePaused, setGlobePaused] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const name = authUser?.displayName || currentUser.name || 'Nanivio member';
  const phone = authUser?.phoneNumber;
  const countryRaw = authUser?.country || currentUser.country || '';
  const country = ALL_COUNTRY_CALLING_CODES.find(c => [c.name.toLowerCase(), c.code.toLowerCase()].includes(countryRaw.toLowerCase()));
  const avatar = currentUser.avatar;
  const verified = authUser?.verificationStatus === 'VERIFIED';
  const open = (next: Page, section: Preference | null = null) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setPage(next);
    setPreference(section);
    if (section) setSettingsActiveTab(section);
    requestAnimationFrame(() => heading.current?.focus());
  };
  const back = () => {
    setPage(null); setPreference(null);
    requestAnimationFrame(() => {
      const target = opener.current?.isConnected ? opener.current : heading.current;
      target?.focus();
    });
  };
  const selectPreference = (section: Preference) => {
    setSettingsActiveTab(section); setPreference(section);
  };
  const plans = () => { setPendingBillingAction({ subTab: 'plans' }); setActiveTab('billing'); };
  const rows = [
    { icon: User, label: titles.profile, description: 'View and edit your details', onClick: () => open('profile') },
    { icon: ShieldCheck, label: titles.privacy, description: 'Manage your privacy settings', onClick: () => open('privacy', 'privacy') },
    { icon: Bell, label: titles.notifications, description: 'Control your alerts', onClick: () => open('notifications', 'notifications') },
    { icon: Phone, label: titles.calls, description: 'Voice and video preferences', onClick: () => open('calls', 'data') },
    { icon: MessageSquare, label: titles.chat, description: 'Customize your chat experience', onClick: () => open('chat', 'privacy') },
    { icon: Wallet, label: 'Wallet & Payments', description: 'Manage your payments', onClick: () => setActiveTab('billing') },
    { icon: CircleHelp, label: titles.help, description: 'Get help or contact us', onClick: () => open('help') },
    { icon: Info, label: titles.about, description: 'App version and more', onClick: () => open('about') },
  ];
  const photo = (
    <div className="relative shrink-0">
      <div className="grid size-[4.5rem] place-items-center overflow-hidden rounded-full border-[3px] border-[#0561d7] bg-gradient-to-br from-[#80b9f7] to-[#dceeff] text-xl font-black text-[#102f66] sm:size-24">
        {avatar && avatar !== failedAvatar ? <img src={avatar} alt="" referrerPolicy="no-referrer" onError={() => setFailedAvatar(avatar)} className="size-full object-cover" /> : (currentUser.initials || name.slice(0, 2).toUpperCase())}
      </div>
      <button type="button" aria-label="Edit profile photo" onClick={() => setIsEditProfileModalOpen(true)} className={`nv-blue-button absolute -right-2 -bottom-2 grid size-11 place-items-center rounded-full border-[3px] border-white bg-[#062453] text-white ${focus}`}><Camera aria-hidden="true" size={18} /></button>
    </div>
  );

  return (
    <div className="relative mx-auto w-full max-w-[45rem] overflow-hidden rounded-b-[2rem] bg-gradient-to-b from-[#deefff] via-[#f6faff] to-[#e5f2ff] pb-5 text-[#0a214d]">
      {page ? (
        <div className="space-y-4 p-3 sm:p-5">
          <header className={`${card} flex min-h-14 items-center gap-2 px-2`}>
            <button type="button" aria-label="Back to Profile" onClick={back} className={`grid size-11 shrink-0 place-items-center rounded-full hover:bg-[#e6f0fd] ${focus}`}><ArrowLeft aria-hidden="true" size={22} /></button>
            <h1 tabIndex={-1} ref={heading} className="text-xl font-extrabold">{titles[page]}</h1>
          </header>
          {page === 'profile' && (
            <section className={`${card} space-y-5 p-4 sm:p-6`}>
              <div className="flex flex-col items-center gap-4 text-center">{photo}<h2 className="break-all text-2xl font-black">{name} {verified && <BadgeCheck aria-label="Verified account" className="inline size-5 text-[#0754cc]" />}</h2></div>
              <dl>
                {[
                  { icon: Phone, label: 'Phone Number', value: phone },
                  { icon: Mail, label: 'Email', value: authUser?.email || currentUser.email },
                  { icon: Globe2, label: 'Country', value: country?.name || countryRaw },
                  { icon: Fingerprint, label: 'NV Number', value: nvId },
                ].map(({ icon: Icon, label, value }) => <div key={label} className="flex items-center gap-3 border-b border-[#dce7f5] py-3"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#dfedfd]"><Icon aria-hidden="true" size={20} /></span><div className="min-w-0"><dt className="text-sm font-bold">{label}</dt><dd className="break-words text-sm text-[#415579]">{value || 'Not added'}</dd></div></div>)}
              </dl>
              <button type="button" className={`${primary} w-full`} onClick={() => setIsEditProfileModalOpen(true)}>Edit Profile</button>
            </section>
          )}
          {page === 'privacy' && (
            <section aria-label="Privacy categories" className={`${card} px-3 sm:px-5`}>
              <SettingsRow icon={ShieldCheck} label="Account Privacy" description="Control who can see your profile" onClick={() => selectPreference('privacy')} />
              <SettingsRow icon={Fingerprint} label="Account Security" description="Review devices and security options" onClick={() => selectPreference('security')} />
              <SettingsRow icon={Globe2} label="Data Usage" description="Manage data consumption" onClick={() => selectPreference('data')} />
              <SettingsRow icon={User} label="Account & Data" description="Manage deactivation and deletion" onClick={() => selectPreference('account')} />
            </section>
          )}
          {(page === 'calls' || page === 'chat') && (
            <section className={`${card} px-3 sm:px-5`}>
              <SettingsRow icon={Bell} label={`${page === 'calls' ? 'Call' : 'Message'} Notifications`} description="Manage sounds and alerts" onClick={() => selectPreference('notifications')} />
              <SettingsRow icon={page === 'calls' ? Phone : ShieldCheck} label={page === 'calls' ? 'Voice and Video Data' : 'Chat Privacy'} description={page === 'calls' ? 'Manage call quality and data use' : 'Manage read receipts and visibility'} onClick={() => selectPreference(page === 'calls' ? 'data' : 'privacy')} />
              <SettingsRow icon={Globe2} label="Language" description="Manage language preferences" onClick={() => selectPreference('language')} />
            </section>
          )}
          {preference && <SettingsModal key={preference} inline />}
          {page === 'help' && (
            <>
              <section className={`${card} divide-y divide-[#dce7f5] px-4`}>
                {[
                  ['Malvi can’t hear me', 'Allow microphone access for Nanivio in your browser. Open Malvi and try voice only to check whether the issue also happens without video.'],
                  ['Malvi video won’t start', 'Try the live avatar again and note the support code if it fails. Share that code and your browser name with support.'],
                  ['Where can I check my plan?', 'Open Wallet & Payments from Profile to check your subscription, balance and transaction history.'],
                ].map(([question, answer]) => <details key={question} className="py-1"><summary className={`min-h-11 cursor-pointer py-3 text-sm font-bold ${focus}`}>{question}</summary><p className="pb-3 text-sm leading-relaxed text-[#415579]">{answer}</p></details>)}
              </section>
              <NanivioOfficialCard />
            </>
          )}
          {page === 'about' && (
            <section className={`${card} space-y-4 p-5`}>
              <div className="text-center"><img src="/brand/nanivio-emblem.png" alt="" className="mx-auto size-20 object-contain" /><h2 className="text-3xl font-black">Nanivio</h2><p className="text-sm text-[#415579]">{tagline}</p></div>
              <p className="text-sm leading-relaxed text-[#415579]">Nanivio brings people closer through chat, calls, and language translation.</p>
              <SettingsRow icon={Info} label="App information" description="Version, company and platform details" onClick={() => selectPreference('about')} />
              <SettingsRow icon={ShieldCheck} label="Privacy & Security" description="Manage your account privacy" onClick={() => open('privacy', 'privacy')} />
              <SettingsRow icon={CircleHelp} label="Contact Us" description="Find official Nanivio contact details" onClick={() => open('help')} />
            </section>
          )}
        </div>
      ) : (
        <>
          <header className="nv-blue-panel relative isolate flex min-h-36 items-start justify-between gap-1 overflow-hidden rounded-b-[2.5rem] bg-gradient-to-br from-[#064dba] via-[#061d50] to-[#071e51] px-4 pt-6 text-white sm:min-h-44 sm:px-7 sm:pt-9">
            <GlobeArt className="-right-6 -bottom-14 -z-10 w-48 sm:w-64" paused={globePaused} />
            <div className="flex items-center gap-2">
              <img src="/brand/nanivio-emblem.png" alt="" className="size-12 shrink-0 object-contain sm:size-16" />
              <div><h1 ref={heading} tabIndex={-1} className="text-3xl font-black leading-none tracking-tight text-white sm:text-4xl">Nanivio<span className="sr-only"> Profile</span></h1><p className="mt-1.5 text-sm text-blue-50">{tagline}</p></div>
            </div>
            <div className="grid shrink-0 gap-0.5">
              <button type="button" aria-label="Notifications" className="nv-blue-button grid size-11 place-items-center rounded-full bg-[#062357] text-white hover:bg-[#0b4294] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white" onClick={() => open('notifications', 'notifications')}><Bell aria-hidden="true" size={23} /></button>
              <button type="button" aria-label={globePaused ? 'Resume globe animation' : 'Pause globe animation'} className="nv-blue-button grid size-11 place-items-center rounded-full bg-[#062357] text-white hover:bg-[#0b4294] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white motion-reduce:hidden" onClick={() => setGlobePaused(value => !value)}>
                {globePaused ? <Play aria-hidden="true" size={17} /> : <Pause aria-hidden="true" size={17} />}
              </button>
            </div>
          </header>
          <div className="relative -mt-6 space-y-3 px-2.5 sm:space-y-4 sm:px-5">
            <section className={`${card} grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4 p-3 sm:gap-6 sm:p-5`} aria-label="Your account">
              {photo}
              <button type="button" onClick={() => open('profile')} className={`grid min-h-11 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-1 rounded-xl text-left ${focus}`}>
                <span className="min-w-0"><span className="block break-words text-lg font-black leading-tight sm:text-2xl">{name} {verified && <BadgeCheck aria-label="Verified account" className="inline size-5 text-[#0754cc]" />}</span>
                <span className="mt-1 block break-words text-sm text-[#415579] sm:text-base">{phone || 'No phone number added'}</span>
                <span className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded-full bg-[#e0edff] px-2.5 py-1 text-xs font-extrabold text-[#084aa7]"><Crown aria-hidden="true" size={15} className="shrink-0" /><span className="break-words">{planActive ? planName || 'Active plan' : 'Free plan'}</span></span></span>
                <ChevronRight aria-hidden="true" className="size-5 text-[#083477]" />
              </button>
            </section>
            <section className="nv-blue-panel relative isolate flex flex-wrap items-center gap-2 overflow-hidden rounded-[1.4rem] border border-[#1556a0] bg-gradient-to-r from-[#041e4e] via-[#082b65] to-[#053d88] p-3 text-white sm:flex-nowrap sm:gap-3 sm:p-4">
              <GlobeArt className="-right-3 -bottom-20 -z-10 w-40 opacity-65 sm:w-52" paused={globePaused} />
              <MessageSquare aria-hidden="true" className="size-6 shrink-0 sm:size-8" strokeWidth={2.5} />
              <div className="min-w-[10rem] flex-1"><h2 className="text-sm font-extrabold text-white sm:text-base">Stay connected with the world</h2><p className="text-sm text-blue-100">Chat, Call and Share on Nanivio</p></div>
              <button type="button" onClick={plans} className="nv-blue-button ml-auto flex min-h-11 shrink-0 items-center gap-1 rounded-full border border-white bg-[#062453] px-3 text-sm font-bold text-white hover:bg-[#104394] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">View Plan <ChevronRight size={16} aria-hidden="true" /></button>
            </section>
            <section className={`${card} px-3 pb-3 sm:px-5`} aria-label="Profile options">
              <div className="divide-y divide-[#dce7f5]">{rows.map(row => <div key={row.label}><SettingsRow {...row} /></div>)}</div>
              <button type="button" onClick={signOut} className={`mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-[#0754cc] px-3 text-base font-extrabold text-[#084aa7] hover:bg-[#e5f0ff] ${focus}`}><LogOut aria-hidden="true" size={21} /> Log Out</button>
            </section>
            <details className={`${card} px-4 py-1`}>
              <summary className={`min-h-11 cursor-pointer rounded-lg py-3 text-sm font-bold ${focus}`}>More Nanivio tools</summary>
              {adminFeatures.malviAiAssistantEnabled && <SettingsRow icon={Bot} label="Malvi" description="Open your AI assistant" onClick={() => setActiveTab('malvi')} />}
              <SettingsRow icon={Fingerprint} label="NV Number" description="Manage your Nanivio identity" onClick={() => setActiveTab('nvnumber')} />
              <SettingsRow icon={Sparkles} label="Services" description="Explore Nanivio services" onClick={() => setActiveTab('services')} />
              {isAdmin && <SettingsRow icon={ShieldCheck} label="Operations" description="Open the admin workspace" onClick={() => setActiveTab('admin')} />}
              {children}
            </details>
          </div>
        </>
      )}
    </div>
  );
}
