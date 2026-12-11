import React, { useState } from 'react';
import {
  Home, PhoneCall, MessageCircle, Sparkles, Wallet, Crown, LayoutGrid, User, Gem, LogOut,
  Phone, Star, ArrowRight, Camera, Mail, Globe, CalendarDays, Bell, Palette, Lock,
  ShieldCheck, KeyRound, MonitorSmartphone, History, Fingerprint, Copy, Check, PenLine, CheckCircle2,
} from 'lucide-react';
import { useNanivio } from '../../context/NanivioContext';
import { NanivioLogo } from '../common/NanivioLogo';
import { LangpretationIcon } from '../common/LangpretationIcon';
import { ALL_COUNTRY_CALLING_CODES } from '../../data/countryCallingCodes';
import type { NavigationTab } from '../../types';

interface ProfileDashboardProps {
  langpretationLabel: string;
  creditLabel: string;
  planName?: string;
  planActive: boolean;
  renewalAt?: number;
  appLanguageName: string;
  nvId: string;
}

type SettingsTab = 'privacy' | 'notifications' | 'language' | 'theme' | 'security';

const formatDate = (ms?: number, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' }) =>
  ms ? new Date(ms).toLocaleDateString(undefined, opts) : undefined;

export const ProfileDashboard: React.FC<ProfileDashboardProps> = ({
  langpretationLabel, creditLabel, planName, planActive, renewalAt, appLanguageName, nvId,
}) => {
  const {
    currentUser, authUser, signOut, setActiveTab, setIsEditProfileModalOpen,
    setIsSettingsModalOpen, setSettingsActiveTab, setIsLanguageModalOpen,
  } = useNanivio();
  const [copied, setCopied] = useState(false);

  const name = authUser?.displayName || currentUser.name || 'Nanivio member';
  const firstName = authUser?.firstName || name.split(' ')[0];
  const email = authUser?.email || currentUser.email;
  const phone = authUser?.phoneNumber || (currentUser as { phoneNumber?: string }).phoneNumber;
  const countryRaw = authUser?.country || currentUser.country || '';
  const country = ALL_COUNTRY_CALLING_CODES.find(
    (c) => c.name.toLowerCase() === countryRaw.toLowerCase() || c.code.toLowerCase() === countryRaw.toLowerCase(),
  );
  const memberSince = formatDate(authUser?.createdAt, { month: 'short', year: 'numeric' });
  const daysLeft = renewalAt ? Math.max(0, Math.ceil((renewalAt - Date.now()) / 86_400_000)) : undefined;
  const validity = daysLeft === undefined ? 'No plan' : daysLeft > 60 ? `${Math.round(daysLeft / 30)} Months` : `${daysLeft} Days`;
  const initials = currentUser.initials || name.slice(0, 2).toUpperCase();

  const openSettings = (tab: SettingsTab) => {
    setSettingsActiveTab(tab);
    setIsSettingsModalOpen(true);
  };
  const go = (tab: NavigationTab) => setActiveTab(tab);

  const nav: { label: string; icon: React.ReactNode; tab: NavigationTab }[] = [
    { label: 'Home', icon: <Home />, tab: 'home' },
    { label: 'Calls', icon: <PhoneCall />, tab: 'calls' },
    { label: 'Chat', icon: <MessageCircle />, tab: 'chat' },
    { label: 'Langpretation', icon: <LangpretationIcon size={22} />, tab: 'billing' },
    { label: 'Malvi', icon: <Sparkles />, tab: 'malvi' },
    { label: 'Wallet', icon: <Wallet />, tab: 'billing' },
    { label: 'Subscription', icon: <Crown />, tab: 'billing' },
    { label: 'More', icon: <LayoutGrid />, tab: 'services' },
  ];

  const stats = [
    { id: 'calls', tone: 'blue', icon: <Phone />, value: 'Free', label: 'Ordinary calls & chat', tab: 'calls' as NavigationTab },
    { id: 'lp', tone: 'violet', icon: <LangpretationIcon size={26} />, value: langpretationLabel, label: 'Langpretation minutes', tab: 'billing' as NavigationTab },
    { id: 'plan', tone: 'green', icon: <Star />, value: validity, label: 'Subscription validity', tab: 'billing' as NavigationTab },
    { id: 'wallet', tone: 'purple', icon: <Wallet />, value: creditLabel, label: 'Wallet balance', tab: 'billing' as NavigationTab },
  ];

  const info = [
    { icon: <User />, label: 'Full Name', value: name },
    { icon: <Mail />, label: 'Email Address', value: email },
    { icon: <Phone />, label: 'Phone Number', value: phone },
    { icon: <Globe />, label: 'Country', value: country ? `${country.name} ${country.flag}` : countryRaw },
    { icon: <Fingerprint />, label: 'NV Number', value: nvId, copy: true },
    { icon: <CalendarDays />, label: 'Member Since', value: memberSince },
  ];

  const prefs = [
    { icon: <Globe />, label: 'Language', value: appLanguageName, onClick: () => setIsLanguageModalOpen(true) },
    { icon: <Bell />, label: 'Notifications', value: 'Manage', onClick: () => openSettings('notifications') },
    { icon: <Palette />, label: 'Theme', value: 'Pearl', onClick: () => openSettings('theme') },
    { icon: <Lock />, label: 'Privacy', value: 'Settings', onClick: () => openSettings('privacy') },
  ];

  const security = [
    { icon: <KeyRound />, label: 'Change Password' },
    { icon: <ShieldCheck />, label: 'Account Protection' },
    { icon: <MonitorSmartphone />, label: 'Active Devices' },
    { icon: <History />, label: 'Login History' },
  ];

  return (
    <div className="nv-pd">
      <aside className="nv-pd-rail" aria-label="Account navigation">
        <div className="nv-pd-rail-logo"><NanivioLogo size="md" /></div>
        <nav className="nv-pd-rail-nav">
          {nav.map((item) => (
            <button key={item.label} type="button" className="nv-pd-rail-item" onClick={() => go(item.tab)}>
              <span className="nv-pd-rail-icon">{item.icon}</span>{item.label}
            </button>
          ))}
          <button type="button" className="nv-pd-rail-item is-active" aria-current="page">
            <span className="nv-pd-rail-icon"><User /></span>Account
          </button>
        </nav>
        {!planActive && (
          <div className="nv-pd-upgrade">
            <Gem className="nv-pd-upgrade-gem" />
            <strong>Upgrade to Communication Plus</strong>
            <span>Unlock more features</span>
            <button type="button" onClick={() => go('billing')}>Go Premium <ArrowRight /></button>
          </div>
        )}
        <button type="button" className="nv-pd-logout" onClick={() => signOut()}><LogOut /> Log Out</button>
      </aside>

      <div className="nv-pd-main">
        <section className="nv-pd-hero">
          <div className="nv-pd-hero-photo">
            {currentUser.avatar
              ? <img src={currentUser.avatar} alt={name} referrerPolicy="no-referrer" />
              : <span>{initials}</span>}
            <button type="button" aria-label="Change photo" onClick={() => setIsEditProfileModalOpen(true)}><Camera /></button>
          </div>
          <div className="nv-pd-hero-text">
            <h1>Hello, {firstName}!</h1>
            <p className="nv-pd-hero-tag">Connect. Communicate. Belong.</p>
            <p className="nv-pd-hero-online"><i /> Online Now</p>
            <span className="nv-pd-hero-plan">
              <Crown /> {planName || 'Free plan'} <em>{planActive ? 'Active' : 'Free'}</em>
            </span>
            {email && <p className="nv-pd-hero-line"><Mail /> {email}</p>}
            {phone && <p className="nv-pd-hero-line"><Phone /> {phone}</p>}
          </div>
          <div className="nv-pd-globe" aria-hidden="true" />
          <button type="button" className="nv-pd-edit" onClick={() => setIsEditProfileModalOpen(true)}>
            <PenLine /> Edit Profile
          </button>
        </section>

        <div className="nv-pd-stats">
          {stats.map((s) => (
            <button key={s.id} type="button" className={`nv-pd-stat tone-${s.tone}`} onClick={() => go(s.tab)}>
              <span className="nv-pd-stat-icon">{s.icon}</span>
              <span className="nv-pd-stat-text"><strong>{s.value}</strong><small>{s.label}</small></span>
              <span className="nv-pd-stat-go"><ArrowRight /></span>
            </button>
          ))}
        </div>

        <div className="nv-pd-row">
          <section className="nv-pd-card nv-pd-info">
            <header><User className="nv-pd-card-icon" /><h2>Personal Information</h2>
              <button type="button" onClick={() => setIsEditProfileModalOpen(true)}>Edit <ArrowRight /></button>
            </header>
            <dl>
              {info.map((row) => (
                <div key={row.label}>
                  <dt>{row.icon}{row.label}</dt>
                  <dd>
                    {row.value || 'Not added'}
                    {row.copy && row.value && (
                      <button type="button" aria-label="Copy NV Number" onClick={() => {
                        navigator.clipboard.writeText(row.value!);
                        setCopied(true);
                        window.setTimeout(() => setCopied(false), 2000);
                      }}>{copied ? <Check /> : <Copy />}</button>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="nv-pd-card nv-pd-sub">
            <div className="nv-pd-sub-head">
              <Crown className="nv-pd-sub-crown" />
              <div><h2>Your Subscription</h2><p>{planName || 'Free plan'}</p></div>
              <span className={`nv-pd-sub-badge ${planActive ? '' : 'is-free'}`}>
                <CheckCircle2 /> {planActive ? 'Active' : 'Free'}
              </span>
            </div>
            <div className="nv-pd-sub-renew">
              <CalendarDays />
              <div><small>{planActive ? 'Next Renewal Date' : 'Ordinary calls, chat and voice notes'}</small>
                <strong>{planActive ? (formatDate(renewalAt) || 'Not scheduled') : 'Always free'}</strong></div>
            </div>
            <button type="button" className="nv-pd-sub-manage" onClick={() => go('billing')}>
              {planActive ? 'Manage Subscription' : 'View plans'} <ArrowRight />
            </button>
            <div className="nv-pd-crown-art" aria-hidden="true"><Crown /></div>
          </section>
        </div>

        <div className="nv-pd-row">
          <section className="nv-pd-card">
            <header><span className="nv-pd-card-icon is-gear"><Palette /></span><h2>Preferences</h2>
              <button type="button" onClick={() => openSettings('privacy')}>View Settings <ArrowRight /></button>
            </header>
            <div className="nv-pd-tiles">
              {prefs.map((p) => (
                <button key={p.label} type="button" className="nv-pd-tile" onClick={p.onClick}>
                  <span className="nv-pd-tile-icon">{p.icon}</span><strong>{p.label}</strong><small>{p.value}</small>
                </button>
              ))}
            </div>
          </section>
          <section className="nv-pd-card">
            <header><ShieldCheck className="nv-pd-card-icon" /><h2>Security</h2>
              <button type="button" onClick={() => openSettings('security')}>View Security <ArrowRight /></button>
            </header>
            <div className="nv-pd-tiles">
              {security.map((s) => (
                <button key={s.label} type="button" className="nv-pd-tile" onClick={() => openSettings('security')}>
                  <span className="nv-pd-tile-icon">{s.icon}</span><strong>{s.label}</strong>
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
