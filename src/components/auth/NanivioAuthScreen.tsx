import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ShieldCheck,
  User,
  Sparkles,
  Lock,
  Mail,
  ArrowRight,
  Building2,
  AlertCircle,
  Eye,
  EyeOff,
  Check,
  Globe,
  Award,
  HelpCircle,
  Car,
  X,
  UserRound, LogIn,
} from 'lucide-react';
import { PasswordRecoveryError, requestPasswordReset } from '../../lib/passwordRecovery';
import { useNanivio } from '../../context/NanivioContext';
import { isNanivioJoinLink } from '../../lib/nanivioOfficial';
import { SUPPORTED_LANGUAGES, RideServiceTier } from '../../types';
import { SupportedLanguageCode } from '../../types';
import { CountryCallingCodeSelector } from '../common/CountryCallingCodeSelector';
import { NanivioLogo } from '../common/NanivioLogo';
import { getAllLanguages } from '../../i18n/languages';
import { getAuthText } from '../../i18n/authTranslations';
import { authClient } from '../../lib/authClient';
import { normalizeSignupPhone } from '../../lib/phoneNumber';
import { APPLE_SIGN_IN_ENABLED, APPLE_SIGN_IN_UNAVAILABLE } from '../../shared/socialAuthPolicy';
import { EmailVerification, type EmailProof } from './EmailVerification';
import './nanivio-auth-luxury.css';
import './nanivio-auth-review.css';
import { startSocialSignIn, finishSocialSignIn, type SocialProvider } from '../../lib/socialAuthClient';

interface NanivioAuthScreenProps {
  onSuccess?: () => void;
}

export const NanivioAuthScreen: React.FC<NanivioAuthScreenProps> = ({ onSuccess }) => {
  const {
    signIn,
    acceptSocialSignIn,
    signUpPersonal,
    signUpExpert,
    signUpBusiness,
    signInWithAdminToken,
    authMode,
    appLanguage,
    setAppLanguage,
    setMyLanguage,
  } = useNanivio();

  // Active translation dictionary based on currently selected language
  const authTxt = getAuthText(appLanguage);

  // Active Tab: 'signin' | 'personal' | 'expert' | 'business' | 'admin'
  const [activeTab, setActiveTab] = useState<'signin' | 'personal' | 'expert' | 'business' | 'admin'>(
  typeof window !== 'undefined' && window.location.pathname === '/admin'
    ? 'admin'
    : isNanivioJoinLink() ? 'personal' : (authMode || 'signin')
);
  const [showLanding, setShowLanding] = useState(() =>
    typeof window === 'undefined' || (window.location.pathname !== '/admin' && !isNanivioJoinLink())
  );

  // Common UI State
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [socialNotice, setSocialNotice] = useState('');
  const callbackCode = useRef(window.location.pathname === '/auth/callback'
    ? new URLSearchParams(window.location.search).get('code') : null);
  const callbackError = useRef(window.location.pathname === '/auth/callback' &&
    new URLSearchParams(window.location.search).has('error'));

  // Sign In Form State
  const [signInIdentifier, setSignInIdentifier] = useState('');
  const [signInPassword, setSignInPassword] = useState('');

  // Personal Sign Up Form State
  const [personalFirst, setPersonalFirst] = useState('');
  const [personalLast, setPersonalLast] = useState('');
  const [personalEmail, setPersonalEmail] = useState('');
  const [personalPhone, setPersonalPhone] = useState('');
  const [personalCountry, setPersonalCountry] = useState('');
  const [personalCallingCode, setPersonalCallingCode] = useState('');
  const [personalLang, setPersonalLang] = useState<SupportedLanguageCode>('en');
  const [personalPassword, setPersonalPassword] = useState('');
  const [personalConfirmPassword, setPersonalConfirmPassword] = useState('');

  const [emailProof, setEmailProof] = useState<EmailProof | null>(null);
  const proofFor = (email: string, phone: string, callingCode: string, country: string) => {
    try {
      return emailProof?.email === email.trim().toLowerCase()
        && emailProof.phone === normalizeSignupPhone(phone, callingCode, country)
        && emailProof.expiresAt > Date.now() ? emailProof.token : undefined;
    } catch { return undefined; }
  };
  const verificationPanel = (email: string, phone: string, callingCode: string, country: string) => (
    <div className="auth-verification-stack">
      <div className="auth-whatsapp-channel" aria-label="WhatsApp phone verification is coming soon">
        <span>Phone verification</span>
        <span className="auth-whatsapp-mark">WhatsApp</span>
        <span className="auth-channel-status">Coming soon</span>
      </div>
      <EmailVerification
      key={`${activeTab}:${email}:${phone}:${callingCode}:${country}`}
      email={email} phone={phone} callingCode={callingCode} country={country}
      verified={!!proofFor(email, phone, callingCode, country)} onVerified={setEmailProof} />
    </div>
  );

  const validateSignupContact = (
    email: string, phone: string, callingCode: string, country: string, password: string,
  ): string | null => {
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return 'Enter a valid email address.';
    }
    if (!country.trim() || !callingCode.trim()) return 'Choose your country and international calling code.';
    if (!phone.trim()) return 'Enter your phone number.';
    if (password.length < 8) return 'Password must be at least 8 characters long.';
    try {
      normalizeSignupPhone(phone, callingCode, country);
    } catch {
      return 'Enter a valid phone number for the selected country.';
    }
    return null;
  };

  // Expert Sign Up Form State
  const [expertStep, setExpertStep] = useState<1 | 2 | 3>(1);
  const [expertFirst, setExpertFirst] = useState('');
  const [expertLast, setExpertLast] = useState('');
  const [expertEmail, setExpertEmail] = useState('');
  const [expertPhone, setExpertPhone] = useState('');
  const [expertCountry, setExpertCountry] = useState('');
  const [expertCallingCode, setExpertCallingCode] = useState('');
  const [expertLang, setExpertLang] = useState<SupportedLanguageCode>('en');
  const [expertPassword, setExpertPassword] = useState('');
  const [expertTitle, setExpertTitle] = useState('');
  const [expertCategory, setExpertCategory] = useState('Healthcare & Medicine');
  const [expertBio, setExpertBio] = useState('');
  const [expertExperience, setExpertExperience] = useState(0);
  const [expertLicense, setExpertLicense] = useState('');
  const [expertRateGHS, setExpertRateGHS] = useState(12.0);
  const [expertRateUSD, setExpertRateUSD] = useState(0.85);
  const [expertPayoutMethod, setExpertPayoutMethod] = useState<'MOMO' | 'BANK'>('MOMO');
  const [expertPayoutAccount, setExpertPayoutAccount] = useState('');

  // Business Sign Up Form State
  const [bizCategoryType, setBizCategoryType] = useState<'standard' | 'nanivio_drive'>('standard');
  const [bizStep, setBizStep] = useState<1 | 2>(1);
  const [bizName, setBizName] = useState('');
  const [bizType, setBizType] = useState('Private Limited Company (LTD)');
  const [bizCategory, setBizCategory] = useState('');
  const [bizEmail, setBizEmail] = useState('');
  const [bizPhone, setBizPhone] = useState('');
  const [bizCountry, setBizCountry] = useState('');
  const [bizCallingCode, setBizCallingCode] = useState('');
  const [bizDesc, setBizDesc] = useState('');
  const [bizRepName, setBizRepName] = useState('');
  const [bizRepTitle, setBizRepTitle] = useState('Managing Director');
  const [bizPassword, setBizPassword] = useState('');
  const [bizPayoutAccount, setBizPayoutAccount] = useState('');

  // Nanivio Drive Specifics (Uba Driver)
  const [driverLicenseNumber, setDriverLicenseNumber] = useState('');
  const [driverVehicleMake, setDriverVehicleMake] = useState('');
  const [driverVehicleModel, setDriverVehicleModel] = useState('');
  const [driverVehicleYear, setDriverVehicleYear] = useState(0);
  const [driverVehicleColor, setDriverVehicleColor] = useState('');
  const [driverPlateNumber, setDriverPlateNumber] = useState('');
  const [driverServiceTier, setDriverServiceTier] = useState<RideServiceTier>('standard');
  const [driverSeats, setDriverSeats] = useState(0);
  const [driverHasAC, setDriverHasAC] = useState(false);
  const [driverOffersRental, setDriverOffersRental] = useState(false);
  const [driverRentalRatePerDay, setDriverRentalRatePerDay] = useState(0);
  const [driverSpokenLangs, setDriverSpokenLangs] = useState<SupportedLanguageCode[]>([]);

  // Admin Gateway State
  const [adminIdentifier, setAdminIdentifier] = useState('');
  const [adminPassword, setAdminPassword] = useState('');

  // Password Recovery Drawer State
  const [isRecoveryOpen, setIsRecoveryOpen] = useState(false);
  const [recoveryId, setRecoveryId] = useState('');
  const [recoveryMessage, setRecoveryMessage] = useState<string | null>(null);
  const [recoveryError, setRecoveryError] = useState(false);

  const clearMessages = () => {
    setErrorMessage(null);
  };

  // 1. Submit Sign In
  useEffect(() => {
    if (!callbackCode.current && !callbackError.current) return;
    window.history.replaceState({}, '', '/');
    if (callbackError.current) { setErrorMessage('Social sign-in was cancelled or unavailable. Please try again.'); return; }
    let cancelled=false;
    setIsLoading(true);
    void finishSocialSignIn(callbackCode.current!).then(result => {
      if(cancelled) return;
      callbackCode.current=null;
      if(result.needsRegistration){
        setPersonalEmail(result.email);
        setActiveTab('personal');
        setSocialNotice('Your email is confirmed by your sign-in provider. Complete your Nanivio details and email verification below to create your account.');
      }else{
        acceptSocialSignIn(result.user);
        onSuccess?.();
      }
    }).catch(error => { if(!cancelled) setErrorMessage(error instanceof Error ? error.message : 'Social sign-in could not be completed.'); })
      .finally(()=>{if(!cancelled)setIsLoading(false);});
    return ()=>{cancelled=true;};
  }, [acceptSocialSignIn, onSuccess]);
  const handleSocialSignIn = async (provider: SocialProvider) => {
    if(isLoading) return;
    setErrorMessage(null); setSocialNotice(''); setIsLoading(true);
    try { await startSocialSignIn(provider); }
    catch(error){ setErrorMessage(error instanceof Error ? error.message : 'Social sign-in could not be opened.'); setIsLoading(false); }
  };

  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();
    if (!signInIdentifier.trim() || !signInPassword) {
      setErrorMessage('Please enter your Email, Phone Number, or NV User ID and password.');
      return;
    }

    try {
      setIsLoading(true);
      await signIn(signInIdentifier.trim(), signInPassword);
      if (onSuccess) onSuccess();
    } catch (err: any) {
      setErrorMessage(err.message || 'Sign in failed. Check your credentials.');
    } finally {
      setIsLoading(false);
    }
  };

  // 2. Submit Personal Sign Up
  const handlePersonalSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();
    if (!personalFirst.trim() || !personalLast.trim()) {
      setErrorMessage('Please complete all required fields.');
      return;
    }
    const contactError = validateSignupContact(
      personalEmail, personalPhone, personalCallingCode, personalCountry, personalPassword,
    );
    if (contactError) {
      setErrorMessage(contactError);
      return;
    }
    if (personalPassword !== personalConfirmPassword) {
      setErrorMessage('Passwords do not match. Please verify.');
      return;
    }
    const verificationToken = proofFor(personalEmail, personalPhone, personalCallingCode, personalCountry);
    if (!verificationToken) { setErrorMessage('Verify your email before completing signup.'); return; }

    try {
      setIsLoading(true);
      await signUpPersonal({
        firstName: personalFirst.trim(),
        lastName: personalLast.trim(),
        displayName: `${personalFirst.trim()} ${personalLast.trim()}`,
        email: personalEmail.trim(),
        phoneNumber: personalPhone.trim(),
        verificationToken,
        country: personalCountry,
        callingCode: personalCallingCode,
        preferredLanguage: personalLang,
        password: personalPassword,
      });
      if (onSuccess) onSuccess();
    } catch (err: any) {
      setEmailProof(null);
      setErrorMessage(err.message || 'Personal registration failed.');
    } finally {
      setIsLoading(false);
    }
  };

  // 3. Submit Expert Sign Up
  const handleExpertSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();
    if (!expertFirst.trim() || !expertLast.trim() || !expertTitle.trim()) {
      setErrorMessage('Please fill in your credentials and professional title.');
      return;
    }
    const contactError = validateSignupContact(
      expertEmail, expertPhone, expertCallingCode, expertCountry, expertPassword,
    );
    if (contactError) {
      setErrorMessage(contactError);
      return;
    }
    const verificationToken = proofFor(expertEmail, expertPhone, expertCallingCode, expertCountry);
    if (!verificationToken) { setErrorMessage('Verify your email before completing signup.'); return; }

    try {
      setIsLoading(true);
      await signUpExpert({
        personal: {
          firstName: expertFirst.trim(),
          lastName: expertLast.trim(),
          displayName: `${expertTitle.startsWith('Dr.') ? '' : ''}${expertFirst.trim()} ${expertLast.trim()}`,
          email: expertEmail.trim(),
          phoneNumber: expertPhone.trim(),
          verificationToken,
          country: expertCountry,
          callingCode: expertCallingCode,
          preferredLanguage: expertLang,
          password: expertPassword,
        },
        title: expertTitle.trim(),
        category: expertCategory,
        specialties: [expertCategory],
        bio: expertBio.trim(),
        experienceYears: Number(expertExperience) || 0,
        services: ['1:1 Audio Consultation', '1:1 Video Consultation', 'Priority Chat'],
        consultationTypes: ['audio', 'video', 'chat'],
        ratePerMinGHS: Number(expertRateGHS) || 12.0,
        ratePerMinUSD: Number(expertRateUSD) || 0.85,
        workingHours: '',
        qualifications: [],
        licenses: expertLicense.trim(),
        documentNames: [],
        payoutMethod: expertPayoutMethod,
        payoutAccount: expertPayoutAccount.trim(),
      });
      if (onSuccess) onSuccess();
    } catch (err: any) {
      setEmailProof(null);
      setErrorMessage(err.message || 'Expert registration failed.');
    } finally {
      setIsLoading(false);
    }
  };

  // 4. Submit Business Sign Up
  const handleBusinessSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();
    const isDrive = bizCategoryType === 'nanivio_drive';
    if (!isDrive && (!bizName.trim() || !bizRepName.trim())) {
      setErrorMessage('Please fill in organization details and authorized representative.');
      return;
    }
    const contactError = validateSignupContact(
      bizEmail, bizPhone, bizCallingCode, bizCountry, bizPassword,
    );
    if (contactError) {
      setErrorMessage(contactError);
      return;
    }
    if (isDrive && (
      !bizRepName.trim() || !driverLicenseNumber.trim() || !driverVehicleMake.trim()
      || !driverVehicleModel.trim() || !driverVehicleYear || !driverVehicleColor.trim()
      || !driverPlateNumber.trim() || !driverSeats
      || (driverOffersRental && !driverRentalRatePerDay)
    )) {
      setErrorMessage('Complete your driver, vehicle, and registration details before continuing.');
      return;
    }
    const verificationToken = proofFor(bizEmail, bizPhone, bizCallingCode, bizCountry);
    if (!verificationToken) { setErrorMessage('Verify your email before completing signup.'); return; }

    try {
      setIsLoading(true);
      const names = bizRepName.trim().split(' ');
      const effectiveBizName = isDrive
        ? (bizName.trim() || `${driverVehicleMake} ${driverVehicleModel} (${driverPlateNumber})`)
        : bizName.trim();
      const effectiveCategory = isDrive
        ? 'Nanivio Drive (Ride-Hailing & Car Rental Partner / Uba Driver)'
        : bizCategory;
      const effectiveType = isDrive ? 'Nanivio Drive Fleet Partner' : bizType;

      const driverDetails = isDrive
        ? {
            licenseNumber: driverLicenseNumber,
            vehicleMake: driverVehicleMake,
            vehicleModel: driverVehicleModel,
            vehicleYear: Number(driverVehicleYear),
            vehicleColor: driverVehicleColor,
            plateNumber: driverPlateNumber,
            serviceTier: driverServiceTier,
            seats: Number(driverSeats),
            hasAC: driverHasAC,
            offersCarRental: driverOffersRental,
            rentalDailyRateGHS: driverOffersRental ? Number(driverRentalRatePerDay) : undefined,
            spokenLanguages: driverSpokenLangs,
          }
        : undefined;

      await signUpBusiness({
        personal: {
          firstName: names[0] || '',
          lastName: names.slice(1).join(' '),
          displayName: effectiveBizName,
          email: bizEmail.trim(),
          phoneNumber: bizPhone.trim(),
          verificationToken,
          country: bizCountry,
          callingCode: bizCallingCode,
          preferredLanguage: 'en',
          password: bizPassword,
        },
        businessName: effectiveBizName,
        businessType: effectiveType,
        category: effectiveCategory,
        country: bizCountry,
        location: '',
        description: isDrive
          ? `Driver partner application. Vehicle: ${driverVehicleMake} ${driverVehicleModel} (${driverPlateNumber}). Spoken languages: ${driverSpokenLangs.join(', ')}.`
          : bizDesc.trim(),
        contactEmail: bizEmail.trim(),
        contactPhone: bizPhone.trim(),
        services: isDrive
          ? ['Nanivio On-Demand Ride Hailing', ...(driverOffersRental ? ['Uba Car Renting'] : []), 'Multilingual Rider Transit']
          : ['Enterprise Multi-lingual Rail', 'Trade Settlement & Escrow'],
        operatingHours: isDrive ? 'Active On-Demand 24/7' : 'Mon-Fri: 08:00 - 17:30 GMT',
        authorizedRepresentativeTitle: isDrive ? 'Owner & Registered Driver' : bizRepTitle,
        verificationDocuments: [],
        payoutAccount: bizPayoutAccount.trim(),
        isNanivioDrive: isDrive,
        driverDetails,
      });
      if (onSuccess) onSuccess();
    } catch (err: any) {
      setEmailProof(null);
      setErrorMessage(err.message || 'Registration failed.');
    } finally {
      setIsLoading(false);
    }
  };

  // 5. Submit Admin Login â€” Super Admin Master Key
const handleAdminSignIn = async (e: React.FormEvent) => {
  e.preventDefault();
  clearMessages();

  if (!adminPassword.trim()) {
    setErrorMessage('Please enter the Super Admin Master Key.');
    return;
  }

  try {
    setIsLoading(true);

    await signInWithAdminToken(adminPassword.trim());

    if (onSuccess) onSuccess();
  } catch (err: any) {
    setErrorMessage(err.message || 'Administrative authorization rejected.');
  } finally {
    setIsLoading(false);
  }
};

  // 6. Handle Password Recovery Request
  const handleRecoveryRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoveryId.trim()) return;
    setRecoveryMessage(null);
    setRecoveryError(false);
    try {
      setIsLoading(true);
      setRecoveryMessage(await requestPasswordReset(recoveryId.trim()));
    } catch (error) {
      setRecoveryError(true);
      setRecoveryMessage(error instanceof PasswordRecoveryError ? error.message : 'We couldn’t process that request right now. Please try again in a moment.');
    } finally {
      setIsLoading(false);
    }
  };

  const languageSelector = (
        <div className="auth-language inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-[#e1ebe3] text-xs text-slate-700 shadow-sm">
          <Globe className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="text-[11px] text-slate-400">{authTxt.languageLabel}</span>
          <select
            id="select-auth-screen-language"
            aria-label="Interface Language"
            value={appLanguage}
            onChange={(e) => {
              const newCode = e.target.value;
              setAppLanguage(newCode);
              setMyLanguage(newCode as any);
              setPersonalLang(newCode as any);
            }}
            className="auth-language-select bg-transparent text-emerald-800 font-semibold text-xs border-none outline-none cursor-pointer pr-1"
          >
            {getAllLanguages()
              .filter((l) => l.ui)
              .map((l) => (
                <option key={l.code} value={l.code} className="bg-white text-slate-900">
                  {l.name} ({l.nativeName})
                </option>
              ))}
          </select>
        </div>
  );

  return (
    <div className={`nanivio-auth auth-luxury${showLanding ? ' is-landing' : ''} min-h-[100dvh] text-slate-100 flex flex-col items-center justify-center p-4 sm:p-6 relative overflow-x-hidden overflow-y-auto selection:bg-emerald-200 selection:text-emerald-900`}>
      {/* Ambient background gradients */}
      <div className="auth-ambient auth-ambient-left" aria-hidden="true" />
      <div className="auth-ambient auth-ambient-right" aria-hidden="true" />
      <div className="auth-top-rule" aria-hidden="true" />

      {showLanding ? (
        <section className="auth-landing z-10" aria-labelledby="auth-landing-title">
          <div className="auth-landing-logo">
            <NanivioLogo size="lg" className="auth-official-logo" />
            <span className="auth-landing-motto">Connect • Communicate • Belong</span>
          </div>
          <div className="auth-welcome-copy">
            <h1 id="auth-landing-title">A Global Conversation <span>Without Borders</span></h1>
            <p>Call and chat in any language with our smart <strong>Langpretation</strong> technology.</p>
          </div>
          <img
            className="auth-landing-hero"
            src="/brand/nanivio-landing-hero.webp"
            alt="A smiling Nanivio user presenting a glowing globe"
            width={720}
            height={584}
            loading="eager"
            decoding="async"
          />
          <div className="auth-landing-sheet">
            <button type="button" id="auth-landing-signup" className="auth-landing-primary"
              onClick={() => { setActiveTab('personal'); setShowLanding(false); }}>
              <UserRound className="w-5 h-5" aria-hidden="true" />
              <span className="auth-landing-sep" aria-hidden="true" />
              Sign Up
            </button>
            <button type="button" id="auth-landing-login" className="auth-landing-secondary"
              onClick={() => { setActiveTab('signin'); setShowLanding(false); }}>
              <LogIn className="w-5 h-5" aria-hidden="true" />
              <span className="auth-landing-sep" aria-hidden="true" />
              Log In
            </button>
            <div className="auth-landing-or"><span>or continue with</span></div>
            {languageSelector}
          </div>
        </section>
      ) : (<>
      {/* Header & Nanivio Identity */}
      <div className="auth-brand w-full max-w-xl mx-auto text-center mb-6 z-10 space-y-3">
        {/* Global App Interface Language Selector */}
        {languageSelector}

        <div className="auth-wordmark pt-1 flex justify-center">
          <NanivioLogo size="lg" className="auth-official-logo" />
        </div>
        <div className="auth-welcome-copy">
          <h1>A Global Conversation <span>Without Borders</span></h1>
          <p>Call and chat in any language with our smart <strong>Langpretation</strong> technology.</p>
        </div>
        <div className="auth-visual" aria-label="A preview of a multilingual conversation">
          <div className="auth-visual-topline">
            <span className="auth-visual-kicker">GLOBAL COMMUNICATION</span>
            <span className="auth-visual-index">01 / 03</span>
          </div>
          <div className="auth-conversation-preview">
            <div className="auth-preview-person">
              <span className="auth-preview-avatar">A</span>
              <span><strong>Alex Morgan</strong><small>Speaking English</small></span>
            </div>
            <div className="auth-preview-message auth-preview-message-out">It's great to connect with you.</div>
            <div className="auth-preview-language">LANGPRETATION</div>
            <div className="auth-preview-message auth-preview-message-in" dir="rtl">سعيد بالتواصل معك.</div>
            <div className="auth-preview-person auth-preview-recipient">
              <span className="auth-preview-avatar auth-preview-avatar-alt">م</span>
              <span><strong>مريم</strong><small>Speaking Arabic</small></span>
            </div>
          </div>
          <div className="auth-visual-footer"><span>Conversations without borders.</span><span className="auth-footer-mark">N.</span></div>
        </div>
      </div>

      {activeTab !== 'admin' && (
        <div className="auth-entry-actions w-full max-w-xl mx-auto z-10" role="group" aria-label="Choose how to continue">
          <button type="button" id="auth-entry-signup" aria-pressed={activeTab !== 'signin'}
            className={activeTab !== 'signin' ? 'is-active' : ''}
            onClick={() => { if (activeTab === 'signin') setActiveTab('personal'); }}>
            <UserRound className="w-5 h-5" aria-hidden="true" /> Sign Up
          </button>
          <button type="button" id="auth-entry-login" aria-pressed={activeTab === 'signin'}
            className={activeTab === 'signin' ? 'is-active' : ''}
            onClick={() => setActiveTab('signin')}>
            <LogIn className="w-5 h-5" aria-hidden="true" /> Log In
          </button>
        </div>
      )}

      {/* Main Authentication Card */}
      <div className="auth-panel w-full max-w-xl mx-auto bg-white border border-[#e0ebe2] rounded-[28px] p-5 sm:p-8 shadow-[0_22px_70px_rgba(28,82,50,0.10)] z-10 space-y-6">
        <div className="auth-panel-heading">
          <h1>{activeTab === 'signin' ? 'Welcome back' : activeTab === 'admin' ? 'Administrator access' : 'Create your account'}</h1>
          <p>{activeTab === 'signin' ? 'Sign in to continue your conversations.' : 'Connect across languages, borders and services.'}</p>
        </div>
        {/* Navigation Selector for Account Entry Options */}
        <div className="auth-account-type">
          <label htmlFor="select-auth-account-type">Account type</label>
          <select
            id="select-auth-account-type"
            value={activeTab}
            onChange={(e) => {
              setActiveTab(e.target.value as typeof activeTab);
              clearMessages();
            }}
          >
            <option value="signin">{authTxt.tabSignIn}</option>
            <option value="personal">{authTxt.tabPersonal}</option>
            <option value="expert">{authTxt.tabExpert}</option>
            <option value="business">{authTxt.tabBusiness}</option>
            {(activeTab === 'admin' || (typeof window !== 'undefined' && window.location.pathname === '/admin')) && (
              <option value="admin">Administrator</option>
            )}
          </select>
        </div>

        {/* Status Alerts */}
        {socialNotice && <p role="status" className="text-sm text-slate-300">{socialNotice}</p>}
        {errorMessage && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            className="p-3.5 rounded-2xl bg-red-950/60 border border-red-500/50 flex items-start gap-2.5 text-xs text-red-200"
          >
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <div className="flex-1 font-medium">{errorMessage}</div>
          </motion.div>
        )}

        {/* ------------------------------------------------------------- */}
        {/* VIEW 1: SIGN IN */}
        {/* ------------------------------------------------------------- */}
        {activeTab === 'signin' && (
          <form onSubmit={handleSignInSubmit} className="space-y-4">
            <div className="space-y-1">
                <label htmlFor="input-signin-identifier" className="text-xs font-semibold text-slate-300 flex items-center justify-between">
                <span>{authTxt.identifierLabel}</span>
                <span className="text-[10px] text-slate-500 font-mono">{authTxt.identifierSubLabel}</span>
              </label>
              <div className="relative">
                <input
                  id="input-signin-identifier"
                  type="text"
                  name="username"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={signInIdentifier}
                  onChange={(e) => setSignInIdentifier(e.target.value)}
                  placeholder={authTxt.identifierPlaceholder}
                  className="w-full px-3.5 py-2.5 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500/70 focus:ring-1 focus:ring-emerald-500/40"
                  required
                />
                <Mail className="w-4 h-4 text-slate-500 absolute right-3 top-3 pointer-events-none" />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label htmlFor="input-signin-password" className="text-xs font-semibold text-slate-300">{authTxt.passwordLabel}</label>
                <button
                  type="button"
                  onClick={() => setIsRecoveryOpen(true)}
                  className="text-[11px] text-emerald-400 hover:text-emerald-300 hover:underline"
                >
                  {authTxt.forgotPassword}
                </button>
              </div>
              <div className="relative">
                <input
                  id="input-signin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={signInPassword}
                  onChange={(e) => setSignInPassword(e.target.value)}
                  placeholder={authTxt.passwordPlaceholder}
                  className="w-full px-3.5 py-2.5 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500/70 focus:ring-1 focus:ring-emerald-500/40"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-2.5 text-slate-500 hover:text-slate-300"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              id="btn-submit-signin"
              type="submit"
              disabled={isLoading}
              className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs shadow-lg shadow-emerald-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isLoading ? (
                <div className="w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <span>{authTxt.signInBtn}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
            <div className="auth-social">
              <div className="auth-social-divider"><span>or</span></div>
              <button id="btn-google-signin" type="button" disabled={isLoading}
                onClick={() => void handleSocialSignIn('google')} className="auth-social-button">
                <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20">
                  <path fill="#4285F4" d="M21.6 12.23c0-.71-.06-1.39-.18-2.05H12v3.88h5.38a4.6 4.6 0 0 1-2 3.02v2.52h3.24c1.9-1.75 2.98-4.33 2.98-7.37Z"/>
                  <path fill="#34A853" d="M12 22c2.7 0 4.96-.9 6.62-2.4l-3.24-2.52c-.9.6-2.04.96-3.38.96-2.6 0-4.8-1.75-5.59-4.1H3.06v2.6A10 10 0 0 0 12 22Z"/>
                  <path fill="#FBBC05" d="M6.41 13.94a6 6 0 0 1 0-3.88v-2.6H3.06a10 10 0 0 0 0 9.08l3.35-2.6Z"/>
                  <path fill="#EA4335" d="M12 5.96c1.47 0 2.79.5 3.83 1.5L18.7 4.6A9.6 9.6 0 0 0 12 2a10 10 0 0 0-8.94 5.46l3.35 2.6C7.2 7.71 9.4 5.96 12 5.96Z"/>
                </svg>
                Continue with Google
              </button>
              <button id="btn-apple-signin" type="button" disabled={isLoading || !APPLE_SIGN_IN_ENABLED}
                title={!APPLE_SIGN_IN_ENABLED ? APPLE_SIGN_IN_UNAVAILABLE : undefined}
                aria-describedby={!APPLE_SIGN_IN_ENABLED ? 'apple-signin-status' : undefined}
                onClick={() => void handleSocialSignIn('apple')} className="auth-social-button disabled:cursor-not-allowed disabled:opacity-50">
                <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                  <path d="M17.05 12.54c.03 3.06 2.69 4.08 2.72 4.1-.02.07-.42 1.46-1.4 2.9-.86 1.24-1.75 2.48-3.15 2.5-1.37.03-1.81-.81-3.38-.81-1.57 0-2.06.78-3.36.84-1.35.05-2.37-1.35-3.23-2.59-1.76-2.54-3.11-7.18-1.3-10.32A5.02 5.02 0 0 1 8.2 6.6c1.34-.03 2.6.91 3.41.91.81 0 2.33-1.12 3.93-.96.67.03 2.55.27 3.76 2.04-.1.06-2.25 1.31-2.22 3.95ZM14.47 4.83c.72-.88 1.21-2.1 1.08-3.33-1.04.04-2.3.69-3.05 1.57-.67.78-1.25 2.03-1.09 3.23 1.16.09 2.34-.59 3.06-1.47Z"/>
                </svg>
                Continue with Apple
              </button>
              {!APPLE_SIGN_IN_ENABLED && <p id="apple-signin-status" className="text-center text-xs text-slate-400">Apple sign-in is temporarily unavailable.</p>}
            </div>
            <div className="pt-2 text-center text-xs text-slate-400">
              <span>{authTxt.noAccountText} </span>
              <button
                type="button"
                id="btn-auth-signup"
                onClick={() => setActiveTab('personal')}
                className="text-emerald-400 hover:underline font-semibold"
              >
                Sign up
              </button>
            </div>
          </form>
        )}

        {/* ------------------------------------------------------------- */}
        {/* VIEW 2: CREATE PERSONAL ACCOUNT */}
        {/* ------------------------------------------------------------- */}
        {activeTab === 'personal' && (
          <form onSubmit={handlePersonalSignUp} className="space-y-4">
            <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 flex items-center justify-center text-emerald-400 font-bold">
                  NV
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 font-mono">ACCOUNT ID</div>
                  <div className="text-xs font-semibold text-emerald-800">Assigned after registration</div>
                </div>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-white text-emerald-800 border border-emerald-200">
                Nanivio identity
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="input-personal-firstname" className="text-xs font-semibold text-slate-300">{authTxt.firstNameLabel}</label>
                <input
                  id="input-personal-firstname"
                  type="text"
                  name="given-name"
                  autoComplete="given-name"
                  value={personalFirst}
                  onChange={(e) => setPersonalFirst(e.target.value)}
                  placeholder={authTxt.firstNamePlaceholder}
                  required
                  className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500/70"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="input-personal-lastname" className="text-xs font-semibold text-slate-300">{authTxt.lastNameLabel}</label>
                <input
                  id="input-personal-lastname"
                  type="text"
                  name="family-name"
                  autoComplete="family-name"
                  value={personalLast}
                  onChange={(e) => setPersonalLast(e.target.value)}
                  placeholder={authTxt.lastNamePlaceholder}
                  required
                  className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500/70"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="input-personal-email" className="text-xs font-semibold text-slate-300">{authTxt.emailLabel}</label>
              <input
                id="input-personal-email"
                type="email"
                name="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                value={personalEmail}
                onChange={(e) => setPersonalEmail(e.target.value)}
                placeholder={authTxt.emailPlaceholder}
                required
                className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500/70"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-300">{authTxt.phoneLabel}</label>
                <span className="text-[10px] text-emerald-700 font-medium">International number</span>
              </div>
              <div className="flex items-center gap-2">
                <div className={`country-selector-choice ${personalCountry ? '' : 'country-unselected'}`}>
                  <CountryCallingCodeSelector
                    id="personal-country-selector"
                    value={personalCallingCode}
                    selectedCountryName={personalCountry}
                    onChange={(dialCode, countryName) => {
                      setPersonalCallingCode(dialCode);
                      if (countryName) setPersonalCountry(countryName);
                    }}
                  />
                </div>
                  {!personalCountry && <span className="sr-only">Country selection required</span>}
                <input
                  id="input-personal-phone"
                  type="tel"
                  value={personalPhone}
                  onChange={(e) => setPersonalPhone(e.target.value)}
                  placeholder="Your phone number"
                  autoComplete="tel-national"
                  aria-label="Phone number"
                  required
                  className="flex-1 px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500/70"
                />
              </div>
              <p className="text-[11px] text-slate-500" aria-live="polite">
                {personalCountry ? <>Country: <strong className="text-emerald-700 font-semibold">{personalCountry}</strong> · {personalCallingCode}</> : 'Choose your country from the calling-code selector.'}
              </p>

              {/* Phone OTP Verification */}
              <div className="pt-1">
                {verificationPanel(personalEmail, personalPhone, personalCallingCode, personalCountry)}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-300 flex items-center justify-between">
                <span>{authTxt.preferredLangLabel}</span>
                <span className="text-[10px] text-emerald-400">1:1 Langpretation Ready</span>
              </label>
              <select
                id="select-personal-lang"
                value={personalLang}
                onChange={(e) => {
                  const val = e.target.value as SupportedLanguageCode;
                  setPersonalLang(val);
                  setAppLanguage(val);
                  setMyLanguage(val);
                }}
                className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500/70"
              >
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.flag} {lang.name} ({lang.nativeName})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                  <label htmlFor="input-personal-password" className="text-xs font-semibold text-slate-300">{authTxt.createPasswordLabel}</label>
                <input
                  id="input-personal-password"
                  type="password"
                  autoComplete="new-password"
                  value={personalPassword}
                  onChange={(e) => setPersonalPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  minLength={8}
                  required
                  className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500/70"
                />
              </div>

              <div className="space-y-1">
                  <label htmlFor="input-personal-password-confirm" className="text-xs font-semibold text-slate-300">{authTxt.confirmPasswordLabel}</label>
                <input
                  id="input-personal-password-confirm"
                  type="password"
                  autoComplete="new-password"
                  value={personalConfirmPassword}
                  onChange={(e) => setPersonalConfirmPassword(e.target.value)}
                  placeholder="Repeat password"
                  required
                  className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500/70"
                />
              </div>
            </div>

            <button
              id="btn-submit-personal-signup"
              type="submit"
              disabled={isLoading}
              className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs shadow-lg shadow-emerald-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isLoading ? (
                <div className="w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <span>{authTxt.createPersonalBtn}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            <div className="pt-2 text-center text-xs text-slate-400">
              <span>{authTxt.alreadyHaveAccount} </span>
              <button
                type="button"
                onClick={() => setActiveTab('signin')}
                className="text-emerald-400 hover:underline font-semibold"
              >
                {authTxt.signInLink}
              </button>
            </div>
          </form>
        )}

        {/* ------------------------------------------------------------- */}
        {/* VIEW 3: JOIN AS EXPERT */}
        {/* ------------------------------------------------------------- */}
        {activeTab === 'expert' && (
          <form onSubmit={handleExpertSignUp} className="space-y-4">
            <div className="p-3 rounded-2xl bg-slate-950/60 border border-emerald-500/20 flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Expert Verification Workflow</span>
                </div>
                <div className="text-[10px] text-slate-400">Step {expertStep} of 3 Â· Subject to Admin Review</div>
              </div>
              <div className="flex items-center gap-1 text-xs">
                <span className={`w-2 h-2 rounded-full ${expertStep >= 1 ? 'bg-emerald-400' : 'bg-slate-700'}`} />
                <span className={`w-2 h-2 rounded-full ${expertStep >= 2 ? 'bg-emerald-400' : 'bg-slate-700'}`} />
                <span className={`w-2 h-2 rounded-full ${expertStep >= 3 ? 'bg-emerald-400' : 'bg-slate-700'}`} />
              </div>
            </div>

            {expertStep === 1 && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">First Name</label>
                    <input
                      type="text"
                      name="given-name"
                      autoComplete="given-name"
                      value={expertFirst}
                      onChange={(e) => setExpertFirst(e.target.value)}
                      placeholder="e.g. Kwame"
                      required
                      className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">Last Name</label>
                    <input
                      type="text"
                      name="family-name"
                      autoComplete="family-name"
                      value={expertLast}
                      onChange={(e) => setExpertLast(e.target.value)}
                      placeholder="e.g. Mensah"
                      required
                      className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300">Professional Email</label>
                  <input
                    type="email"
                    name="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={expertEmail}
                    onChange={(e) => setExpertEmail(e.target.value)}
                      placeholder="you@example.com"
                    required
                    className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300">Country Calling Code & Phone</label>
                  <div className="flex items-center gap-2">
                    <div className={`country-selector-choice ${expertCountry ? '' : 'country-unselected'}`}>
                      <CountryCallingCodeSelector
                        id="expert-country-selector"
                        value={expertCallingCode}
                        selectedCountryName={expertCountry}
                        onChange={(dialCode, countryName) => {
                          setExpertCallingCode(dialCode);
                          if (countryName) setExpertCountry(countryName);
                        }}
                      />
                    </div>
                    <input
                      type="tel"
                      value={expertPhone}
                      onChange={(e) => setExpertPhone(e.target.value)}
                      placeholder="Your phone number"
                      required
                      autoComplete="tel-national"
                      aria-label="Professional phone number"
                      className="flex-1 px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white"
                    />
                  </div>
                  {verificationPanel(expertEmail, expertPhone, expertCallingCode, expertCountry)}
                  {!expertCountry && <p className="text-[11px] text-amber-700">Choose your country from the calling-code selector.</p>}
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300">Password</label>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={expertPassword}
                    onChange={(e) => setExpertPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    required
                    minLength={8}
                    className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setExpertStep(2)}
                  className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs flex items-center justify-center gap-2"
                >
                  <span>Next: Professional Credentials</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {expertStep === 2 && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300">Professional Title / Designation</label>
                  <input
                    type="text"
                    value={expertTitle}
                    onChange={(e) => setExpertTitle(e.target.value)}
                    placeholder="Senior Telemedicine Consultant & Pediatrician"
                    required
                    className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">Category</label>
                    <select
                      value={expertCategory}
                      onChange={(e) => setExpertCategory(e.target.value)}
                      className="w-full px-2.5 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white"
                    >
                      <option value="Healthcare & Medicine">Healthcare &amp; Medicine</option>
                      <option value="Legal & Advisory">Legal &amp; Advisory</option>
                      <option value="Cross-Border Trade">Cross-Border Trade</option>
                      <option value="Translation & Langpretation">Translation &amp; Langpretation</option>
                      <option value="Technology & AI">Technology &amp; AI</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">Experience (Years)</label>
                    <input
                      type="number"
                      value={expertExperience}
                      onChange={(e) => setExpertExperience(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300">Professional License / Registration #</label>
                  <input
                    type="text"
                    value={expertLicense}
                    onChange={(e) => setExpertLicense(e.target.value)}
                    placeholder="e.g. Medical and Dental Council #MDC/RN/14920"
                    className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white"
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setExpertStep(1)}
                    className="w-1/3 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 text-xs font-medium"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpertStep(3)}
                    className="w-2/3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs flex items-center justify-center gap-2"
                  >
                    <span>Next: Rates &amp; Payout</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {expertStep === 3 && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">Rate per Min (GHâ‚µ)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={expertRateGHS}
                      onChange={(e) => setExpertRateGHS(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">Rate per Min (USD $)</label>
                    <input
                      type="number"
                      step="0.05"
                      value={expertRateUSD}
                      onChange={(e) => setExpertRateUSD(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300">Payout Account (Settlement Rail)</label>
                  <input
                    type="text"
                    value={expertPayoutAccount}
                    onChange={(e) => setExpertPayoutAccount(e.target.value)}
                    placeholder="MTN Mobile Money: 0244987654 or Bank Routing"
                    className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white"
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setExpertStep(2)}
                    className="w-1/3 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 text-xs font-medium"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={isLoading}
                    className="w-2/3 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {isLoading ? (
                      <div className="w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <>
                        <span>Submit for Admin Verification</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </form>
        )}

        {/* ------------------------------------------------------------- */}
        {/* VIEW 4: REGISTER BUSINESS / ORGANIZATION & NANIVIO DRIVE */}
        {/* ------------------------------------------------------------- */}
        {activeTab === 'business' && (
          <form onSubmit={handleBusinessSignUp} className="space-y-4">
            {/* Business Category Switcher */}
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-950/80 border border-slate-800 rounded-2xl">
              <button
                type="button"
                onClick={() => setBizCategoryType('standard')}
                className={`flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  bizCategoryType === 'standard'
                    ? 'bg-slate-800 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Building2 className="w-3.5 h-3.5 text-blue-400" />
                <span>Commercial Business</span>
              </button>
              <button
                type="button"
                onClick={() => setBizCategoryType('nanivio_drive')}
                className={`flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  bizCategoryType === 'nanivio_drive'
                    ? 'bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 shadow-md shadow-emerald-500/20'
                    : 'text-emerald-400 hover:text-emerald-300'
                }`}
              >
                <Car className="w-3.5 h-3.5" />
                <span>Nanivio Drive (Uba Driver)</span>
              </button>
            </div>

            {/* Header info banner */}
            <div className="p-3 rounded-2xl bg-slate-950/60 border border-emerald-500/20 flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  {bizCategoryType === 'nanivio_drive' ? (
                    <>
                      <Car className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Nanivio Drive Partner Onboarding</span>
                    </>
                  ) : (
                    <>
                      <Building2 className="w-3.5 h-3.5 text-blue-400" />
                      <span>Corporate Entity Registration</span>
                    </>
                  )}
                </div>
                <div className="text-[10px] text-slate-400">
                  {bizCategoryType === 'nanivio_drive'
                    ? 'Driver and vehicle registration'
                    : `Step ${bizStep} of 2 Â· Permanent Business NV ID`}
                </div>
              </div>
              <span className={`text-[10px] px-2 py-0.5 rounded-full border ${
                bizCategoryType === 'nanivio_drive'
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30 font-bold'
                  : 'bg-blue-500/20 text-blue-300 border-blue-500/30'
              }`}>
                {bizCategoryType === 'nanivio_drive' ? 'Driver Partner' : 'Enterprise'}
              </span>
            </div>

            {/* Standard Business Step 1 */}
            {bizCategoryType === 'standard' && bizStep === 1 && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300">Registered Business / Organization Name</label>
                  <input
                    type="text"
                    value={bizName}
                    onChange={(e) => setBizName(e.target.value)}
                    placeholder="e.g. Acme Enterprise Ltd"
                    required
                    className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">Business Type</label>
                    <select
                      value={bizType}
                      onChange={(e) => setBizType(e.target.value)}
                      className="w-full px-2.5 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white"
                    >
                      <option value="Private Limited Company (LTD)">Private Limited Company (LTD)</option>
                      <option value="Corporation / PLC">Corporation / PLC</option>
                      <option value="Non-Governmental Org (NGO)">Non-Governmental Org (NGO)</option>
                      <option value="Sole Proprietorship">Sole Proprietorship</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">Industry / Sector</label>
                    <input
                      type="text"
                      value={bizCategory}
                      onChange={(e) => setBizCategory(e.target.value)}
                      placeholder="Industry or sector"
                      className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="input-business-description" className="text-xs font-semibold text-slate-300">Business description <span className="font-normal text-slate-500">(optional)</span></label>
                  <textarea
                    id="input-business-description"
                    value={bizDesc}
                    onChange={(e) => setBizDesc(e.target.value)}
                    placeholder="Describe your organization and the services it offers."
                    rows={3}
                    className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300">Corporate Email</label>
                  <input
                    type="email"
                    name="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={bizEmail}
                    onChange={(e) => setBizEmail(e.target.value)}
                    placeholder="contact@example.com"
                    required
                    className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300">Official Phone & Calling Code</label>
                  <div className="flex items-center gap-2">
                    <div className={`country-selector-choice ${bizCountry ? '' : 'country-unselected'}`}>
                      <CountryCallingCodeSelector
                        id="business-country-selector"
                        value={bizCallingCode}
                        selectedCountryName={bizCountry}
                        onChange={(dialCode, countryName) => {
                          setBizCallingCode(dialCode);
                          if (countryName) setBizCountry(countryName);
                        }}
                      />
                    </div>
                    <input
                      type="tel"
                      value={bizPhone}
                      onChange={(e) => setBizPhone(e.target.value)}
                      placeholder="Your phone number"
                      required
                      autoComplete="tel-national"
                      aria-label="Business phone number"
                      className="flex-1 px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white"
                    />
                  </div>
                  {verificationPanel(bizEmail, bizPhone, bizCallingCode, bizCountry)}
                  {!bizCountry && <p className="text-[11px] text-amber-700">Choose your country from the calling-code selector.</p>}
                </div>

                <button
                  type="button"
                  onClick={() => setBizStep(2)}
                  className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Next: Authorized Representative &amp; Compliance</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Standard Business Step 2 */}
            {bizCategoryType === 'standard' && bizStep === 2 && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">Authorized Representative</label>
                    <input
                      type="text"
                      value={bizRepName}
                      onChange={(e) => setBizRepName(e.target.value)}
                      placeholder="Full legal name"
                      required
                      className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">Title</label>
                    <input
                      type="text"
                      value={bizRepTitle}
                      onChange={(e) => setBizRepTitle(e.target.value)}
                      placeholder="Managing Director"
                      className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300">Create Corporate Password</label>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={bizPassword}
                    onChange={(e) => setBizPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    required
                    minLength={8}
                    className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300">Settlement Payout Account</label>
                  <input
                    type="text"
                    value={bizPayoutAccount}
                    onChange={(e) => setBizPayoutAccount(e.target.value)}
                    placeholder="Bank or payout account details"
                    className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white"
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setBizStep(1)}
                    className="w-1/3 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 text-xs font-medium cursor-pointer"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={isLoading}
                    className="w-2/3 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {isLoading ? (
                      <div className="w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <>
                        <span>Submit Business Registration</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* NANIVIO DRIVE (UBA DRIVER) FORM */}
            {bizCategoryType === 'nanivio_drive' && (
              <div className="space-y-3.5">
                <div className="p-2.5 rounded-xl bg-emerald-950/30 border border-emerald-500/30 text-xs text-emerald-200 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    Add your driver and vehicle details for review. No location is required during registration.
                  </span>
                </div>

                {/* Driver Info */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">Driver Full Legal Name</label>
                    <input
                      type="text"
                      value={bizRepName}
                      onChange={(e) => setBizRepName(e.target.value)}
                      placeholder="e.g. Samuel K. Asante"
                      required
                      className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">Driver's License Number</label>
                    <input
                      type="text"
                      value={driverLicenseNumber}
                      onChange={(e) => setDriverLicenseNumber(e.target.value)}
                      placeholder="License number as issued"
                      required
                      className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white"
                    />
                  </div>
                </div>

                {/* Phone and Email */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">Email Address</label>
                    <input
                      type="email"
                      name="email"
                      autoComplete="email"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={bizEmail}
                      onChange={(e) => setBizEmail(e.target.value)}
                    placeholder="you@example.com"
                      required
                      className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">Driver phone number</label>
                    <div className="flex items-center gap-1.5">
                      <div className={`country-selector-choice ${bizCountry ? '' : 'country-unselected'}`}>
                        <CountryCallingCodeSelector
                          id="driver-country-selector"
                          value={bizCallingCode}
                          selectedCountryName={bizCountry}
                          onChange={(dialCode, countryName) => {
                            setBizCallingCode(dialCode);
                            if (countryName) setBizCountry(countryName);
                          }}
                        />
                      </div>
                      <input
                        type="tel"
                        value={bizPhone}
                        onChange={(e) => setBizPhone(e.target.value)}
                        placeholder="Your phone number"
                        required
                        className="flex-1 px-2.5 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white"
                      />
                    </div>
                    {verificationPanel(bizEmail, bizPhone, bizCallingCode, bizCountry)}
                    {!bizCountry && <p className="text-[11px] text-amber-700">Choose your country from the calling-code selector.</p>}
                  </div>
                </div>

                {/* Vehicle Specifications */}
                <div className="p-3 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-2.5">
                  <span className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                    <Car className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Vehicle &amp; Fleet Specifications</span>
                  </span>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-slate-400">Make</label>
                      <input
                        type="text"
                        value={driverVehicleMake}
                        onChange={(e) => setDriverVehicleMake(e.target.value)}
                        placeholder="Vehicle make"
                        required
                        className="w-full px-2 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-slate-400">Model</label>
                      <input
                        type="text"
                        value={driverVehicleModel}
                        onChange={(e) => setDriverVehicleModel(e.target.value)}
                        placeholder="Vehicle model"
                        required
                        className="w-full px-2 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-slate-400">Year</label>
                      <input
                        type="number"
                        value={driverVehicleYear}
                        onChange={(e) => setDriverVehicleYear(Number(e.target.value))}
                        min={1950}
                        max={new Date().getFullYear()}
                        required
                        className="w-full px-2 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-slate-400">Color</label>
                      <input
                        type="text"
                        value={driverVehicleColor}
                        onChange={(e) => setDriverVehicleColor(e.target.value)}
                        placeholder="Vehicle color"
                        required
                        className="w-full px-2 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-slate-400">Plate Number</label>
                      <input
                        type="text"
                        value={driverPlateNumber}
                        onChange={(e) => setDriverPlateNumber(e.target.value)}
                        placeholder="Vehicle plate number"
                        required
                        className="w-full px-2 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-emerald-300 font-mono font-bold"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-slate-400">Seats</label>
                      <input
                        type="number"
                        value={driverSeats || ''}
                        onChange={(e) => setDriverSeats(Number(e.target.value))}
                        min={1}
                        max={8}
                        required
                        className="w-full px-2 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-slate-400">Service Category</label>
                      <select
                        value={driverServiceTier}
                        onChange={(e) => setDriverServiceTier(e.target.value as RideServiceTier)}
                        className="w-full px-1.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
                      >
                        <option value="standard">Nanivio Go</option>
                        <option value="comfort">Nanivio Comfort</option>
                        <option value="xl">Nanivio XL (6-Seat)</option>
                        <option value="executive">Nanivio Executive</option>
                        <option value="delivery">Nanivio Delivery</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1 text-xs">
                    <label className="flex items-center gap-2 cursor-pointer text-slate-300">
                      <input
                        type="checkbox"
                        checked={driverHasAC}
                        onChange={(e) => setDriverHasAC(e.target.checked)}
                        className="rounded accent-emerald-500"
                      />
                      <span>Air Conditioning (A/C) Equipped</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer text-emerald-400 font-semibold">
                      <input
                        type="checkbox"
                        checked={driverOffersRental}
                        onChange={(e) => setDriverOffersRental(e.target.checked)}
                        className="rounded accent-emerald-500"
                      />
                      <span>Enable for Uba Car Renting</span>
                    </label>
                  </div>

                  {driverOffersRental && (
                    <div className="p-2 rounded-xl bg-slate-900 border border-slate-700 flex items-center justify-between gap-3 text-xs">
                      <span className="text-slate-300">Daily Car Rental Rate:</span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-slate-400 font-mono">GHâ‚µ</span>
                        <input
                          type="number"
                          value={driverRentalRatePerDay}
                          onChange={(e) => setDriverRentalRatePerDay(Number(e.target.value))}
                          min={1}
                          required
                          className="w-24 px-2 py-1 bg-slate-950 border border-slate-600 rounded text-xs text-emerald-400 font-mono font-bold"
                        />
                        <span className="text-[10px] text-slate-400">/day</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Spoken Languages across Nanivio App */}
                <div className="space-y-1.5 p-3 rounded-2xl bg-slate-950/80 border border-slate-800">
                  <label className="text-xs font-semibold text-slate-300 flex items-center justify-between">
                    <span>Driver Spoken Languages</span>
                    <span className="text-[10px] text-emerald-400 font-medium">Multilingual Langpretation</span>
                  </label>
                  <p className="text-[11px] text-slate-400">
                    Select the languages you speak fluently to match with local &amp; international riders:
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1 max-h-28 overflow-y-auto">
                    {SUPPORTED_LANGUAGES.map((lang) => {
                      const isSelected = driverSpokenLangs.includes(lang.code);
                      return (
                        <button
                          key={lang.code}
                          type="button"
                          onClick={() => {
                            if (isSelected) {
                              setDriverSpokenLangs((prev) => prev.filter((c) => c !== lang.code));
                            } else {
                              setDriverSpokenLangs((prev) => [...prev, lang.code]);
                            }
                          }}
                          className={`px-2.5 py-1 rounded-lg text-xs flex items-center gap-1 transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold'
                              : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-white'
                          }`}
                        >
                          <span>{lang.flag}</span>
                          <span>{lang.name}</span>
                          {isSelected && <Check className="w-3 h-3 text-emerald-400 ml-0.5" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Password and MoMo Settlement */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">Driver App Password</label>
                    <input
                      type="password"
                      value={bizPassword}
                      onChange={(e) => setBizPassword(e.target.value)}
                      placeholder="Min 6 characters"
                      required
                      className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">Driver MoMo / Bank Payout</label>
                    <input
                      type="text"
                      value={bizPayoutAccount}
                      onChange={(e) => setBizPayoutAccount(e.target.value)}
                      placeholder="Payout account details"
                      required
                      className="w-full px-3 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-white"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-emerald-500/20 disabled:opacity-50"
                >
                  {isLoading ? (
                    <div className="w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <>
                      <Car className="w-4 h-4" />
                      <span>Complete Nanivio Drive Registration</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              </div>
            )}
          </form>
        )}

        {/* ------------------------------------------------------------- */}
        {/* VIEW 5: PROTECTED ADMIN ACCESS GATEWAY */}
        {/* ------------------------------------------------------------- */}
        {activeTab === 'admin' && (
          <form onSubmit={handleAdminSignIn} className="space-y-4">
            <div className="p-4 rounded-2xl bg-amber-950/40 border border-amber-500/40 space-y-1.5">
              <div className="flex items-center gap-2 text-amber-300 font-bold text-xs">
                <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Restricted Gateway Â· Authorized Personnel Only</span>
              </div>
              <p className="text-[11px] text-amber-200/80 leading-relaxed">
                This administrative terminal provides sovereign control over feature switches, pricing engines, user suspension, and verification queues.
              </p>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-300">Admin NV ID or Official Email</label>
              <input
                id="input-admin-identifier"
                type="text"
                value={adminIdentifier}
                onChange={(e) => setAdminIdentifier(e.target.value)}
                placeholder="Admin email or Nanivio ID"
                required
                className="w-full px-3.5 py-2.5 bg-slate-950/80 border border-amber-500/40 rounded-xl text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500/50"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-300">Security Key / Password</label>
              <input
                id="input-admin-password"
                type="password"
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                placeholder="â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢"
                required
                className="w-full px-3.5 py-2.5 bg-slate-950/80 border border-amber-500/40 rounded-xl text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500/50"
              />
            </div>

            <button
              id="btn-submit-admin-signin"
              type="submit"
              disabled={isLoading}
              className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs shadow-lg shadow-amber-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isLoading ? (
                <div className="w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>Authenticate Admin Access</span>
                </>
              )}
            </button>
          </form>
        )}

        {/* Security Badge Footer */}
        {activeTab !== 'admin' && (
          <div className="pt-3 border-t border-slate-800/80 flex items-center justify-center text-[11px] text-slate-500">
            <div className="flex items-center gap-1.5">
              <Lock className="w-3 h-3 text-slate-600" />
              <span>Never share your password or verification code.</span>
            </div>
          </div>
        )}
      </div>

      </>)}

      <p className="auth-tagline">Bridging People. Building a Connected World.</p>

      {/* Account Recovery Drawer Modal */}
      <AnimatePresence>
        {isRecoveryOpen && (
          <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <HelpCircle className="w-5 h-5 text-emerald-400" />
                  <h3 className="text-sm font-bold text-white">{authTxt.recoveryTitle}</h3>
                </div>
                <button
                  type="button"
                  aria-label={authTxt.recoveryCancel}
                  onClick={() => {
                    setIsRecoveryOpen(false);
                    setRecoveryMessage(null);
                  }}
                  className="text-slate-400 hover:text-white text-xs px-2 py-1"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <p className="text-xs text-slate-400">
                {authTxt.recoverySubtitle}
              </p>

              <form onSubmit={handleRecoveryRequest} className="space-y-3">
                <input
                  type="text"
                  value={recoveryId}
                  onChange={(e) => setRecoveryId(e.target.value)}
                  placeholder={authTxt.recoveryInputLabel}
                  required
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white"
                />

                {recoveryMessage && (
                  <div role={recoveryError ? 'alert' : 'status'} className={`p-3 rounded-xl bg-slate-950 border text-xs ${recoveryError ? 'border-red-500/30 text-red-200' : 'border-emerald-500/30 text-emerald-300'}`}>
                    {recoveryMessage}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full py-2.5 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs"
                >
                  {authTxt.recoveryBtn}
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};



