import React, { createContext, useContext, useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import confetti from 'canvas-confetti';
import { isIncomingCallCaption } from '../shared/callCaption';
import { useCallLanguageSync } from '../lib/useCallLanguageSync';
import { prepareChatTranslation } from '../lib/chatTranslation';
import { ChatSendError } from '../lib/chatSendFeedback';
import {
  SupportedLanguageCode,
  SUPPORTED_LANGUAGES,
  Participant,
  SavedContact,
  CallSession,
  CallType,
  CallStatus,
  LangpretationState,
  ChatMessage,
  Conversation,
  ExpertProvider,
  LiveAdCampaign,
  WalletCurrencyBalance,
  FinancialTransaction,
  UserBillingPlan,
  PlanTier,
  AdminFeatureSwitches,
  AdminPricingEngine,
  VoiceNoteData,
  MalviContextMemory,
  CallLogRecord,
  ChatNotificationToast,
  UserSettings,
  UserSecuritySession,
  SafetyReport,
  NavigationTab,
} from '../types';
import { NanivioTranslatorEngine } from '../lib/translator-engine/engine';
import { NanivioTtsAudioGenerator } from '../lib/translator-engine/audio/ttsAudioGenerator';
import {
  CONTACT_PARTICIPANTS,
  INITIAL_SAVED_CONTACTS,
  INITIAL_EXPERTS,
  INITIAL_ADS,
  INITIAL_CONVERSATIONS,
  INITIAL_MESSAGES,
  INITIAL_WALLETS,
  INITIAL_TRANSACTIONS,
  USER_PLANS,
  INITIAL_ADMIN_PAYMENT_GATEWAYS,
  INITIAL_USER_SETTINGS,
  INITIAL_SECURITY_SESSIONS,
} from '../data/mockData';
import { lookupNanivioUser, normalizeNanivioNumber } from '../utils/userLookup';
import { agoraClient, AgoraTelemetryStats } from '../lib/agoraClient';
import { callMediaErrorMessage, callMediaFailureDetails, finishAnsweredCall } from '../lib/callMediaErrors';
import { CallLifecycle } from '../lib/callLifecycle';
import { waitForCallAnswerConfirmation } from '../lib/callAnswerConfirmation';
import { streamClient, StreamClientState } from '../lib/streamClient';
import { startChatHistorySync } from '../lib/chatHistorySync';
import { linkedPrivateConversation, privateConversationChannel, publishPrivateMessage, restoredPrivateMessage } from '../lib/privateChat';
import { durableChatMedia } from '../lib/chatAttachments';
import { saveUserSettings } from '../lib/userSettingsPersistence';
import { ownedChatSnapshot, readPrivateChatCache, writePrivateChatCache } from '../lib/privateChatStorage';
import { realtimeClient, IncomingCallEvent, RealtimeUser } from '../lib/realtimeClient';
import { buildMalviContextMemory } from '../lib/malviMemory';
import { billingClient, UserBillingSummaryResponse } from '../lib/billingClient';
import i18n from '../i18n';
import {
  startRingtone,
  startIncomingRingtone,
  playCallConnectedTone,
  playCallEndedTone,
  playChatMessageTone,
  playMessageSentTone,
  showBrowserNotification,
  RingtoneHandle,
} from '../utils/dtmfTones';
import {
  BillingTransaction,
  BillingInvoice,
  BillingSubscriptionPlan,
  UserSubscriptionState,
  BillingUsageSession,
  BillingPromotionalCredit,
  BillingDispute,
  BillingPreviewRequest,
  BillingPreviewResponse,
  EmergencyBillingControls,
  AdminPaymentGatewayDetails,
  CommunicationMinutePackage,
  MalviSubscriptionPlan,
  MalviSubscriptionTier,
  UserMalviSubscriptionState,
  LangpretationMeterData,
} from '../types/billing';
import type {
  NanivioUser,
  AccountRole,
  AccountStatus,
  VerificationStatus,
  ExpertApplication,
  BusinessApplication,
  DriverVerificationApplication,
  DriverSignUpData,
  AdminAuditLogEntry,
  UserDossierResponse,
  PersonalSignUpData,
  ExpertSignUpData,
  BusinessSignUpData,
} from '../types/auth';
import { authClient } from '../lib/authClient';
import { requestAccountDeactivation } from '../lib/accountDeactivation';
import { authenticatedFetch } from '../lib/authenticatedFetch';

interface NanivioContextType {
  // Authentication & Permanent NV Identity
  authUser: NanivioUser | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isAuthModalOpen: boolean;
  setIsAuthModalOpen: (open: boolean) => void;
  authMode: 'signin' | 'personal' | 'expert' | 'business' | 'admin' | 'driver';
  setAuthMode: (mode: 'signin' | 'personal' | 'expert' | 'business' | 'admin' | 'driver') => void;
  signIn: (identifier: string, password: string) => Promise<NanivioUser>;
  acceptSocialSignIn: (user: NanivioUser) => void;
  signUpPersonal: (data: PersonalSignUpData) => Promise<NanivioUser>;
  signUpExpert: (data: ExpertSignUpData) => Promise<NanivioUser>;
  signUpBusiness: (data: BusinessSignUpData) => Promise<NanivioUser>;
  signUpDriver: (data: DriverSignUpData) => Promise<NanivioUser>;
  signOut: () => Promise<void>;
  updateUserProfile: (updates: Partial<NanivioUser>) => Promise<void>;
  quickSwitchDemoUser: (role: 'personal' | 'expert' | 'business' | 'admin' | 'driver') => Promise<void>;
  signInWithAdminToken: (masterKey: string) => Promise<NanivioUser>;

  // Admin Operations & Review Queues
  adminUsersList: NanivioUser[];
  adminExpertsList: ExpertApplication[];
  adminBusinessesList: BusinessApplication[];
  adminDriversList: DriverVerificationApplication[];
  adminAuditLogs: AdminAuditLogEntry[];
  fetchAdminUsers: (q?: string, role?: AccountRole, status?: AccountStatus) => Promise<void>;
  searchDossierByNvId: (nvId: string) => Promise<UserDossierResponse | null>;
  updateUserStatus: (userId: string, status: AccountStatus, reason?: string) => Promise<void>;
  adminGrantUserSubscriptionOrMinutes: (
    userId: string,
    tier: string,
    minutes: number,
    isTrial: boolean,
    notes?: string,
    requestId?: string
  ) => Promise<{ success: boolean; message: string; user: NanivioUser; subscription: any }>;
  fetchAdminExperts: (status?: VerificationStatus) => Promise<void>;
  reviewExpert: (appId: string, action: 'APPROVE' | 'REJECT' | 'REQUEST_INFO' | 'SUSPEND', notes?: string) => Promise<void>;
  toggleExpertFeatured: (appId: string, featured: boolean) => Promise<void>;
  fetchAdminBusinesses: (status?: VerificationStatus) => Promise<void>;
  reviewBusiness: (appId: string, action: 'APPROVE' | 'REJECT' | 'REQUEST_INFO' | 'SUSPEND', notes?: string) => Promise<void>;
  fetchAdminDrivers: (status?: VerificationStatus) => Promise<void>;
  reviewDriver: (appId: string, action: 'APPROVE' | 'REJECT' | 'REQUEST_INFO' | 'SUSPEND', notes?: string) => Promise<void>;
  fetchAdminAuditLogs: (limit?: number, targetNvId?: string, action?: string) => Promise<void>;

  // Navigation & User
  activeTab: NavigationTab;
  setActiveTab: (tab: NavigationTab) => void;
  currentUser: Participant;
  inCallNotice: { type: 'warning' | 'fallback' | 'exhausted'; message: string; timestamp: number } | null;
  dismissInCallNotice: () => void;
  // Separated Language Concepts
  appLanguage: string;
  setAppLanguage: (lang: string) => void;
  speakingLanguage: string;
  setSpeakingLanguage: (lang: string) => void;
  translationLanguage: string;
  setTranslationLanguage: (lang: string) => void;
  myLanguage: SupportedLanguageCode;
  setMyLanguage: (lang: SupportedLanguageCode) => void;
  globalLangpretationEnabled: boolean;
  setGlobalLangpretationEnabled: (val: boolean) => void;
  
  // Cross-View Contextual Memory Layer for Malvi AI
  getMalviMemorySnapshot: () => MalviContextMemory;
  
  // Audio & Video Calling (Powered by Agora RTC Engine & Live WebRTC Signaling)
  activeCall: CallSession | null;
  incomingCall: IncomingCallEvent | null;
  onlineUsers: RealtimeUser[];
  agoraStats: AgoraTelemetryStats;
  callLogs: CallLogRecord[];
  clearCallLogs: () => void;
  clearMissedCallLogs: () => void;
  start1on1Call: (contact: Participant, type: 'audio' | 'video', isExpert?: boolean, expert?: ExpertProvider) => void;
  startGroupCall: (participants: Participant[], type: 'audio' | 'video') => void;
  forceConnectCall: () => void;
  acceptIncomingCall: (callId?: string) => void;
  declineIncomingCall: (callId?: string) => void;
  endCall: () => void;
  toggleCallLangpretation: () => void;
  callTranslationRequest: {callId:string;requestId:string;sponsorId:string}|null;
  respondToCallTranslationRequest: (accepted:boolean) => void;
  callBillingNotice: {message:string;subscriptionRequired?:boolean}|null;
  dismissCallBillingNotice: () => void;
  toggleCallMute: () => void;
  toggleCallVideo: () => void;
  processLiveSpeechUtterance: (speakerId: string, text: string, audio?: {audioBase64:string;signal:AbortSignal}) => Promise<void>;
  
  // Chat & Voice Notes (Powered by GetStream Chat)
  streamState: StreamClientState;
  chatSyncError: string | null;
  conversations: Conversation[];
  activeConversationId: string;
  setActiveConversationId: (id: string) => void;
  messages: Record<string, ChatMessage[]>;
  chatNotificationToast: ChatNotificationToast | null;
  dismissChatNotificationToast: () => void;
  sendMessage: (text: string) => Promise<void>;
  prepareVoiceNoteOriginal: (audioBlobUrl: string) => Promise<string>;
  sendVoiceNote: (
    duration: number,
    transcript: string,
    audioBlobUrl?: string,
    isLangpretation?: boolean,
    translatedAudioUrl?: string,
    translatedTranscript?: string,
    targetLang?: string,
    sourceLang?: string
  ) => Promise<void>;
  sendMediaMessage: (media: {
    type: 'image' | 'video' | 'document';
    url: string;
    caption?: string;
    fileName?: string;
    fileSize?: string;
  }) => Promise<void>;
  deleteMessage: (conversationId: string, messageId: string) => void;
  reactToMessage: (conversationId: string, messageId: string, emoji: string) => void;
  forwardMessage: (message: ChatMessage, targetConvIds: string[]) => Promise<void>;
  replyingToMessage: ChatMessage | null;
  setReplyingToMessage: (msg: ChatMessage | null) => void;
  pinConversation: (convId: string) => void;
  archiveConversation: (convId: string) => void;
  muteConversation: (convId: string) => void;
  createGroup: (title: string, description: string, participantIds: string[], avatar?: string) => Promise<Conversation>;
  updateGroup: (convId: string, updates: { title?: string; description?: string }) => void;
  addMembersToGroup: (convId: string, participantIds: string[]) => void;
  removeMemberFromGroup: (convId: string, participantId: string) => void;
  promoteGroupAdmin: (convId: string, participantId: string) => void;
  dismissGroupAdmin: (convId: string, participantId: string) => void;
  startDirectChatWithUser: (participant: Participant) => string;
  startDirectChatByNvId: (nvId: string) => Promise<{ success: boolean; conversationId?: string; error?: string }>;

  // User Settings, Privacy & Safety
  userSettings: UserSettings;
  updateUserSettings: (updates: Partial<UserSettings>) => void;
  settingsSaveStatus: 'loading' | 'idle' | 'saving' | 'error';
  userSecuritySessions: UserSecuritySession[];
  terminateOtherSessions: () => void;
  deactivateAccount: (reason?: string) => Promise<void>;
  blockUser: (userId: string) => void;
  unblockUser: (userId: string) => void;
  restrictUser: (userId: string) => void;
  unrestrictUser: (userId: string) => void;
  submitSafetyReport: (report: Omit<SafetyReport, 'id' | 'timestamp'>, shouldBlock?: boolean, shouldRestrict?: boolean) => Promise<void>;

  // Settings & Edit Profile Modals
  isSettingsModalOpen: boolean;
  setIsSettingsModalOpen: (open: boolean) => void;
  settingsActiveTab: 'privacy' | 'notifications' | 'data' | 'language' | 'theme' | 'security' | 'account' | 'about';
  setSettingsActiveTab: (tab: 'privacy' | 'notifications' | 'data' | 'language' | 'theme' | 'security' | 'account' | 'about') => void;
  isEditProfileModalOpen: boolean;
  setIsEditProfileModalOpen: (open: boolean) => void;

  // Saved Contacts & Directory Module
  contacts: SavedContact[];
  addContact: (contact: Omit<SavedContact, 'id' | 'createdAt'>) => Promise<SavedContact>;
  updateContact: (id: string, updates: Partial<SavedContact>) => void;
  deleteContact: (id: string) => void;
  toggleFavoriteContact: (id: string) => void;
  
  // Live Ads & Services
  experts: ExpertProvider[];
  ads: LiveAdCampaign[];
  selectedExpert: ExpertProvider | null;
  setSelectedExpert: (exp: ExpertProvider | null) => void;
  isLiveAdsCollapsed: boolean;
  toggleLiveAdsCollapse: () => void;
  
  // Fintech & Billing
  wallets: WalletCurrencyBalance[];
  transactions: FinancialTransaction[];
  currentPlan: UserBillingPlan;
  changePlan: (tier: PlanTier) => void;
  sendMoney: (recipientName: string, amount: number, currency: 'GHS' | 'USD', channel: string, note?: string) => Promise<boolean>;
  buyLangpretationBundle: (minutes: number, costGHS: number) => Promise<void>;
  depositViaGateway: (
    gateway: 'mobileMoney' | 'cardPayment' | 'payPal' | 'googlePay' | 'applePay' | 'bankPayment',
    amount: number,
    currency: string,
    details?: any
  ) => Promise<{ success: boolean; referenceId: string; message: string }>;
  transferP2PByNvId: (
    recipientNvId: string,
    amount: number,
    currency: string,
    note?: string
  ) => Promise<{ success: boolean; recipientName?: string; referenceId?: string; error?: string }>;
  subscribeWithGateway: (
    planTier: PlanTier,
    gateway: 'mobileMoney' | 'cardPayment' | 'payPal' | 'googlePay' | 'applePay' | 'bankPayment',
    cycle: 'MONTHLY' | 'ANNUAL',
    details?: any
  ) => Promise<{ success: boolean; referenceId: string; message: string }>;
  topUpMinutesWithGateway: (
    minutes: number,
    cost: number,
    currency: string,
    gateway: 'mobileMoney' | 'cardPayment' | 'payPal' | 'googlePay' | 'applePay' | 'bankPayment',
    details?: any
  ) => Promise<{ success: boolean; referenceId: string; message: string }>;

  // Universal Billing & Monetization Engine State & Methods
  billingSummary: UserBillingSummaryResponse | null;
  billingSyncError: string | null;
  billingPlans: BillingSubscriptionPlan[];
  userInvoices: BillingInvoice[];
  userDisputes: BillingDispute[];
  activeUsageSession: BillingUsageSession | null;
  emergencyControls: EmergencyBillingControls | null;
  refreshBilling: () => Promise<void>;
  previewBillingCharge: (req: BillingPreviewRequest) => Promise<BillingPreviewResponse>;
  startBillingSession: (params: {
    sessionId: string;
    serviceType: string;
    usageType: string;
    currency?: string;
    isLangpretationActive?: boolean;
    providerId?: string;
    sourceLang?: string;
    targetLang?: string;
  }) => Promise<BillingUsageSession>;
  updateBillingMeter: (sessionId: string, elapsedSeconds: number) => Promise<BillingUsageSession | null>;
  completeBillingSession: (sessionId: string) => Promise<{ transaction: BillingTransaction; invoice: BillingInvoice } | null>;
  redeemBillingVoucher: (code: string) => Promise<{ credit: BillingPromotionalCredit; message: string }>;
  createBillingDispute: (params: { transactionId: string; reason: string; userExplanation: string }) => Promise<BillingDispute>;
  upgradeSubscriptionPlan: (tier: string, cycle?: 'MONTHLY' | 'ANNUAL') => Promise<UserSubscriptionState>;

  // Admin Center & Payment Gateway Settings
  adminFeatures: AdminFeatureSwitches;
  adminPricing: AdminPricingEngine;
  adminPaymentGateways: AdminPaymentGatewayDetails;
  updateAdminFeature: (key: keyof AdminFeatureSwitches, value: boolean) => void;
  updateAdminPricing: (key: keyof AdminPricingEngine, value: number) => void;
  updatePaymentGatewayDetails: (gatewayKey: keyof AdminPaymentGatewayDetails, updates: any) => void;
  adminAdjustUserMinutes: (minutesToAdd: number, reason?: string) => void;
  adminAdjustUserQuota: (newQuota: number) => void;
  
  // Subscription & Live Langpretation Meter State
  isSubscribed: boolean;
  isFreeTrialActive: boolean;
  freeTrialMinutesRemaining: number;
  usedLangpretationMinutes: number;
  startFreeTrial: () => void;
  adminSetMeterDigits: (remaining: number, quota: number, used?: number) => void;
  adminSetSubscriptionStatus: (isSubscribed: boolean, isFreeTrial: boolean, trialMinutes?: number) => void;

  // Communication Minutes, Separate Malvi Subscriptions & Production Live Meter
  communicationMinutePackages: CommunicationMinutePackage[];
  malviPlans: MalviSubscriptionPlan[];
  malviSubscription: UserMalviSubscriptionState | null;
  langpretationMeter: LangpretationMeterData | null;
  isMalviHubOpen: boolean;
  setIsMalviHubOpen: (open: boolean) => void;
  isMinutesModalOpen: boolean;
  setIsMinutesModalOpen: (open: boolean) => void;
  purchaseCommunicationMinutes: (packageId: string, paymentMethod?: 'SERVICE_VALUE' | 'PAYSTACK', currency?: string, requestId?: string, expectedAmount?: number) => Promise<any>;
  subscribeMalviPlan: (tier: MalviSubscriptionTier, cycle?: 'MONTHLY' | 'ANNUAL', paymentMethod?: 'SERVICE_VALUE' | 'PAYSTACK', currency?: string) => Promise<any>;
  recordLangpretationUsage: (channel: 'AUDIO_CALL' | 'VIDEO_CALL' | 'GROUP_AUDIO' | 'VOICE_NOTE' | 'TEXT_CHAT', minutes: number, sourceLang?: string, targetLang?: string, sessionId?: string) => Promise<any>;
  recordMalviVideoUsage: (seconds: number) => Promise<any>;
  pendingBillingAction: {
    paymentMethod?: 'PAYSTACK' | 'USDT' | 'NANIVIO_CREDIT';
    subTab?: 'overview' | 'flow' | 'plans' | 'transfer' | 'calculator' | 'invoices' | 'disputes' | 'b2b' | 'malvi';
    planTier?: string;
    cycle?: 'MONTHLY' | 'ANNUAL';
    purpose?: 'SUBSCRIPTION' | 'MALVI_SUBSCRIPTION' | 'COMMUNICATION_MINUTES';
  } | null;
  setPendingBillingAction: React.Dispatch<React.SetStateAction<{
    paymentMethod?: 'PAYSTACK' | 'USDT' | 'NANIVIO_CREDIT';
    subTab?: 'overview' | 'flow' | 'plans' | 'transfer' | 'calculator' | 'invoices' | 'disputes' | 'b2b' | 'malvi';
    planTier?: string;
    cycle?: 'MONTHLY' | 'ANNUAL';
    purpose?: 'SUBSCRIPTION' | 'MALVI_SUBSCRIPTION' | 'COMMUNICATION_MINUTES';
  } | null>>;
  openBillingWithPlan: (tier: string, purpose?: 'SUBSCRIPTION' | 'MALVI_SUBSCRIPTION', cycle?: 'MONTHLY' | 'ANNUAL', paymentMethod?: 'PAYSTACK' | 'USDT' | 'NANIVIO_CREDIT') => void;

  // Cinematic Video Effect
  activeCelebrationEffect: { show: boolean; mode: 'signin' | 'signup' | 'intro' } | null;
  triggerCelebrationEffect: (mode: 'signin' | 'signup' | 'intro') => void;
  clearCelebrationEffect: () => void;
  
  // Modals / UI
  isLanguageModalOpen: boolean;
  setIsLanguageModalOpen: (open: boolean) => void;
}

const NanivioContext = createContext<NanivioContextType | undefined>(undefined);

export const NanivioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Navigation - default to communication home experience
  const [activeTab, setActiveTab] = useState<NavigationTab>('home');
  const [inCallNotice, setInCallNotice] = useState<{ type: 'warning' | 'fallback' | 'exhausted'; message: string; timestamp: number } | null>(null);
  const dismissInCallNotice = useCallback(() => setInCallNotice(null), []);

  // Authentication & Permanent NV Identity State
  const [authUser, setAuthUser] = useState<NanivioUser | null>(() => authClient.getStoredUser());
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => !!authClient.getToken());
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [authMode, setAuthMode] = useState<'signin' | 'personal' | 'expert' | 'business' | 'admin' | 'driver'>('signin');
  const [activeCelebrationEffect, setActiveCelebrationEffect] = useState<{ show: boolean; mode: 'signin' | 'signup' | 'intro' } | null>(null);

  const triggerCelebrationEffect = useCallback((mode: 'signin' | 'signup' | 'intro') => {
    setActiveCelebrationEffect({ show: true, mode });
  }, []);

  const clearCelebrationEffect = useCallback(() => {
    setActiveCelebrationEffect(null);
  }, []);

  // Admin Review & Directory State
  const [adminUsersList, setAdminUsersList] = useState<NanivioUser[]>([]);
  const [adminExpertsList, setAdminExpertsList] = useState<ExpertApplication[]>([]);
  const [adminBusinessesList, setAdminBusinessesList] = useState<BusinessApplication[]>([]);
  const [adminDriversList, setAdminDriversList] = useState<DriverVerificationApplication[]>([]);
  const [adminAuditLogs, setAdminAuditLogs] = useState<AdminAuditLogEntry[]>([]);
  
  // User Profile & Language (Twi as default signature showcase)
  const [currentUser, setCurrentUser] = useState<Participant>(() => {
    const stored = authClient.getStoredUser();
    if (stored) {
      const initials = (stored.firstName.charAt(0) + stored.lastName.charAt(0)).toUpperCase() || 'NV';
      const mappedRole: 'user' | 'expert' | 'business' | 'admin' | 'driver' =
        stored.role === 'ADMIN'
          ? 'admin'
          : stored.role === 'EXPERT'
          ? 'expert'
          : stored.role === 'BUSINESS'
          ? 'business'
          : stored.role === 'DRIVER'
          ? 'driver'
          : 'user';
      return {
        id: stored.id,
        nvId: stored.nvId,
        nanivioNumber: stored.nvId,
        name: stored.displayName,
        email: stored.email,
        avatar: stored.avatar || '',
        initials,
        myLanguage: stored.preferredLanguage,
        country: stored.country,
        role: mappedRole,
        isExpert: stored.role === 'EXPERT',
      };
    }
    return {
      id: 'unauthenticated',
      nvId: '',
      nanivioNumber: '',
      name: 'Guest',
      email: '',
      avatar: '',
      initials: 'NV',
      myLanguage: 'en',
      country: '',
      role: 'user',
      isExpert: false,
    };
  });

  const isAdmin = authUser?.role === 'ADMIN' || currentUser?.role === 'admin';

  const syncCurrentUserFromAuth = useCallback((user: NanivioUser) => {
    setAuthUser(user);
    const initials = (user.firstName.charAt(0) + user.lastName.charAt(0)).toUpperCase() || 'NV';
    const mappedRole: 'user' | 'expert' | 'business' | 'admin' | 'driver' =
      user.role === 'ADMIN'
        ? 'admin'
        : user.role === 'EXPERT'
        ? 'expert'
        : user.role === 'BUSINESS'
        ? 'business'
        : user.role === 'DRIVER'
        ? 'driver'
        : 'user';

    setCurrentUser({
      id: user.id,
      nvId: user.nvId,
      nanivioNumber: user.nvId,
      name: user.displayName,
      email: user.email,
      avatar: user.avatar || '',
      initials,
      myLanguage: user.preferredLanguage,
      country: user.country,
      role: mappedRole,
      isExpert: user.role === 'EXPERT',
      expertRatePerMin: user.role === 'EXPERT' ? 12.5 : undefined,
    });
    setMyLanguageState(user.preferredLanguage);
  }, []);

  // Sync session on mount
  useEffect(() => {
    // A provider callback selects an identity explicitly. Do not race it with
    // restoration of a different account left in browser storage.
    if (window.location.pathname === '/auth/callback') return;
    const checkSession = async () => {
      try {
        const stored = authClient.getStoredUser();
        if (stored) {
          syncCurrentUserFromAuth(stored);
          setIsAuthenticated(true);
        }
        const serverUser = await authClient.getSession();
        if (serverUser) {
          syncCurrentUserFromAuth(serverUser);
          setIsAuthenticated(true);
        }
      } catch (err) {
        console.warn('Session verification fallback to stored session:', err);
      }
    };
    checkSession();
  }, [syncCurrentUserFromAuth]);

  // Auth Operations
  const acceptSocialSignIn = useCallback((user: NanivioUser) => {
    syncCurrentUserFromAuth(user);
    setIsAuthenticated(true);
    setIsAuthModalOpen(false);
    setActiveTab(user.role === 'ADMIN' ? 'admin' : user.role === 'DRIVER' ? 'services' : 'account');
    setActiveCelebrationEffect({ show: true, mode: 'signin' });
  }, [syncCurrentUserFromAuth]);
  const signIn = useCallback(async (identifier: string, password: string) => {
    const res = await authClient.signIn(identifier, password);
    syncCurrentUserFromAuth(res.user);
    setIsAuthenticated(true);
    setIsAuthModalOpen(false);
    setActiveTab(res.user.role === 'ADMIN' ? 'admin' : res.user.role === 'DRIVER' ? 'services' : 'account');
    setActiveCelebrationEffect({ show: true, mode: 'signin' });
    return res.user;
  }, [syncCurrentUserFromAuth]);

  const signUpPersonal = useCallback(async (data: PersonalSignUpData) => {
    const res = await authClient.registerPersonal(data);
    syncCurrentUserFromAuth(res.user);
    setIsAuthenticated(true);
    setIsAuthModalOpen(false);
    setActiveTab('account');
    setActiveCelebrationEffect({ show: true, mode: 'signup' });
    return res.user;
  }, [syncCurrentUserFromAuth]);

  const signUpExpert = useCallback(async (data: ExpertSignUpData) => {
    const res = await authClient.registerExpert(data);
    syncCurrentUserFromAuth(res.user);
    setIsAuthenticated(true);
    setIsAuthModalOpen(false);
    setActiveTab('account');
    setActiveCelebrationEffect({ show: true, mode: 'signup' });
    return res.user;
  }, [syncCurrentUserFromAuth]);

  const signUpBusiness = useCallback(async (data: BusinessSignUpData) => {
    const res = await authClient.registerBusiness(data);
    syncCurrentUserFromAuth(res.user);
    setIsAuthenticated(true);
    setIsAuthModalOpen(false);
    setActiveTab('account');
    setActiveCelebrationEffect({ show: true, mode: 'signup' });
    return res.user;
  }, [syncCurrentUserFromAuth]);

  const signUpDriver = useCallback(async (data: DriverSignUpData) => {
    const res = await authClient.registerDriver(data);
    syncCurrentUserFromAuth(res.user);
    setIsAuthenticated(true);
    setIsAuthModalOpen(false);
    setActiveTab('services');
    setActiveCelebrationEffect({ show: true, mode: 'signup' });
    return res.user;
  }, [syncCurrentUserFromAuth]);

  const signOut = useCallback(async () => {
    await authClient.signOut();
    setAuthUser(null);
    setIsAuthenticated(false);
    setCurrentUser({id:'unauthenticated',nvId:'',nanivioNumber:'',name:'Guest',email:'',avatar:'',initials:'NV',myLanguage:'en',country:'',role:'user',isExpert:false});
  }, []);

  const updateUserProfile = useCallback(async (updates: Partial<NanivioUser>) => {
    const updated = await authClient.updateProfile(updates);
    syncCurrentUserFromAuth(updated);
  }, [syncCurrentUserFromAuth]);

  const quickSwitchDemoUser = useCallback(async (_role: 'personal' | 'expert' | 'business' | 'admin' | 'driver') => {
    throw new Error('Demo account switching is disabled in production. Please sign in with a real Nanivio account.');
  }, []);

  const signInWithAdminToken = useCallback(async (masterKey: string) => {
    const res = await authClient.signInWithAdminToken(masterKey);
    syncCurrentUserFromAuth(res.user);
    setIsAuthenticated(true);
    setIsAuthModalOpen(false);
    setActiveTab('admin');
    setActiveCelebrationEffect({ show: true, mode: 'signin' });
    return res.user;
  }, [syncCurrentUserFromAuth]);

  // Live services dynamic experts sync
  const refreshLiveExperts = useCallback(async () => {
    try {
      const liveApps = await authClient.getLiveVerifiedExperts();
      if (liveApps.length > 0) {
        const mapped: ExpertProvider[] = liveApps.map((app) => ({
          id: app.id,
          name: app.fullName,
          avatar: app.avatar,
          initials: app.fullName.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase() || 'EX',
          title: app.title,
          category: (app.category as any) || 'Tech & AI',
          rating: 4.9,
          reviewCount: 32,
          bio: app.bio,
          location: app.location || app.country,
          primaryLanguage: app.languages[0] || 'en',
          supportedLanguages: app.languages,
          ratePerMinUSD: app.ratePerMinUSD,
          ratePerMinGHS: app.ratePerMinGHS,
          isOnline: app.isOnline !== false,
          isVerified: true,
          availableFor: app.consultationTypes,
          specialties: app.specialties,
        }));
        setExperts((prev) => {
          const existingIds = new Set(mapped.map((m) => m.id));
          const rest = prev.filter((p) => !existingIds.has(p.id));
          return [...mapped, ...rest];
        });
      }
    } catch (err) {
      console.warn('Failed to load dynamic live experts:', err);
    }
  }, []);

  useEffect(() => {
    refreshLiveExperts();
  }, [refreshLiveExperts]);

  // Admin operations
  const fetchAdminUsers = useCallback(async (q?: string, role?: AccountRole, status?: AccountStatus) => {
    const list = await authClient.getAdminUsers(q, role, status);
    setAdminUsersList(list);
  }, []);

  const searchDossierByNvId = useCallback(async (nvId: string) => {
    return await authClient.searchByNvId(nvId);
  }, []);

  const updateUserStatus = useCallback(async (userId: string, status: AccountStatus, reason?: string) => {
    await authClient.updateUserStatus(userId, status, reason);
    await fetchAdminUsers();
  }, [fetchAdminUsers]);

  const adminGrantUserSubscriptionOrMinutes = useCallback(async (
    userId: string,
    tier: string,
    minutes: number,
    isTrial: boolean,
    notes?: string,
    requestId?: string
  ) => {
    const res = await authClient.grantUserSubscriptionOrMinutes(userId, tier, minutes, isTrial, notes, requestId);
    if (authUser && (authUser.id === userId || authUser.nvId === userId) && res.subscription) {
      setCurrentPlan((prev) => ({
        ...prev,
        tier: res.subscription.tier,
        planName: res.subscription.planName,
        status: res.subscription.status === 'ACTIVE' ? 'active' : 'trial',
        langpretationMinutesQuota: res.subscription.langpretationMinutesQuota,
        langpretationMinutesRemaining: res.subscription.langpretationMinutesRemaining,
        langpretationMinutesUsed: res.subscription.langpretationMinutesUsed || 0,
      }));
      if (res.subscription.status === 'TRIAL') {
        setIsFreeTrialActive(true);
        setFreeTrialMinutesRemaining(res.subscription.langpretationMinutesRemaining);
      }
    }
    await fetchAdminUsers();
    return res;
  }, [authUser, fetchAdminUsers]);

  const fetchAdminExperts = useCallback(async (status?: VerificationStatus) => {
    const list = await authClient.getAdminExperts(status);
    setAdminExpertsList(list);
  }, []);

  const reviewExpert = useCallback(async (appId: string, action: 'APPROVE' | 'REJECT' | 'REQUEST_INFO' | 'SUSPEND', notes?: string) => {
    await authClient.reviewExpert(appId, action, notes);
    await fetchAdminExperts();
    if (action === 'APPROVE') {
      await refreshLiveExperts();
    }
  }, [fetchAdminExperts, refreshLiveExperts]);

  const toggleExpertFeatured = useCallback(async (appId: string, featured: boolean) => {
    await authClient.toggleExpertFeatured(appId, featured);
    await fetchAdminExperts();
  }, [fetchAdminExperts]);

  const fetchAdminBusinesses = useCallback(async (status?: VerificationStatus) => {
    const list = await authClient.getAdminBusinesses(status);
    setAdminBusinessesList(list);
  }, []);

  const reviewBusiness = useCallback(async (appId: string, action: 'APPROVE' | 'REJECT' | 'REQUEST_INFO' | 'SUSPEND', notes?: string) => {
    await authClient.reviewBusiness(appId, action, notes);
    await fetchAdminBusinesses();
  }, [fetchAdminBusinesses]);

  const fetchAdminDrivers = useCallback(async (status?: VerificationStatus) => {
    const list = await authClient.getAdminDrivers(status);
    setAdminDriversList(list);
  }, []);

  const reviewDriver = useCallback(async (appId: string, action: 'APPROVE' | 'REJECT' | 'REQUEST_INFO' | 'SUSPEND', notes?: string) => {
    await authClient.reviewDriver(appId, action, notes);
    await fetchAdminDrivers();
  }, [fetchAdminDrivers]);

  const fetchAdminAuditLogs = useCallback(async (limit?: number, targetNvId?: string, action?: string) => {
    const logs = await authClient.getAdminAuditLogs(limit, targetNvId, action);
    setAdminAuditLogs(logs);
  }, []);
  const [appLanguage, setAppLanguageState] = useState<string>(() => {
    try {
      return localStorage.getItem('nanivio_app_language') || 'en';
    } catch {
      return 'en';
    }
  });

  const [speakingLanguage, setSpeakingLanguageState] = useState<string>(() => {
    try {
      return localStorage.getItem('nanivio_speaking_language') || currentUser.myLanguage || 'en';
    } catch {
      return currentUser.myLanguage || 'en';
    }
  });

  const [translationLanguage, setTranslationLanguageState] = useState<string>(() => {
    try {
      return localStorage.getItem('nanivio_translation_language') || 'en';
    } catch {
      return 'en';
    }
  });

  const [myLanguage, setMyLanguageState] = useState<SupportedLanguageCode>(() => {
    try {
      return localStorage.getItem('nanivio_translation_language') || 'ak';
    } catch {
      return 'ak';
    }
  });
  const [globalLangpretationEnabled, setGlobalLangpretationEnabled] = useState<boolean>(true);
  const [isLanguageModalOpen, setIsLanguageModalOpen] = useState<boolean>(false);

  // Chat
  const [chatOwnerId, setChatOwnerId] = useState(currentUser.id);
  const [conversations, setConversations] = useState<Conversation[]>(() =>
    readPrivateChatCache(currentUser.id).conversations);
  const [activeConversationId, setActiveConversationId] = useState<string>('');
  const [messages, setMessages] = useState<Record<string, ChatMessage[]>>(() =>
    readPrivateChatCache(currentUser.id).messages);
  const [streamState, setStreamState] = useState<StreamClientState>(streamClient.getState());
  const [channelSyncError, setChannelSyncError] = useState<string | null>(null);
  const [messageSyncError, setMessageSyncError] = useState<string | null>(null);
  const chatSyncError = messageSyncError || channelSyncError;
  const accountChats = chatOwnerId === currentUser.id
    ? ownedChatSnapshot(currentUser.id, { conversations, messages }) : { conversations: [], messages: {} };

  useLayoutEffect(() => {
    if (chatOwnerId === currentUser.id) return;
    const cache = readPrivateChatCache(currentUser.id);
    setConversations(cache.conversations);
    setMessages(cache.messages);
    setActiveConversationId('');
    setReplyingToMessage(null);
    setChatNotificationToast(null);
    setChannelSyncError(null);
    setMessageSyncError(null);
    setChatOwnerId(currentUser.id);
  }, [currentUser.id, chatOwnerId]);

  useEffect(() => {
    if (chatOwnerId !== currentUser.id) return;
    writePrivateChatCache(chatOwnerId, { conversations, messages });
  }, [currentUser.id, chatOwnerId, conversations, messages]);

  // Active tab & Active conversation refs for realtime filtering
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const activeConversationIdRef = useRef(activeConversationId);
  activeConversationIdRef.current = activeConversationId;
  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;
  const currentAccountIdRef = useRef(currentUser.id);
  currentAccountIdRef.current = currentUser.id;

  // Clear unread count when user is viewing the conversation
  useEffect(() => {
    if (activeTab === 'chat' && activeConversationId) {
      setConversations((prev) => {
        const target = prev.find((c) => c.id === activeConversationId);
        if (!target || !target.unreadCount) return prev;
        return prev.map((c) => (c.id === activeConversationId ? { ...c, unreadCount: 0 } : c));
      });
    }
  }, [activeTab, activeConversationId]);

  // Restore only provider-authorized conversations and their durable media.
  useEffect(() => {
    if (!isAuthenticated || chatOwnerId !== currentUser.id) return;
    const owner = currentUser.id;
    let cancelled = false;
    const stop = startChatHistorySync(async () => {
      const channels = await streamClient.fetchChannels();
      if (cancelled || currentAccountIdRef.current !== owner) return;
      const accessible = channels.filter(channel => channel.members.some(member => member.userId === owner));
      setConversations(previous => {
        const next = [...previous];
        for (const channel of accessible) {
          const index = next.findIndex(conversation => conversation.streamChannelId === channel.id || conversation.id === channel.id);
          const base: Conversation = index >= 0 ? next[index] : {
            id: channel.id, title: channel.name, participants: [], unreadCount: channel.unreadCount || 0,
            isGroup: Boolean(channel.custom?.isGroup), lastMessage: channel.lastMessage, lastMessageTime: channel.lastMessageAt,
          };
          const hasNewerHistory = (channel.lastMessageAt ?? 0) >= (base.lastMessageTime ?? 0);
          const latest = hasNewerHistory ? channel.lastMessageAt ?? base.lastMessageTime : base.lastMessageTime;
          const incoming = !!channel.lastMessageUserId && channel.lastMessageUserId !== owner &&
            (index < 0 || (channel.lastMessageAt ?? 0) > (base.lastMessageTime ?? 0));
          const viewing = activeTabRef.current === 'chat' && activeConversationIdRef.current === base.id;
          const linked = linkedPrivateConversation({
            ...base, lastMessage: hasNewerHistory ? channel.lastMessage ?? base.lastMessage : base.lastMessage, lastMessageTime: latest,
            unreadCount: viewing ? 0 : incoming ? Math.max(1, base.unreadCount || 0) : base.unreadCount,
          }, channel);
          if (index >= 0) next[index] = linked; else next.push(linked);
        }
        return next;
      });
      setChannelSyncError(null);
    }, () => {
      if (!cancelled && currentAccountIdRef.current === owner)
        setChannelSyncError('Chat history could not refresh. Reconnecting automatically; your existing messages are kept.');
    });
    return () => { cancelled = true; stop(); };
  }, [isAuthenticated, currentUser.id, chatOwnerId, streamState.status]);

  const activePrivateChannel = conversations.find(conversation => conversation.id === activeConversationId)?.streamChannelId;
  useEffect(() => {
    if (!isAuthenticated || !activePrivateChannel || chatOwnerId !== currentUser.id) return;
    const owner = currentUser.id;
    let cancelled = false;
    setMessageSyncError(null);
    const stop = startChatHistorySync(async () => {
      const saved = await streamClient.fetchMessages(activePrivateChannel);
      if (cancelled || currentAccountIdRef.current !== owner) return;
      setMessages(previous => {
        const merged = new Map<string, ChatMessage>((previous[activeConversationId] || []).map(message => [message.id, message]));
        saved.forEach(message => merged.set(message.id, restoredPrivateMessage(message)));
        return { ...previous, [activeConversationId]: [...merged.values()].sort((a, b) => a.timestamp - b.timestamp) };
      });
      setMessageSyncError(null);
    }, () => {
      if (!cancelled && currentAccountIdRef.current === owner)
        setMessageSyncError('This conversation could not refresh. Reconnecting automatically; your draft and messages are kept.');
    });
    return () => { cancelled = true; stop(); };
  }, [isAuthenticated, currentUser.id, chatOwnerId, streamState.status, activePrivateChannel, activeConversationId]);

  // Subscription & Live Langpretation Meter State
  const [isSubscribed, setIsSubscribed] = useState<boolean>(false);
  const [isFreeTrialActive, setIsFreeTrialActive] = useState<boolean>(false);
  const [freeTrialMinutesRemaining, setFreeTrialMinutesRemaining] = useState<number>(0);

  const [usedLangpretationMinutes, setUsedLangpretationMinutes] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('nanivio_used_langpretation_mins');
      return saved ? Number(saved) : 0;
    } catch {
      return 0;
    }
  });

  // Billing & Plans - Digits show 0 when not subscribed unless on free trial
  const [currentPlan, setCurrentPlan] = useState<UserBillingPlan>(() => ({
    tier: 'free', name: 'Unsubscribed', monthlyPriceUSD: 0, monthlyPriceGHS: 0,
    langpretationMinutesQuota: 0, langpretationMinutesRemaining: 0, canCollapseAds: false,
    groupCallLimit: 0, features: [],
  }));

  const [wallets, setWallets] = useState<WalletCurrencyBalance[]>([]);
  const [transactions, setTransactions] = useState<FinancialTransaction[]>([]);

  // Admin Payment Gateways Configuration State
  const [adminPaymentGateways, setAdminPaymentGateways] = useState<AdminPaymentGatewayDetails>(INITIAL_ADMIN_PAYMENT_GATEWAYS);

  useEffect(()=>{
    if(!isAuthenticated)return; billingClient.getPaymentGateways().then((gateways:any[])=>{
      setAdminPaymentGateways(prev=>{ const next={...prev}; for(const g of gateways||[]){ const key=g.methodType==='CARD'?'cardPayment':g.methodType==='MOBILE_MONEY'?'mobileMoney':g.methodType==='PAYPAL'?'payPal':g.methodType==='GOOGLE_PAY'?'googlePay':g.methodType==='APPLE_PAY'?'applePay':'bankPayment'; if((next as any)[key]) (next as any)[key]={...(next as any)[key],enabled:Boolean(g.isActive),feePercent:Number(g.processingFeePercent||0)}; } return next; });
    }).catch(()=>{});
  },[isAuthenticated]);

  const updatePaymentGatewayDetails = useCallback((gatewayKey: keyof AdminPaymentGatewayDetails, updates: any) => {
    setAdminPaymentGateways((prev) => ({
      ...prev,
      [gatewayKey]: {
        ...prev[gatewayKey],
        ...updates,
      },
    }));
  }, []);

  const startFreeTrial = useCallback(() => {
    console.warn('Free-trial activation requires a server-authoritative billing entitlement and is not granted from browser storage.');
  }, []);;

  const adminSetMeterDigits = useCallback((remaining: number, quota: number, used?: number) => {
    setCurrentPlan((prev) => ({
      ...prev,
      langpretationMinutesRemaining: Math.max(0, remaining),
      langpretationMinutesQuota: Math.max(0, quota),
    }));
    if (used !== undefined) {
      setUsedLangpretationMinutes(Math.max(0, used));
      try {
        localStorage.setItem('nanivio_used_langpretation_mins', String(Math.max(0, used)));
      } catch (_) {}
    }
    try {
      localStorage.setItem('nanivio_current_plan_rem', String(Math.max(0, remaining)));
      localStorage.setItem('nanivio_current_plan_quota', String(Math.max(0, quota)));
    } catch (_) {}
  }, []);

  const adminSetSubscriptionStatus = useCallback((sub: boolean, trial: boolean, trialMins?: number) => {
    setIsSubscribed(sub);
    setIsFreeTrialActive(trial);
    try {
      localStorage.setItem('nanivio_is_subscribed', sub ? 'true' : 'false');
      localStorage.setItem('nanivio_is_free_trial', trial ? 'true' : 'false');
      if (trialMins !== undefined) {
        localStorage.setItem('nanivio_free_trial_remaining', String(trialMins));
        setFreeTrialMinutesRemaining(trialMins);
      }
    } catch (_) {}

    if (sub) {
      const plan = USER_PLANS[1];
      setCurrentPlan(plan);
      try {
        localStorage.setItem('nanivio_current_plan_rem', String(plan.langpretationMinutesRemaining));
        localStorage.setItem('nanivio_current_plan_quota', String(plan.langpretationMinutesQuota));
      } catch (_) {}
    } else if (trial) {
      const mins = trialMins ?? 15;
      setCurrentPlan({
        ...USER_PLANS[0],
        name: '15-Minute Free Trial',
        langpretationMinutesRemaining: mins,
        langpretationMinutesQuota: 15,
      });
      try {
        localStorage.setItem('nanivio_current_plan_rem', String(mins));
        localStorage.setItem('nanivio_current_plan_quota', '15');
      } catch (_) {}
    } else {
      setCurrentPlan({
        ...USER_PLANS[0],
        name: 'Unsubscribed',
        langpretationMinutesRemaining: 0,
        langpretationMinutesQuota: 0,
      });
      try {
        localStorage.setItem('nanivio_current_plan_rem', '0');
        localStorage.setItem('nanivio_current_plan_quota', '0');
      } catch (_) {}
    }
  }, []);

  const adminAdjustUserMinutes = useCallback((minutesToAdd: number, reason?: string) => {
    setCurrentPlan((prev) => {
      const nextVal = Math.max(0, prev.langpretationMinutesRemaining + minutesToAdd);
      try {
        localStorage.setItem('nanivio_current_plan_rem', String(nextVal));
      } catch (_) {}
      return {
        ...prev,
        langpretationMinutesRemaining: nextVal,
      };
    });
    if (minutesToAdd > 0) {
      confetti({ particleCount: 60, spread: 60, origin: { y: 0.5 } });
    }
  }, []);

  const adminAdjustUserQuota = useCallback((newQuota: number) => {
    setCurrentPlan((prev) => {
      const nextQuota = Math.max(0, newQuota);
      try {
        localStorage.setItem('nanivio_current_plan_quota', String(nextQuota));
      } catch (_) {}
      return {
        ...prev,
        langpretationMinutesQuota: nextQuota,
      };
    });
  }, []);

  // Live Ads & Services
  const [experts, setExperts] = useState<ExpertProvider[]>([]);
  const [ads, setAds] = useState<LiveAdCampaign[]>([]);
  const [selectedExpert, setSelectedExpert] = useState<ExpertProvider | null>(null);
  const [isLiveAdsCollapsed, setIsLiveAdsCollapsed] = useState<boolean>(false);

  // Saved Contacts Module
  const [contacts, setContacts] = useState<SavedContact[]>(() => {
    try {
      const saved = localStorage.getItem('nanivio_saved_contacts');
      if (saved) {
        const parsed = JSON.parse(saved);
        // Filter out legacy mock contacts if present
        if (Array.isArray(parsed)) {
          const cleaned = parsed.filter(
            (c: any) =>
              !['ct_1', 'ct_2', 'ct_3', 'ct_4', 'ct_5', 'ct_6', 'contact_mr_nifty', 'contact_dr_kwame', 'contact_fatima', 'contact_nanivio_system'].includes(c.id) &&
              !['0486000001', '0486821940', '0486910245', '0486100100'].includes(c.nvId) &&
              !c.name?.toLowerCase().includes('grace') &&
              !c.name?.toLowerCase().includes('nuuy') &&
              !['Ama Serwaa', 'Kwame Asante', 'Dr. Nathaniel Addo', 'Faustina Mensah', 'Jeffrey Blankson', 'Grace Osei', 'Emmanuel Kwarteng'].includes(c.name)
          );
          return cleaned;
        }
      }
    } catch (e) {
      console.warn('Failed to load saved contacts from storage:', e);
    }
    return [];
  });



  useEffect(() => {
    if (!isAuthenticated) return;
    const token=authClient.getToken();
    fetch('/api/contacts',{headers: token ? {Authorization:`Bearer ${token}`} : {}})
      .then(r=>r.ok?r.json():Promise.reject(new Error('contacts unavailable'))).then(d=>{if(Array.isArray(d.contacts))setContacts(d.contacts);}).catch(()=>{});
  }, [isAuthenticated]);

  // Call Logs History
  const [callLogs, setCallLogs] = useState<CallLogRecord[]>(() => {
    try {
      const saved = localStorage.getItem('nanivio_call_logs');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {
      console.warn('Failed to load call logs:', e);
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem('nanivio_call_logs', JSON.stringify(callLogs));
    } catch (e) {
      console.warn('Failed to save call logs:', e);
    }
  }, [callLogs]);

  const clearCallLogs = useCallback(() => {
    setCallLogs([]);
    try {
      localStorage.removeItem('nanivio_call_logs');
    } catch (_) {}
  }, []);

  const clearMissedCallLogs = useCallback(() => {
    setCallLogs((logs) => logs.filter((log) => log.direction !== 'missed'));
  }, []);

  // Global Chat Notification Toast
  const [chatNotificationToast, setChatNotificationToast] = useState<ChatNotificationToast | null>(null);

  const dismissChatNotificationToast = useCallback(() => {
    setChatNotificationToast(null);
  }, []);

  // Calling, WebRTC Signaling & Agora RTC Telemetry
  const [activeCall, setActiveCall] = useState<CallSession | null>(null);
  useCallLanguageSync(activeCall, myLanguage, currentUser.id, setActiveCall);
  const activeTranslationCall = useRef(activeCall);
  activeTranslationCall.current = activeCall;
  const [incomingCall, setIncomingCall] = useState<IncomingCallEvent | null>(null);
  useEffect(() => {
    if (!incomingCall) return;
    // A suspended/lost socket may miss call:ended. Bound local ringing by the
    // original invite time; reconnecting must not restart a full ring period.
    const timer = window.setTimeout(() => {
      if (incomingCallRef.current?.callId === incomingCall.callId) declineIncomingCall(incomingCall.callId);
    }, Math.max(0, incomingCall.timestamp + 60_000 - Date.now()));
    return () => window.clearTimeout(timer);
  }, [incomingCall?.callId]);
  const incomingCallRef = useRef(incomingCall);
  incomingCallRef.current = incomingCall;
  const callLifecycle = useRef(new CallLifecycle());
  const pendingCallAnswer = useRef<AbortController | null>(null);
  useEffect(() => () => { pendingCallAnswer.current?.abort(); }, [currentUser.id, isAuthenticated]);
  const [onlineUsers, setOnlineUsers] = useState<RealtimeUser[]>([]);
  const [agoraStats, setAgoraStats] = useState<AgoraTelemetryStats>(agoraClient.getStats());
  const mediaControlPendingRef = useRef({ audio: false, video: false });
  const connectCallMedia = useCallback(async (
    callId: string, channel: string, type: 'audio' | 'video', remoteId?: string,
  ) => {
    if (callLifecycle.current.hasEnded(callId)) return false;
    setActiveCall(prev => prev?.id === callId ? { ...prev, status: 'connecting', mediaError: undefined } : prev);
    try {
      await agoraClient.joinChannel(channel, currentUser.id, currentUser.name, type, remoteId);
      if (currentAccountIdRef.current !== currentUser.id || callLifecycle.current.hasEnded(callId)) return false;
      setActiveCall(prev => prev?.id === callId
        ? { ...prev, status: 'connected', startedAt: Date.now() } : prev);
      playCallConnectedTone();
      return true;
    } catch (error) {
      if (currentAccountIdRef.current !== currentUser.id || callLifecycle.current.hasEnded(callId)) return false;
      callLifecycle.current.end(callId);
      console.warn('[Nanivio call] Media setup failed', callMediaFailureDetails(error));
      setActiveCall(prev => prev?.id === callId ? { ...prev, status: 'ended',
        mediaError: callMediaErrorMessage(error, type) } : prev);
      realtimeClient.endCall(callId, channel, currentUser.id, remoteId);
      throw error;
    }
  }, [currentUser.id, currentUser.name]);
  const callTimerRef = useRef<NodeJS.Timeout | null>(null);
  const callConnectTimerRef = useRef<NodeJS.Timeout | null>(null);
  const activeRingtoneRef = useRef<RingtoneHandle | null>(null);
  const incomingRingtoneRef = useRef<RingtoneHandle | null>(null);
  const [callBillingNotice,setCallBillingNotice]=useState<{message:string;subscriptionRequired?:boolean}|null>(null);
  const [callTranslationRequest,setCallTranslationRequest]=useState<{callId:string;requestId:string;sponsorId:string}|null>(null);
  const respondToCallTranslationRequest = (accepted:boolean) => {
    if(!callTranslationRequest||activeTranslationCall.current?.id!==callTranslationRequest.callId)return;
    if(!realtimeClient.send('call:langpretation_consent',{...callTranslationRequest,accepted}))
      setCallBillingNotice({message:'Your permission could not be delivered. Langpretation has not started.'});
    setCallTranslationRequest(previous=>previous?.requestId===callTranslationRequest.requestId?null:previous);
  };
  useEffect(()=>{
    if(activeCall?.status==='connected'&&(agoraStats.hasRemoteMedia||agoraStats.hasRemoteParticipant))
      realtimeClient.send('call:media_ready',{callId:activeCall.id});
  },[activeCall?.id,activeCall?.status,agoraStats.hasRemoteMedia,agoraStats.hasRemoteParticipant]);
  useEffect(()=>{
    const offState=realtimeClient.on('call:langpretation',(payload:any)=>{
      if(activeTranslationCall.current?.id!==payload?.callId)return;
      if(payload.enabled&&payload.consentGranted!==true){
        realtimeClient.send('call:langpretation',{callId:payload.callId,enabled:false});return;
      }
      setCallTranslationRequest(null);
      if(!payload.enabled)agoraClient.restoreOriginalAudioTrack();
      setActiveCall(previous=>previous?.id===payload.callId?{...previous,langpretationEnabled:payload.enabled===true,langpretationState:payload.enabled?'ON':'OFF'}:previous);
      setCallBillingNotice({message:payload.message||'Call Langpretation updated.',subscriptionRequired:payload.subscriptionRequired});
    });
    const offNotice=realtimeClient.on('call:billing_notice',(payload:any)=>{
      if(activeTranslationCall.current?.id===payload?.callId)setCallBillingNotice({message:payload.message,subscriptionRequired:payload.subscriptionRequired});
    });
    const offError=realtimeClient.on('call:error',(payload:any)=>{
      if(payload?.subscriptionRequired){
        setPendingBillingAction({purpose:'SUBSCRIPTION',subTab:'plans'});setActiveTab('billing');
      }
    });
    const offRequest=realtimeClient.on('call:langpretation_consent_request',(payload:any)=>{
      if(activeTranslationCall.current?.id!==payload?.callId||
        typeof payload.requestId!=='string'||typeof payload.sponsorId!=='string'||payload.sponsorId===currentUser.id)return;
      setCallTranslationRequest({callId:payload.callId,requestId:payload.requestId,sponsorId:payload.sponsorId});
    });
    const offCancelled=realtimeClient.on('call:langpretation_consent_cancelled',(payload:any)=>{
      setCallTranslationRequest(previous=>previous?.callId===payload?.callId&&previous.requestId===payload?.requestId?null:previous);
    });
    return()=>{offState();offNotice();offError();offRequest();offCancelled();};
  },[currentUser.id]);
  useEffect(()=>{setCallBillingNotice(null);},[activeCall?.id]);
  useEffect(()=>{setCallTranslationRequest(previous=>previous?.callId===activeCall?.id?previous:null);},[activeCall?.id]);

  // A locally published track is not proof the other device joined. Do not
  // leave a call waiting forever if its peer failed during setup.
  useEffect(() => {
    if (!activeCall || activeCall.status !== 'connected' ||
      agoraStats.hasRemoteMedia || agoraStats.hasRemoteParticipant) return;
    const { id, channelName, participants } = activeCall;
    const timer = setTimeout(() => {
      if (activeTranslationCall.current?.id !== id || callLifecycle.current.hasEnded(id)) return;
      callLifecycle.current.end(id);
      setActiveCall(previous => previous?.id === id ? { ...previous, status: 'ended',
        mediaError: 'The other device could not connect to this call. End it and try calling again.' } : previous);
      realtimeClient.endCall(id, channelName, currentUser.id, participants.find(p => p.id !== currentUser.id)?.id);
      void agoraClient.leaveChannel();
    }, 30000);
    return () => clearTimeout(timer);
  }, [activeCall?.id, activeCall?.status, agoraStats.hasRemoteMedia, agoraStats.hasRemoteParticipant, currentUser.id]);

  // Real-time WebSocket connection, presence tracking & call signaling setup
  useEffect(() => {
    if (isAuthenticated && currentUser?.id) {
      realtimeClient.registerUser(currentUser);
    } else {
      realtimeClient.disconnect();
    }

    const unsubPresence = realtimeClient.on('presence_update', (users: RealtimeUser[]) => {
      if (Array.isArray(users)) {
        setOnlineUsers(users);
        // Presence is authenticated by the server. Saved contacts/channel members
        // can still contain the language selected when the chat was first created.
        const updateLanguage = <T extends {id:string;myLanguage?:string}>(person:T):T => {
          const online=users.find(user=>user.userId===person.id);
          return online?.myLanguage && online.myLanguage!==person.myLanguage
            ? {...person,myLanguage:online.myLanguage} : person;
        };
        setContacts(previous=>previous.map(updateLanguage));
        setConversations(previous=>previous.map(conversation=>({...conversation,participants:conversation.participants.map(updateLanguage)})));
        setActiveCall(previous=>previous ? {...previous,host:updateLanguage(previous.host),participants:previous.participants.map(updateLanguage)} : previous);
      }
    });
    const unsubParticipantAvatar = realtimeClient.on('participant_avatar', (photo: { userId: string; avatar: string }) => {
      if (!photo?.userId || typeof photo.avatar !== 'string') return;
      setIncomingCall(previous => previous?.caller.id === photo.userId
        ? { ...previous, caller: { ...previous.caller, avatar: photo.avatar } } : previous);
      setActiveCall(previous => previous && (previous.host.id === photo.userId
        || previous.participants.some(person => person.id === photo.userId)) ? {
        ...previous,
        host: previous.host.id === photo.userId ? { ...previous.host, avatar: photo.avatar } : previous.host,
        participants: previous.participants.map(person => person.id === photo.userId
          ? { ...person, avatar: photo.avatar } : person),
      } : previous);
    });

    const unsubIncoming = realtimeClient.on('call:incoming', (data: IncomingCallEvent) => {
      if (!data || callLifecycle.current.hasEnded(data.callId)) return;
      if (incomingCallRef.current?.callId === data.callId || data.timestamp + 60_000 <= Date.now()) return;
      incomingCallRef.current = data;
      setIncomingCall(data);
      if (incomingRingtoneRef.current) {
        incomingRingtoneRef.current.stop();
      }
      incomingRingtoneRef.current = startIncomingRingtone();
      showBrowserNotification(`Incoming ${data.callType === 'video' ? 'Video' : 'Audio'} Call`, {
        body: `${data.caller?.name || 'Nanivio Contact'} (${data.caller?.nvId || ''}) is calling you`,
      });
    });

    const unsubAccepted = realtimeClient.on('call:accepted', (data) => {
      if (!data?.callId || callLifecycle.current.hasEnded(data.callId) ||
        activeTranslationCall.current?.id !== data.callId) return;
      if (callConnectTimerRef.current) {
        clearTimeout(callConnectTimerRef.current);
        callConnectTimerRef.current = null;
      }
      if (activeRingtoneRef.current) {
        activeRingtoneRef.current.stop();
        activeRingtoneRef.current = null;
      }
      const isVideo = data?.callType === 'video';
      const callId = data?.callId;
      if (!callId || !data.channelName) return;
      if(data.responder?.id)setActiveCall(previous=>previous?.id===callId
        ? {...previous,participants:previous.participants.map(person=>person.id===data.responder.id?{...person,...data.responder}:person)}
        : previous);
      connectCallMedia(callId, data.channelName, isVideo ? 'video' : 'audio', data.responder?.id).catch(() => {});
    });

    const unsubDeclined = realtimeClient.on('call:declined', (data) => {
      if (!data?.callId) return;
      callLifecycle.current.end(data.callId);
      if (activeTranslationCall.current?.id !== data.callId) return;
      if (callConnectTimerRef.current) {
        clearTimeout(callConnectTimerRef.current);
        callConnectTimerRef.current = null;
      }
      if (activeRingtoneRef.current) {
        activeRingtoneRef.current.stop();
        activeRingtoneRef.current = null;
      }
      playCallEndedTone();
      void agoraClient.leaveChannel();
      setActiveCall(null);
    });

    const unsubEnded = realtimeClient.on('call:ended', (data?: any) => {
      if (!data?.callId) return;
      callLifecycle.current.end(data.callId);
      const endsActiveCall = activeTranslationCall.current?.id === data.callId;
      if (!endsActiveCall && incomingCallRef.current?.callId !== data.callId) return;
      // An unanswered invitation can end while another call is live; leave that call's media alone.
      const ownsMedia = endsActiveCall || !activeTranslationCall.current || activeTranslationCall.current.status === 'ended';
      if (ownsMedia && callConnectTimerRef.current) {
        clearTimeout(callConnectTimerRef.current);
        callConnectTimerRef.current = null;
      }
      if (ownsMedia && activeRingtoneRef.current) {
        activeRingtoneRef.current.stop();
        activeRingtoneRef.current = null;
      }
      if (incomingRingtoneRef.current) {
        incomingRingtoneRef.current.stop();
        incomingRingtoneRef.current = null;
      }
      playCallEndedTone();
      if (ownsMedia) agoraClient.leaveChannel();
      setActiveCall(prev => prev?.id === data.callId
        ? (prev.mediaError ? { ...prev, status: 'ended' } : null) : prev);
      if (incomingCallRef.current?.callId === data.callId) incomingCallRef.current = null;
      setIncomingCall((currIncoming) => {
        if (currIncoming && currIncoming.callId === data?.callId) {
          const logItem: CallLogRecord = {
            id: `call_log_${currIncoming.callId}`,
            participantId: currIncoming.caller.id,
            participantNvId: currIncoming.caller.nvId,
            participantName: currIncoming.caller.name,
            participantAvatar: currIncoming.caller.avatar,
            callType: currIncoming.callType === 'video' ? 'video' : 'audio',
            direction: 'missed',
            timestamp: Date.now(),
            durationSeconds: 0,
            hasLangpretation: globalLangpretationEnabled,
          };
          // React can replay this updater in development. A call's stable ID
          // prevents the same missed invitation being recorded twice.
          setCallLogs((prev) => prev.some(log => log.id === logItem.id)
            ? prev
            : [logItem, ...prev.slice(0, 49)]);
        }
        return currIncoming?.callId === data?.callId ? null : currIncoming;
      });
      if (data?.endedBy === 'SYSTEM_BILLING_ENGINE' && adminFeatures.callMinutesWarningApproved) {
        setInCallNotice({
          type: 'exhausted',
          message: data.reason || 'Call terminated by server: Nanivio credit exhausted.',
          timestamp: Date.now(),
        });
      }
    });

    const unsubConnectionLost = realtimeClient.on('connection:lost', () => {
      const call = activeTranslationCall.current;
      const invitation = incomingCallRef.current;
      if (!call && !invitation) return;
      const id = call?.id || invitation!.callId;
      callLifecycle.current.end(id);
      realtimeClient.endCall(id, call?.channelName || invitation?.channelName, currentUser.id);
      activeRingtoneRef.current?.stop(); activeRingtoneRef.current = null;
      incomingRingtoneRef.current?.stop(); incomingRingtoneRef.current = null;
      if (callConnectTimerRef.current) clearTimeout(callConnectTimerRef.current);
      callConnectTimerRef.current = null;
      incomingCallRef.current = null;
      setIncomingCall(null);
      setActiveCall(previous => previous?.id === id ? { ...previous, status: 'ended',
        mediaError: 'The call connection was lost. Please end this call and try again.' } : previous);
      void agoraClient.leaveChannel();
    });

    const unsubSpeechTranscript = realtimeClient.on('call:speech_transcript', (data) => {
      if (!data) return;
      setActiveCall((prev) => {
        if (!isIncomingCallCaption(prev,data,currentUser.id)||!prev) return prev;
        return {
          ...prev,
          activeSpeakerId: data.speakerId,
          currentTranscript: {
            speakerId: data.speakerId,
            speakerName: data.speakerName || 'Caller',
            speakerLang: data.sourceLang,
            textInSpeakerLang:data.originalText||'',
            textInReceiverLang: data.translatedText || data.originalText || '',
            timestamp: Date.now(),
          },
        };
      });
    });

    const unsubChat = realtimeClient.on('chat:message', (data) => {
      if (!data?.channelId || data.conversationId !== data.channelId || !data.message ||
        !Array.isArray(data.members) || !data.members.some((member: any) => member.userId === currentUser.id)) return;
      const { message, channelId } = data;
      const linkedConversation = conversationsRef.current.find(c => c.streamChannelId === channelId || c.id === channelId);
      const conversationId = linkedConversation?.id || channelId;
      setMessages((prev) => {
        const existingList = prev[conversationId] || [];
        if (existingList.some((m) => m.id === message.id)) {
          return prev;
        }
        return {
          ...prev,
          [conversationId]: [...existingList, message],
        };
      });
      const isCurrentlyViewingThisChat =
        activeTabRef.current === 'chat' && activeConversationIdRef.current === conversationId;

      setConversations((prev) => {
        const found = prev.some((c) => c.id === conversationId);
        if (!found) {
          const newConv: Conversation = {
            id: conversationId,
            streamChannelId: channelId,
            title: data.title || message.senderName || 'Private conversation',
            avatar: message.senderAvatar || '',
            lastMessage: message.text || (message.isVoiceNote ? '🎤 Voice note' : 'New message'),
            lastMessageTime: message.timestamp || Date.now(),
            unreadCount: isCurrentlyViewingThisChat ? 0 : 1,
            isGroup: Boolean(data.isGroup),
            participants: data.members.map((member: any) => ({
              id: member.userId, name: member.name, avatar: member.avatar || '', nvId: member.nvId || '',
              myLanguage: member.language || 'en', role: 'user',
            })),
          };
          return [newConv, ...prev];
        }
        return prev.map((c) =>
          c.id === conversationId
            ? {
                ...c,
                lastMessage: message.text || (message.isVoiceNote ? '🎤 Voice note' : 'New message'),
                lastMessageTime: message.timestamp || Date.now(),
                unreadCount: isCurrentlyViewingThisChat ? 0 : (c.unreadCount || 0) + 1,
              }
            : c
        );
      });

      // Incoming chat alert for messages from peer
      if (message.senderId !== currentUser.id) {
        playChatMessageTone();
        if (!isCurrentlyViewingThisChat) {
          setChatNotificationToast({
            id: `notif_${Date.now()}`,
            conversationId,
            senderName: message.senderName || 'Nanivio Contact',
            senderAvatar: message.senderAvatar,
            text: message.text || (message.isVoiceNote ? '🎤 Voice note' : 'New message'),
            timestamp: Date.now(),
          });
          showBrowserNotification(`Message from ${message.senderName || 'Nanivio Contact'}`, {
            body: message.text || (message.isVoiceNote ? '🎤 Voice note' : 'New message'),
          });
        }
      }
    });

    return () => {
      unsubPresence();
      unsubParticipantAvatar();
      unsubIncoming();
      unsubAccepted();
      unsubDeclined();
      unsubEnded();
      unsubConnectionLost();
      unsubSpeechTranscript();
      unsubChat();
    };
  }, [currentUser, isAuthenticated]);

  // Subscribe to Agora telemetry & Stream client
  useEffect(() => {
    const unsubAgora = agoraClient.subscribeTelemetry(setAgoraStats);
    const unsubStream = streamClient.subscribe(setStreamState);
    streamClient.connectUser(currentUser.id, currentUser.name).catch(() => {
      console.warn('Authenticated Stream connection is unavailable.');
    });

    return () => {
      unsubAgora();
      unsubStream();
    };
  }, [currentUser.id, currentUser.name]);

  // Admin Controls: fail closed until the server reports configured production capabilities.
  const [adminFeatures, setAdminFeatures] = useState<AdminFeatureSwitches>({
    freeCallsForAllUsers:false, callMinutesWarningApproved:false, audioCallsEnabled:false, videoCallsEnabled:false, liveAdsEnabled:false, liveServicesEnabled:false, expertsEnabled:false,
    langpretationEnabled:false, voiceNoteLangpretationEnabled:false, groupAudioEnabled:false, groupVideoEnabled:false, groupLangpretationEnabled:false, paidCallsEnabled:false,
    b2bPremiumEnabled:false, fintechEnabled:false, commFintechEnabled:false, maintenanceMode:false, allowPaidAdCollapse:false, nanivioRideEnabled:false, nanivioDriveEnabled:false,
    rideHailingEnabled:false, googleMapsSdkEnabled:false, driverPartnerAppEnabled:false, driverInstantAcceptanceSimEnabled:false, realtimeGpsTrackingEnabled:false, malviAiAssistantEnabled:false,
  });
  const [featureSettingsStatus, setFeatureSettingsStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [adminPricing, setAdminPricing] = useState<AdminPricingEngine>({
    langpretationPerMinuteRateUSD:0, langpretationPerMinuteRateGHS:0, voiceNoteLangpretationRateGHS:0, platformExpertCommissionPercent:0, b2bSeatMonthlyRateUSD:0,
    fintechTransferFeePercent:0, freeTierLangpretationMinutes:0, rideBaseFareGHS:0, ridePerKmRateGHS:0, ridePerMinuteRateGHS:0, rideSurgeMultiplier:0, driverCommissionPercent:0, rideCancellationFeeGHS:0,
  });
  useEffect(()=>{ if(!isAdmin)return; const token=authClient.getToken(); const h=token?{Authorization:`Bearer ${token}`}:{ }; fetch('/api/admin/pricing',{headers:h}).then(r=>r.ok?r.json():Promise.reject(0)).then(d=>setAdminPricing(d)).catch(()=>{}); },[isAdmin]);

  // Universal Billing & Monetization Engine State
  const [billingSummary, setBillingSummary] = useState<UserBillingSummaryResponse | null>(null);
  const [billingSyncError, setBillingSyncError] = useState<string | null>(null);
  const billingRefreshSequence = useRef(0);
  const [billingPlans, setBillingPlans] = useState<BillingSubscriptionPlan[]>([]);
  const [userInvoices, setUserInvoices] = useState<BillingInvoice[]>([]);
  const [userDisputes, setUserDisputes] = useState<BillingDispute[]>([]);
  const [activeUsageSession, setActiveUsageSession] = useState<BillingUsageSession | null>(null);
  const [emergencyControls, setEmergencyControls] = useState<EmergencyBillingControls | null>(null);

  // Dedicated Communication Minutes & Malvi Subscription State
  const [communicationMinutePackages, setCommunicationMinutePackages] = useState<CommunicationMinutePackage[]>([]);
  const [malviPlans, setMalviPlans] = useState<MalviSubscriptionPlan[]>([]);
  const [malviSubscription, setMalviSubscription] = useState<UserMalviSubscriptionState | null>(null);
  const [langpretationMeter, setLangpretationMeter] = useState<LangpretationMeterData | null>(null);
  const [isMalviHubOpen, setIsMalviHubOpen] = useState<boolean>(false);
  const [isMinutesModalOpen, setIsMinutesModalOpen] = useState<boolean>(false);

  // Synchronize Universal Billing State with Server
  const refreshBilling = useCallback(async () => {
    const sequence = ++billingRefreshSequence.current;
    try {
      const [summary, plans, invoices, disputes, minutePkgs, mPlans] = await Promise.all([
        billingClient.getSummary(currentUser.id),
        billingClient.getPlans(),
        billingClient.getInvoices(currentUser.id),
        billingClient.getDisputes(currentUser.id),
        billingClient.getCommunicationMinutePackages().catch(() => []),
        billingClient.getMalviPlans().catch(() => []),
      ]);
      if (sequence !== billingRefreshSequence.current || currentAccountIdRef.current !== currentUser.id || summary.userId !== currentUser.id) return;
      setBillingSummary(summary);
      setBillingSyncError(null);
      setBillingPlans(plans);
      setUserInvoices(invoices);
      setUserDisputes(disputes);
      setEmergencyControls(summary.emergencyControls);
      setCommunicationMinutePackages(minutePkgs);
      setMalviPlans(mPlans);

      if (summary.malviSubscription) {
        setMalviSubscription(summary.malviSubscription);
      }
      if (summary.langpretationMeter) {
        const meter = summary.langpretationMeter;
        setLangpretationMeter(previous => previous?.userId === meter.userId && (previous.observedAt ?? 0) > (meter.observedAt ?? 0) ? previous : meter);
      }

      // Sync user wallets from billing server if available
      if (summary.wallets && summary.wallets.length > 0) {
        setWallets(
          summary.wallets.map((w) => ({
            currency: w.currency as 'GHS' | 'USD' | 'EUR' | 'NGN',
            balance: w.available,
            symbol: w.symbol,
          }))
        );
      }

      // Authoritative subscription sync from server DB
      if (summary.subscription) {
        setIsSubscribed(true);
        setCurrentPlan((prevPlan) => ({
          ...prevPlan,
          id: summary.subscription!.planId,
          name: summary.subscription!.planName,
          tier: summary.subscription!.tier,
          langpretationMinutesQuota: summary.subscription!.langpretationMinutesQuota,
          langpretationMinutesRemaining: summary.subscription!.langpretationMinutesRemaining,
        }));
      } else {
        const isTrial = localStorage.getItem('nanivio_is_free_trial') === 'true';
        if (!isTrial) {
          setIsSubscribed(false);
          setCurrentPlan((prevPlan) => {
            if (
              prevPlan.name === 'Unsubscribed' &&
              prevPlan.langpretationMinutesRemaining === 0 &&
              prevPlan.langpretationMinutesQuota === 0
            ) {
              return prevPlan;
            }
            return {
              ...USER_PLANS[0],
              name: 'Unsubscribed',
              tier: 'free',
              langpretationMinutesQuota: 0,
              langpretationMinutesRemaining: 0,
            };
          });
        }
      }
    } catch (err) {
      if (sequence !== billingRefreshSequence.current || currentAccountIdRef.current !== currentUser.id) return;
      setBillingSyncError('Billing could not refresh. Reconnect and try again.');
      setLangpretationMeter(null);
      console.warn('Billing state sync fallback to local state:', err);
    }
  }, [currentUser.id]);

  useEffect(() => {
    refreshBilling();
  }, [refreshBilling]);

  useEffect(()=>{
    if(activeTab!=='billing' && activeTab!=='account')return;
    // A webhook can activate the purchase while checkout is in another tab.
    const refresh=()=>{if(document.visibilityState==='visible')void refreshBilling();};
    refresh();
    const timer=setInterval(refresh,15000);
    window.addEventListener('focus',refresh);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{
      clearInterval(timer);
      window.removeEventListener('focus',refresh);
      document.removeEventListener('visibilitychange',refresh);
    };
  },[activeTab,refreshBilling]);

  useEffect(() => {
    if (activeTab !== 'billing' && activeTab !== 'account' && activeCall?.status !== 'connected') return;
    let disposed = false, pending = false;
    const refresh = async () => {
      if (pending || document.visibilityState !== 'visible') return;
      pending = true;
      try {
        const meter = await billingClient.getLangpretationMeter();
        if (!disposed && currentAccountIdRef.current === currentUser.id && meter.userId === currentUser.id) {
          setLangpretationMeter(previous => previous?.userId === meter.userId && (previous.observedAt ?? 0) > (meter.observedAt ?? 0) ? previous : meter);
        }
      } catch {
        if (!disposed && currentAccountIdRef.current === currentUser.id) setLangpretationMeter(null);
      } finally { pending = false; }
    };
    void refresh();
    const timer = setInterval(refresh, 5000);
    window.addEventListener('focus', refresh);
    return () => { disposed = true; clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [activeTab, activeCall?.status, currentUser.id]);

  const previewBillingCharge = useCallback(async (req: BillingPreviewRequest): Promise<BillingPreviewResponse> => {
    return await billingClient.previewCharge(req);
  }, []);

  const startBillingSession = useCallback(async (params: {
    sessionId: string;
    serviceType: string;
    usageType: string;
    currency?: string;
    isLangpretationActive?: boolean;
    providerId?: string;
    sourceLang?: string;
    targetLang?: string;
  }): Promise<BillingUsageSession> => {
    const session = await billingClient.startUsageSession(params);
    setActiveUsageSession(session);
    return session;
  }, []);

  const updateBillingMeter = useCallback(async (sessionId: string, elapsedSeconds: number): Promise<BillingUsageSession | null> => {
    try {
      const session = await billingClient.updateUsageMeter(sessionId, elapsedSeconds);
      setActiveUsageSession(session);
      return session;
    } catch (e) {
      return null;
    }
  }, []);

  const completeBillingSession = useCallback(async (
    sessionId: string
  ): Promise<{ transaction?: BillingTransaction; invoice?: BillingInvoice } | null> => {
    if (!sessionId) return null;
    try {
      const result = await billingClient.completeUsageSession(sessionId);
      setActiveUsageSession(null);
      await refreshBilling();
      return result;
    } catch (e) {
      // Gracefully handle already completed or uninitialized sessions without error noise
      setActiveUsageSession(null);
      return null;
    }
  }, [refreshBilling]);

  const redeemBillingVoucher = useCallback(async (code: string): Promise<{ credit: BillingPromotionalCredit; message: string }> => {
    const result = await billingClient.redeemPromoCode(code);
    await refreshBilling();
    try {
      confetti({ particleCount: 50, spread: 60, origin: { y: 0.7 } });
    } catch (_) {}
    return result;
  }, [refreshBilling]);

  const createBillingDispute = useCallback(async (params: {
    transactionId: string;
    reason: string;
    userExplanation: string;
  }): Promise<BillingDispute> => {
    const dispute = await billingClient.createDispute(params);
    await refreshBilling();
    return dispute;
  }, [refreshBilling]);

  const upgradeSubscriptionPlan = useCallback(async (tier: string, cycle: 'MONTHLY' | 'ANNUAL' = 'MONTHLY'): Promise<UserSubscriptionState> => {
    const sub = await billingClient.changePlan(tier, cycle);
    await refreshBilling();
    try {
      confetti({ particleCount: 70, spread: 70, origin: { y: 0.6 } });
    } catch (_) {}
    return sub;
  }, [refreshBilling]);

  // Dedicated Communication Minutes Purchase Method
  const purchaseCommunicationMinutes = useCallback(async (
    packageId: string,
    paymentMethod: 'SERVICE_VALUE' | 'PAYSTACK' = 'SERVICE_VALUE',
    currency: string = 'GHS',
    requestId: string = crypto.randomUUID(),
    expectedAmount?: number
  ): Promise<any> => {
    const res = await billingClient.purchaseMinutePackage({ packageId, paymentMethod, currency, requestId, expectedAmount });
    await refreshBilling();
    try {
      confetti({ particleCount: 75, spread: 65, origin: { y: 0.6 } });
    } catch (_) {}
    return res;
  }, [refreshBilling]);

  // Separate Malvi Subscription Activation Method
  const subscribeMalviPlan = useCallback(async (
    tier: MalviSubscriptionTier,
    cycle: 'MONTHLY' | 'ANNUAL' = 'MONTHLY',
    paymentMethod: 'SERVICE_VALUE' | 'PAYSTACK' = 'SERVICE_VALUE',
    currency: string = 'USD'
  ): Promise<any> => {
    const plan = malviPlans.find(item => item.tier === tier);
    if (!plan) throw new Error('Reload the published Malvi plans before purchasing.');
    const expectedAmount = cycle === 'ANNUAL'
      ? (currency === 'USD' ? plan.priceAnnualUSD : plan.priceAnnualGHS)
      : (currency === 'USD' ? plan.priceMonthlyUSD : plan.priceMonthlyGHS);
    if (typeof expectedAmount !== 'number' || !Number.isFinite(expectedAmount)) throw new Error('The selected currency quote is unavailable. Reload plans before paying.');
    const res = await billingClient.changeMalviSubscription({
      tier, billingCycle: cycle, paymentMethod, currency, catalogVersion: plan.catalogVersion, expectedAmount,
    });
    await refreshBilling();
    try {
      confetti({ particleCount: 90, spread: 80, origin: { y: 0.5 } });
    } catch (_) {}
    return res;
  }, [refreshBilling, malviPlans]);

  // Live Langpretation Production Usage Deduction
  const recordLangpretationUsage = useCallback(async (
    channel: 'AUDIO_CALL' | 'VIDEO_CALL' | 'GROUP_AUDIO' | 'VOICE_NOTE' | 'TEXT_CHAT',
    minutes: number,
    sourceLang: string = myLanguage,
    targetLang: string = 'ak',
    sessionId?: string
  ): Promise<any> => {
    try {
      const res = await billingClient.recordLangpretationUsage({
        channel,
        minutes,
        sourceLang,
        targetLang,
        sessionId,
      });

      if (res && res.meter) {
        setLangpretationMeter(res.meter);
        setCurrentPlan((prev) => ({
          ...prev,
          langpretationMinutesRemaining: res.remainingAllowance,
          langpretationMinutesQuota: res.meter.monthlyQuota,
        }));
      }
      return res;
    } catch (e) {
      console.warn('Langpretation usage recording notice:', e);
      return null;
    }
  }, [myLanguage]);

  // Malvi Video Avatar Usage Tracking
  const recordMalviVideoUsage = useCallback(async (seconds: number): Promise<any> => {
    try {
      const res = await billingClient.recordMalviVideoUsage(seconds);
      if (res && typeof res.remainingMinutes === 'number') {
        setMalviSubscription((prev) => (prev ? {
          ...prev,
          videoMinutesRemaining: res.remainingMinutes,
          videoMinutesUsed: res.usedMinutes,
          status: res.isTrialExhausted ? 'EXPIRED' : prev.status,
        } : null));
      }
      return res;
    } catch (e) {
      console.warn('Malvi video usage recording notice:', e);
      return null;
    }
  }, []);

  // Automatic routing to Billing Section with pre-configured plan
  const [pendingBillingAction, setPendingBillingAction] = useState<{
    paymentMethod?: 'PAYSTACK' | 'USDT' | 'NANIVIO_CREDIT';
    subTab?: 'overview' | 'flow' | 'plans' | 'transfer' | 'calculator' | 'invoices' | 'disputes' | 'b2b' | 'malvi';
    planTier?: string;
    cycle?: 'MONTHLY' | 'ANNUAL';
    purpose?: 'SUBSCRIPTION' | 'MALVI_SUBSCRIPTION' | 'COMMUNICATION_MINUTES';
  } | null>(null);

  const openBillingWithPlan = useCallback((
    tier: string,
    purpose: 'SUBSCRIPTION' | 'MALVI_SUBSCRIPTION' = 'SUBSCRIPTION',
    cycle: 'MONTHLY' | 'ANNUAL' = 'MONTHLY',
    paymentMethod: 'PAYSTACK' | 'USDT' | 'NANIVIO_CREDIT' = 'PAYSTACK'
  ) => {
    setPendingBillingAction({
      subTab: purpose === 'MALVI_SUBSCRIPTION' ? 'malvi' : 'plans',
      planTier: tier,
      cycle,
      purpose,
      paymentMethod,
    });
    setActiveTab('billing');
  }, []);

  // Read public capabilities, not the administrator-only management endpoint.
  // Refresh on focus and periodically so users see changes made by administrators.
  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    const refreshFeatures = async () => {
      if (pending) return;
      pending = true;
      try {
        const response = await fetch('/api/features', { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error('Calling settings could not be loaded.');
        const features = await response.json();
        if (typeof features.videoCallsEnabled !== 'boolean' || typeof features.audioCallsEnabled !== 'boolean') {
          throw new Error('Invalid calling settings response.');
        }
        if (!controller.signal.aborted) {
          setAdminFeatures(previous => ({ ...previous, ...features }));
          setFeatureSettingsStatus('ready');
        }
      } catch {
        if (!controller.signal.aborted) setFeatureSettingsStatus('error');
      } finally {
        pending = false;
      }
    };
    void refreshFeatures();
    const interval = window.setInterval(refreshFeatures, 30_000);
    window.addEventListener('focus', refreshFeatures);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshFeatures);
    };
  }, []);

  const setAppLanguage = useCallback((lang: string) => {
    setAppLanguageState(lang);
    try {
      localStorage.setItem('nanivio_app_language', lang);
      i18n.changeLanguage(lang);
    } catch {}
    setCurrentUser((prev) => ({ ...prev, appLanguage: lang }));
    authClient.updateProfile({ preferredLanguage: lang } as any).catch(() => {});
  }, []);

  const setSpeakingLanguage = useCallback((lang: string) => {
    setSpeakingLanguageState(lang);
    try {
      localStorage.setItem('nanivio_speaking_language', lang);
    } catch {}
    setCurrentUser((prev) => ({ ...prev, speakingLanguage: lang }));
  }, []);

  const setTranslationLanguage = useCallback((lang: string) => {
    setTranslationLanguageState(lang);
    setMyLanguageState(lang);
    try {
      localStorage.setItem('nanivio_translation_language', lang);
    } catch {}
    setCurrentUser((prev) => ({ ...prev, myLanguage: lang, translationLanguage: lang }));
    // New chats and offline contacts resolve preferences from the server profile,
    // not this browser's local storage.
    if (!authClient.getToken()) return;
    void authClient.updateProfile({preferredLanguage:lang as SupportedLanguageCode}).catch(()=>{
      alert('Your language is selected for this session, but could not be saved to your profile. Please try again when connected.');
    });
  }, []);

  const setMyLanguage = useCallback((lang: SupportedLanguageCode) => {
    setTranslationLanguage(lang);
  }, [setTranslationLanguage]);

  const updateAdminFeature = async (key: keyof AdminFeatureSwitches, value: boolean) => {
    let updated = { ...adminFeatures, [key]: value };
    if (key === 'nanivioRideEnabled') {
      updated.nanivioDriveEnabled = value;
      updated.rideHailingEnabled = value;
    } else if (key === 'nanivioDriveEnabled') {
      updated.nanivioRideEnabled = value;
      updated.rideHailingEnabled = value;
    }
    try {
      const token = authClient.getToken();
      const response = await fetch('/api/admin/features/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(Object.fromEntries(
          Object.entries(updated).filter(([feature, enabled]) => adminFeatures[feature as keyof AdminFeatureSwitches] !== enabled),
        )),
      });
      if (!response.ok) throw new Error('The server did not save the feature setting.');
      const result = await response.json();
      setAdminFeatures(previous => ({ ...previous, ...result.features }));
      setFeatureSettingsStatus('ready');
    } catch (e) {
      console.error('Failed to sync feature switch:', e);
      alert('The feature setting could not be saved. Please sign in as an administrator and try again.');
    }
  };

  const updateAdminPricing = async (key: keyof AdminPricingEngine, value: number) => {
    const updated = { ...adminPricing, [key]: value };
    setAdminPricing(updated);
    try {
      await fetch('/api/admin/pricing/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [key]: value }),
      });
    } catch (e) {
      console.error('Failed to sync pricing:', e);
    }
  };

  const toggleLiveAdsCollapse = () => {
    if (!currentPlan.canCollapseAds && !adminFeatures.allowPaidAdCollapse) {
      alert('Collapsing live ads is a feature of Nanivio Individual Premium & Pro plans.');
      return;
    }
    setIsLiveAdsCollapsed(prev => !prev);
  };

  // -------------------------------------------------------------
  // CALLING LOGIC & REAL-TIME LANGPRETATION (AGORA RTC POWERED)
  // -------------------------------------------------------------
  const start1on1Call = (
    contact: Participant,
    type: 'audio' | 'video',
    isExpert = false,
    expert?: ExpertProvider,
  ) => {
    if (featureSettingsStatus !== 'ready') {
      alert(featureSettingsStatus === 'loading'
        ? 'Calling settings are still loading. Please try again in a moment.'
        : 'Calling settings could not be loaded. Please check your connection and try again.');
      return;
    }
    // Admin Master Switch enforcement
    if (type === 'audio' && adminFeatures.audioCallsEnabled === false) {
      alert('Audio calling is currently turned OFF by system administration.');
      return;
    }
    if (type === 'video' && adminFeatures.videoCallsEnabled === false) {
      alert('Video calling is currently turned OFF by system administration.');
      return;
    }

    // Clear any previous ringtone/timers
    if (activeRingtoneRef.current) {
      activeRingtoneRef.current.stop();
      activeRingtoneRef.current = null;
    }
    if (incomingRingtoneRef.current) {
      incomingRingtoneRef.current.stop();
      incomingRingtoneRef.current = null;
    }
    if (callConnectTimerRef.current) {
      clearTimeout(callConnectTimerRef.current);
      callConnectTimerRef.current = null;
    }

    const callType: CallType = type === 'audio' ? 'audio_1on1' : 'video_1on1';
    const rate = isExpert && expert ? expert.ratePerMinGHS : 0;
    const callId = `call_${Date.now()}`;
    const channelName = isExpert
      ? `nanivio_expert_${expert?.id || 'consult'}_${Date.now()}`
      : `nanivio_call_${contact.id}_${Date.now()}`;

    const newCall: CallSession = {
      id: callId,
      channelName,
      type: callType,
      status: 'ringing',
      host: currentUser,
      participants: [currentUser, contact],
      startedAt: Date.now(),
      durationSeconds: 0,
      langpretationEnabled: false,
      langpretationState: 'OFF',
      isPaidServiceCall: isExpert,
      expertId: expert?.id,
      expertRatePerMin: rate,
      billedMinutes: 0,
      accruedCost: 0,
      langpretationMinutesUsed: 0,
    };

    // Claim the outgoing call before signaling: a fast answer can arrive
    // before React commits setActiveCall, and must not be discarded as stale.
    activeTranslationCall.current = newCall;
    setActiveCall(newCall);
    agoraClient.startLocalPreview(type).catch((error) => {
      if (/cancelled/i.test(String(error))) return;
      setActiveCall(prev => prev?.id === callId && prev.status === 'ringing' ? {
        ...prev, mediaError: callMediaErrorMessage(error, type),
      } : prev);
    });

    // Start realistic dual-tone outgoing telephone ringing audio
    activeRingtoneRef.current = startRingtone();

    // Broadcast live WebSocket signaling call invite to the recipient
    realtimeClient.initiateCall(
      callId,
      channelName,
      type,
      currentUser,
      contact.id,
      contact.nvId
    );

    // No auto-answering! Rings for up to 60s waiting for real recipient response
    callConnectTimerRef.current = setTimeout(() => {
      if (activeRingtoneRef.current) {
        activeRingtoneRef.current.stop();
        activeRingtoneRef.current = null;
      }
      playCallEndedTone();
      realtimeClient.endCall(callId, channelName, currentUser.id, contact.id);
      void agoraClient.leaveChannel();
      setActiveCall(null);
    }, 60000);
  };

  const startGroupCall = (_participants: Participant[], _type: 'audio' | 'video') => {
    window.alert('Group calling is temporarily unavailable. You can still make one-to-one calls or use authorised Business meetings.');
  };

  const forceConnectCall = () => {
    // Only a real recipient acceptance may establish a call.
    setActiveCall(prev => prev ? { ...prev, mediaError: 'Waiting for the recipient to answer. A call cannot be connected on their behalf.' } : null);
  };

  const acceptIncomingCall = (callId?: string) => {
    if (!incomingCall || (callId && callId !== incomingCall.callId)) return;

    if (incomingRingtoneRef.current) {
      incomingRingtoneRef.current.stop();
      incomingRingtoneRef.current = null;
    }
    const callType: CallType = incomingCall.callType === 'video' ? 'video_1on1' : 'audio_1on1';
    const caller = incomingCall.caller as Participant;

    const session: CallSession = {
      id: incomingCall.callId,
      channelName: incomingCall.channelName,
      type: callType,
      status: 'connecting',
      host: caller,
      participants: [caller, currentUser],
      startedAt: Date.now(),
      durationSeconds: 0,
      langpretationEnabled: false,
      langpretationState: 'OFF',
      isPaidServiceCall: false,
      expertRatePerMin: 0,
      billedMinutes: 0,
      accruedCost: 0,
      langpretationMinutesUsed: 0,
    };

    setActiveCall(session);

    pendingCallAnswer.current?.abort();
    const confirmationController = new AbortController();
    pendingCallAnswer.current = confirmationController;
    const confirmation = waitForCallAnswerConfirmation(realtimeClient, {
      callId: session.id, channelName: incomingCall.channelName,
      callType: incomingCall.callType, signal: confirmationController.signal,
    });
    // Send accept signal back to caller over WebSocket
    realtimeClient.acceptCall(
      incomingCall.callId,
      incomingCall.channelName,
      currentUser,
      caller.id
    );

    // Mark connected, and initiate local billing, only after real media publication.
    void finishAnsweredCall(
      async () => {
        try {
          await confirmation;
          if (confirmationController.signal.aborted || pendingCallAnswer.current !== confirmationController)
            return false;
        }
        catch (error) {
          if (currentAccountIdRef.current === currentUser.id && !callLifecycle.current.hasEnded(session.id)
            && pendingCallAnswer.current === confirmationController) {
            callLifecycle.current.end(session.id);
            setActiveCall(previous => previous?.id === session.id ? {
              ...previous, status: 'ended',
              mediaError: error instanceof DOMException && error.name === 'TimeoutError'
                ? 'The server did not confirm this call. Please try again.'
                : 'This call ended before it could connect.',
            } : previous);
            realtimeClient.endCall(session.id, incomingCall.channelName, currentUser.id, caller.id);
          }
          return false;
        } finally {
          if (pendingCallAnswer.current === confirmationController) pendingCallAnswer.current = null;
        }
        if (currentAccountIdRef.current !== currentUser.id || callLifecycle.current.hasEnded(session.id))
          return false;
        return connectCallMedia(session.id, incomingCall.channelName, incomingCall.callType, caller.id);
      },
      () => startBillingSession({
      sessionId: session.id,
      serviceType: session.isPaidServiceCall ? 'EXPERT_SERVICE' : 'COMMUNICATION',
      usageType: 'CALL_MINUTE',
      currency: 'GHS',
      isLangpretationActive: session.langpretationEnabled,
      providerId: caller.id,
      sourceLang: (currentUser.myLanguage || 'en') as any,
      targetLang: (caller.myLanguage || 'en') as any,
    }), () => {
      setActiveCall(previous=>previous?.id===session.id
        ? {...previous,mediaError:'Call billing could not start. Langpretation is unavailable.'}
        : previous);
    });

    setIncomingCall(null);
  };

  const declineIncomingCall = (callId?: string) => {
    if (incomingRingtoneRef.current) {
      incomingRingtoneRef.current.stop();
      incomingRingtoneRef.current = null;
    }
    if (incomingCall) {
      if (!callId || callId === incomingCall.callId) void agoraClient.leaveChannel();
      // Record missed / declined call in history
      const logItem: CallLogRecord = {
        id: `call_log_${Date.now()}`,
        participantId: incomingCall.caller.id,
        participantNvId: incomingCall.caller.nvId,
        participantName: incomingCall.caller.name,
        participantAvatar: incomingCall.caller.avatar,
        callType: incomingCall.callType === 'video' ? 'video' : 'audio',
        direction: 'missed',
        timestamp: Date.now(),
        durationSeconds: 0,
        hasLangpretation: globalLangpretationEnabled,
      };
      setCallLogs((prev) => [logItem, ...prev.slice(0, 49)]);

      realtimeClient.declineCall(incomingCall.callId, incomingCall.caller.id);
    }
    setIncomingCall(null);
  };

  const endCall = () => {
    pendingCallAnswer.current?.abort();
    pendingCallAnswer.current = null;
    if (activeCall) callLifecycle.current.end(activeCall.id);
    if (incomingCall) callLifecycle.current.end(incomingCall.callId);
    incomingCallRef.current = null;
    if (activeRingtoneRef.current) {
      activeRingtoneRef.current.stop();
      activeRingtoneRef.current = null;
    }
    if (incomingRingtoneRef.current) {
      incomingRingtoneRef.current.stop();
      incomingRingtoneRef.current = null;
    }
    if (callConnectTimerRef.current) {
      clearTimeout(callConnectTimerRef.current);
      callConnectTimerRef.current = null;
    }
    if (callTimerRef.current) {
      clearInterval(callTimerRef.current);
      callTimerRef.current = null;
    }
    playCallEndedTone();
    // Leave owns track cleanup. Restoring/publishing audio concurrently with
    // leave can revive media after the user has already hung up.
    void agoraClient.leaveChannel();

    if (activeCall) {
      NanivioTranslatorEngine.getInstance().removeCallSession(activeCall.id);
      // Server-authoritative ledger finalization (only for calls that connected or initialized a billing session)
      if (activeCall.status === 'connected' || (activeUsageSession && activeUsageSession.sessionId === activeCall.id)) {
        completeBillingSession(activeCall.id).catch(() => {});
      }

      const otherP = activeCall.participants.find((p) => p.id !== currentUser.id) || activeCall.participants[1];
      
      // Real production Langpretation allowance deduction for remaining call duration
      if (activeCall.langpretationEnabled) {
        const remainingSeconds = (activeCall.durationSeconds || 0) % 60;
        if (remainingSeconds >= 5) {
          const fracMins = Number((remainingSeconds / 60).toFixed(2));
          const callChannel: 'AUDIO_CALL' | 'VIDEO_CALL' | 'GROUP_AUDIO' =
            activeCall.type.includes('video')
              ? 'VIDEO_CALL'
              : activeCall.isGroup
              ? 'GROUP_AUDIO'
              : 'AUDIO_CALL';
          recordLangpretationUsage(
            callChannel,
            fracMins,
            myLanguage,
            otherP?.myLanguage || 'en',
            activeCall.id
          ).catch(() => {});
        }
      }

      // Record in Call Logs
      if (otherP) {
        const isOutgoing = activeCall.host.id === currentUser.id;
        const logItem: CallLogRecord = {
          id: `call_log_${Date.now()}`,
          participantId: otherP.id,
          participantNvId: otherP.nvId,
          participantName: otherP.name,
          participantAvatar: otherP.avatar,
          callType: activeCall.type.includes('video') ? 'video' : 'audio',
          direction: isOutgoing ? 'outgoing' : 'incoming',
          timestamp: activeCall.startedAt || Date.now(),
          durationSeconds: activeCall.durationSeconds || 0,
          hasLangpretation: activeCall.langpretationEnabled,
          isExpertConsultation: activeCall.isPaidServiceCall,
          costGHS: activeCall.accruedCost > 0 ? activeCall.accruedCost : undefined,
        };
        setCallLogs((prev) => [logItem, ...prev.slice(0, 49)]);
      }

      realtimeClient.endCall(
        activeCall.id,
        activeCall.channelName || `nanivio_call_${activeCall.id}`,
        currentUser.id,
        otherP?.id
      );
    } else if (incomingCall) {
      realtimeClient.endCall(
        incomingCall.callId,
        incomingCall.channelName,
        currentUser.id,
        incomingCall.caller.id
      );
    }

    if (activeCall && activeCall.isPaidServiceCall && activeCall.accruedCost > 0) {
      // Deduct from GHS balance
      setWallets(prev => prev.map(w => w.currency === 'GHS' ? { ...w, amount: Math.max(0, w.amount - activeCall.accruedCost) } : w));
      setTransactions(prev => [
        {
          id: `tx_${Date.now()}`,
          type: 'expert_consultation',
          title: 'Expert Consultation Settled',
          description: `${activeCall.billedMinutes} min live session with ${activeCall.participants[1]?.name || 'Expert'}`,
          amount: activeCall.accruedCost,
          currency: 'GHS',
          fee: 0,
          status: 'completed',
          timestamp: Date.now(),
          channel: 'Nanivio Wallet',
        },
        ...prev
      ]);
    }
    setActiveCall(null);
    setIncomingCall(null);
  };

  const toggleCallLangpretation = () => {
    if (!adminFeatures.langpretationEnabled) {
      alert('Langpretation is temporarily disabled by system administrator.');
      return;
    }
    if(!activeCall||activeCall.status!=='connected')return;
    const enabled=!activeCall.langpretationEnabled;
    if(enabled&&!window.confirm('Enable Langpretation for both directions? This call’s translated captions and speech will use your one-time trial or paid Langpretation allowance. Your partner will not be charged.'))return;
    if(!realtimeClient.send('call:langpretation',{callId:activeCall.id,enabled}))
      setCallBillingNotice({message:'Your call connection is unavailable. Langpretation was not enabled.'});
  };

  const toggleCallMute = async () => {
    if (!activeCall || mediaControlPendingRef.current.audio) return;
    const callId = activeCall.id;
    const local = activeCall.participants.find(p => p.id === currentUser.id) || currentUser;
    const nextMuted = !local.isMuted;
    mediaControlPendingRef.current.audio = true;
    try {
      await agoraClient.setAudioMuted(nextMuted);
      setActiveCall(prev => prev?.id === callId ? {
        ...prev,
        host: prev.host.id === currentUser.id ? { ...prev.host, isMuted: nextMuted } : prev.host,
        participants: prev.participants.map(p=>p.id === currentUser.id ? {...p,isMuted:nextMuted} : p),
      } : prev);
    } catch {
      setActiveCall(prev => prev?.id === callId ? {
        ...prev, mediaError: 'The microphone could not be changed. Check browser permissions and other apps using it.',
      } : prev);
    } finally { mediaControlPendingRef.current.audio = false; }
  };

  const toggleCallVideo = async () => {
    if (!activeCall || mediaControlPendingRef.current.video) return;
    const callId = activeCall.id;
    const nextCameraOff = !activeCall.host.isCameraOff;
    mediaControlPendingRef.current.video = true;
    try {
      await agoraClient.setVideoOff(nextCameraOff);
      setActiveCall(prev => prev?.id === callId ? {
        ...prev, host: { ...prev.host, isCameraOff: nextCameraOff },
      } : prev);
    } catch {
      setActiveCall(prev => prev?.id === callId ? {
        ...prev, mediaError: 'The camera could not be changed. Check browser permissions and other apps using it.',
      } : prev);
    } finally { mediaControlPendingRef.current.video = false; }
  };

  // Call duration, billing meter, and quota ticker
  useEffect(() => {
    if (activeCall && activeCall.status === 'connected') {
      callTimerRef.current = setInterval(() => {
        setActiveCall(prev => {
          if (!prev) return null;
          const nextSec = prev.durationSeconds + 1;
          const billedMins = Math.ceil(nextSec / 60);
          const cost = prev.isPaidServiceCall ? billedMins * prev.expertRatePerMin : 0;

          // Live real-time Langpretation meter consumption (Subscription time consumed first)
          if (prev.langpretationEnabled && nextSec > 0 && nextSec % 60 === 0) {
            const callChannel: 'AUDIO_CALL' | 'VIDEO_CALL' | 'GROUP_AUDIO' =
              prev.type.includes('video')
                ? 'VIDEO_CALL'
                : prev.isGroup
                ? 'GROUP_AUDIO'
                : 'AUDIO_CALL';
            const otherP = prev.participants.find((p) => p.id !== currentUser.id);
            recordLangpretationUsage(
              callChannel,
              1,
              myLanguage,
              otherP?.myLanguage || 'en',
              prev.id
            ).catch(() => {});

            setCurrentPlan((planPrev) => {
              const quota = planPrev.langpretationMinutesQuota || 60;
              const remaining = planPrev.langpretationMinutesRemaining;

              if (remaining > 0) {
                const updatedRem = remaining - 1;
                try {
                  localStorage.setItem('nanivio_current_plan_rem', String(updatedRem));
                } catch (_) {}

                // Section 14: 80% usage threshold subtle notification (only if admin approved minute warnings)
                if (adminFeatures.callMinutesWarningApproved && updatedRem === Math.round(quota * 0.2) && updatedRem > 0) {
                  setInCallNotice({
                    type: 'warning',
                    message: `80% of your Langpretation time used (${updatedRem} min remaining).`,
                    timestamp: Date.now(),
                  });
                }

                // Section 15: Value Fallback when subscription reaches 0 (only if admin approved minute warnings)
                if (adminFeatures.callMinutesWarningApproved && updatedRem === 0) {
                  setInCallNotice({
                    type: 'fallback',
                    message: 'Your subscription time has been used. Nanivio credit is now being used.',
                    timestamp: Date.now(),
                  });
                }

                return {
                  ...planPrev,
                  langpretationMinutesRemaining: updatedRem,
                };
              } else {
                // Subscription time exhausted: Fallback to Nanivio credit (only if admin approved minute warnings)
                const curBalance =
                  billingSummary?.communicationAccount?.balance ??
                  (wallets?.find((w) => w.currency === 'GHS')?.amount ?? 0.0);
                if (adminFeatures.callMinutesWarningApproved && curBalance <= 0) {
                  setInCallNotice({
                    type: 'exhausted',
                    message: 'Your Nanivio credit is exhausted. Increase Nanivio credit or upgrade your subscription to continue.',
                    timestamp: Date.now(),
                  });
                }
                return planPrev;
              }
            });

            setUsedLangpretationMinutes((usedPrev) => {
                const updatedUsed = usedPrev + 1;
                try {
                  localStorage.setItem('nanivio_used_langpretation_mins', String(updatedUsed));
                } catch (_) {}
                return updatedUsed;
              });
            }

            // Sync with server-authoritative meter every 5 seconds
            if (nextSec % 5 === 0) {
              updateBillingMeter(prev.id, nextSec).then((serverSession) => {
                if (serverSession) {
                  // Server-authoritative remaining minutes synchronization
                  if (typeof serverSession.langpretationMinutesRemaining === 'number') {
                    setCurrentPlan((planPrev) => ({
                      ...planPrev,
                      langpretationMinutesRemaining: serverSession.langpretationMinutesRemaining!,
                      langpretationMinutesQuota: serverSession.langpretationMinutesQuota ?? planPrev.langpretationMinutesQuota,
                    }));
                  }

                  if (serverSession.shouldTerminate && adminFeatures.callMinutesWarningApproved) {
                    setInCallNotice({
                      type: 'exhausted',
                      message: serverSession.exhaustionMessage || 'Nanivio credit exhausted. Grace period ended. Call terminated.',
                      timestamp: Date.now(),
                    });
                    setTimeout(() => {
                      endCall();
                    }, 1200);
                  } else if (serverSession.exhaustionNoticeType && serverSession.exhaustionMessage && adminFeatures.callMinutesWarningApproved) {
                    setInCallNotice({
                      type: serverSession.exhaustionNoticeType,
                      message: serverSession.exhaustionMessage,
                      timestamp: Date.now(),
                    });
                  }
                }
              }).catch(() => {});
            }

            return {
            ...prev,
            durationSeconds: nextSec,
            billedMinutes: billedMins,
            accruedCost: cost,
          };
        });
      }, 1000);
    } else {
      if (callTimerRef.current) clearInterval(callTimerRef.current);
    }
    return () => {
      if (callTimerRef.current) clearInterval(callTimerRef.current);
    };
  }, [activeCall?.status, billingSummary]);

  // Process and route speaker utterance with live Langpretation production translation and vocalization
  const processLiveSpeechUtterance = async (speakerId: string, text: string, audio?: {audioBase64:string;signal:AbortSignal}) => {
    if (!activeCall || activeCall.id !== activeTranslationCall.current?.id || audio?.signal.aborted) return;
    const callId = activeCall.id;
    const stillCurrent = () => activeTranslationCall.current?.id === callId
      && activeTranslationCall.current.langpretationEnabled && !audio?.signal.aborted;
    const speaker = activeCall.participants.find(p => p.id === speakerId) || activeCall.host;
    if(speaker.id!==speakerId)throw new Error('Speaker is not a call participant.');
    const recipient = activeCall.participants.find(p => p.id !== speakerId)
      || (activeCall.host.id !== speakerId ? activeCall.host : null);
    if (!recipient) throw new Error('The remote call participant is unavailable.');
    const receiverLanguage = recipient.myLanguage || 'en';
    
    // Set speaking indicator
    setActiveCall(prev => {
      if (!prev || prev.id !== callId) return prev;
      return {
        ...prev,
        activeSpeakerId: speakerId,
        langpretationState: prev.langpretationEnabled ? 'Translating' : prev.langpretationState,
      };
    });

    try {
      let translatedText: string;
      let translatedAudio: string | undefined;
      if (audio) {
        const response = await authenticatedFetch('/api/langpretation/call/translate-audio',{
          method:'POST',headers:{'Content-Type':'application/json'},signal:audio.signal,
          body:JSON.stringify({sessionId:callId,sourceLang:speaker.myLanguage||'en',targetLang:receiverLanguage,audioBase64:audio.audioBase64})
        });
        const result = await response.json();
        if(!response.ok||!result.success||!result.text||!result.translatedText||!result.audioBase64)
          throw new Error(result.error||'Live translation returned no spoken result.');
        text = result.text; translatedText = result.translatedText; translatedAudio = result.audioBase64;
      } else {
        const engine = NanivioTranslatorEngine.getInstance();
        const mtResult = await engine.translateText(text,speaker.myLanguage||'en',receiverLanguage);
        translatedText = mtResult.translatedText;
      }
      if(!stillCurrent())return;

      // Outgoing results are spoken to the other participant. They must not
      // replace an incoming caption labelled with this user's listening language.
      setActiveCall(prev => {
        if (!prev || prev.id !== callId) return prev;
        if(speakerId===currentUser.id)return {...prev,langpretationState:prev.langpretationEnabled?'ON':'OFF'};
        return {
          ...prev,
          currentTranscript: {
            speakerId,
            speakerName: speaker.name,
            speakerLang: speaker.myLanguage,
            textInSpeakerLang: text,
            textInReceiverLang: translatedText,
            timestamp: Date.now(),
          },
          langpretationState: prev.langpretationEnabled ? 'ON' : 'OFF',
        };
      });

      // Same-language calls retain original audio instead of resynthesizing it.
      if (stillCurrent() && (speaker.myLanguage||'en') !== receiverLanguage) {
        try {
          const { NanivioTtsAudioGenerator } = await import('../lib/translator-engine/audio/ttsAudioGenerator');
          const audioBuf = translatedAudio
            ? await NanivioTtsAudioGenerator.decodeProviderAudio(translatedAudio)
            : await NanivioTtsAudioGenerator.generateSpokenAudioBuffer(translatedText,receiverLanguage);
          if(!stillCurrent())return;
          if (audioBuf) {
            const scheduled=agoraClient.scheduleTranslatedAudioToRemote(audioBuf,()=>{
              if(!stillCurrent())return;
              realtimeClient.send('call:langpretation',{callId,enabled:false});
              setActiveCall(prev=>prev?.id===callId?{...prev,langpretationState:'Error',
                langpretationEnabled:false,
                mediaError:'Translated audio could not be published. Restart Langpretation; the call remains connected.'}:prev);
            });
            if(!scheduled)throw new Error('Translated audio playback is falling behind. Pause and restart Langpretation.');
          }
        } catch (audioErr) {
          console.warn('Audio track injection notice:', audioErr);
          setActiveCall(prev => prev?.id === callId ? { ...prev, langpretationState: 'Error' } : prev);
          throw audioErr;
        }
      }

      // Clear speaker indicator after natural duration
      setTimeout(() => {
        setActiveCall(prev => prev?.id === callId ? { ...prev, activeSpeakerId: undefined } : prev);
      }, 4500);

    } catch (e) {
      console.error('Translation processing error:', e);
      setActiveCall(prev => prev?.id === callId ? { ...prev, langpretationState: 'Error' } : prev);
      throw e;
    }
  };

  // -------------------------------------------------------------
  // USER SETTINGS, PRIVACY, SAFETY & SESSIONS
  // -------------------------------------------------------------
  const [userSettings, setUserSettings] = useState<UserSettings>(INITIAL_USER_SETTINGS);
  const [settingsSaveStatus, setSettingsSaveStatus] = useState<'loading' | 'idle' | 'saving' | 'error'>('loading');
  const settingsOwner = useRef('');
  const settingsAbort = useRef<AbortController | null>(null);
  const settingsQueue = useRef<Promise<void>>(Promise.resolve());
  const pendingSettings = useRef(0);
  const desiredSettings = useRef<UserSettings>(INITIAL_USER_SETTINGS);
  const confirmedSettings = useRef<UserSettings>(INITIAL_USER_SETTINGS);

  const updateUserSettings = useCallback((updates: Partial<UserSettings>) => {
    if (!isAuthenticated || settingsSaveStatus === 'loading' || !settingsAbort.current) return;
    const prev = desiredSettings.current;
    const updated = { ...prev, ...updates, privacy:{...prev.privacy,...(updates.privacy||{})}, notifications:{...prev.notifications,...(updates.notifications||{})}, dataUsage:{...prev.dataUsage,...(updates.dataUsage||{})} };
    desiredSettings.current = updated;
    pendingSettings.current++;
    setSettingsSaveStatus('saving');
    const owner = settingsOwner.current, signal = settingsAbort.current.signal;
    settingsQueue.current = settingsQueue.current.then(async () => {
      if (owner !== settingsOwner.current || signal.aborted) return;
      try {
        const saved = await saveUserSettings(updated, authClient.getToken(), signal);
        if (owner !== settingsOwner.current || signal.aborted) return;
        confirmedSettings.current = saved;
        if (--pendingSettings.current === 0) {
          desiredSettings.current = saved;
          setUserSettings(saved);
          setSettingsSaveStatus('idle');
        }
      } catch {
        if (owner !== settingsOwner.current || signal.aborted) return;
        if (--pendingSettings.current === 0) {
          desiredSettings.current = confirmedSettings.current;
          setUserSettings(confirmedSettings.current);
          setSettingsSaveStatus('error');
        }
      }
    });
  }, [isAuthenticated, settingsSaveStatus]);

  useEffect(()=>{
    settingsAbort.current?.abort();
    const controller = new AbortController();
    const owner = isAuthenticated ? currentUser.id : '';
    settingsOwner.current = owner;
    settingsAbort.current = isAuthenticated ? controller : null;
    settingsQueue.current = Promise.resolve();
    pendingSettings.current = 0;
    desiredSettings.current = INITIAL_USER_SETTINGS;
    confirmedSettings.current = INITIAL_USER_SETTINGS;
    setUserSettings(INITIAL_USER_SETTINGS);
    setSettingsSaveStatus(isAuthenticated ? 'loading' : 'idle');
    if (isAuthenticated) {
      const token = authClient.getToken();
      fetch('/api/settings', { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: controller.signal })
        .then(async response => {
          if (!response.ok) throw new Error('Settings unavailable');
          const result = await response.json();
          if (result?.success !== true || !result.settings || typeof result.settings !== 'object')
            throw new Error('Settings unavailable');
          if (controller.signal.aborted || owner !== settingsOwner.current) return;
          confirmedSettings.current = result.settings;
          desiredSettings.current = result.settings;
          setUserSettings(result.settings);
          setSettingsSaveStatus('idle');
        })
        .catch(() => {
          if (!controller.signal.aborted && owner === settingsOwner.current) setSettingsSaveStatus('error');
        });
    }
    return () => controller.abort();
  }, [isAuthenticated, currentUser.id]);

  const [userSecuritySessions, setUserSecuritySessions] = useState<UserSecuritySession[]>([]);

  const terminateOtherSessions = useCallback(() => {
    setUserSecuritySessions(prev => prev.filter(s => s.isCurrent));
  }, []);

  const blockUser = useCallback((userId: string) => {
    updateUserSettings({
      privacy: {
        ...desiredSettings.current.privacy,
        blockedUsers: Array.from(new Set([...desiredSettings.current.privacy.blockedUsers, userId])),
      },
    });
  }, [updateUserSettings]);

  const unblockUser = useCallback((userId: string) => {
    updateUserSettings({
      privacy: {
        ...desiredSettings.current.privacy,
        blockedUsers: desiredSettings.current.privacy.blockedUsers.filter(id => id !== userId),
      },
    });
  }, [updateUserSettings]);

  const restrictUser = useCallback((userId: string) => {
    updateUserSettings({
      privacy: {
        ...desiredSettings.current.privacy,
        restrictedUsers: Array.from(new Set([...desiredSettings.current.privacy.restrictedUsers, userId])),
      },
    });
  }, [updateUserSettings]);

  const unrestrictUser = useCallback((userId: string) => {
    updateUserSettings({
      privacy: {
        ...desiredSettings.current.privacy,
        restrictedUsers: desiredSettings.current.privacy.restrictedUsers.filter(id => id !== userId),
      },
    });
  }, [updateUserSettings]);

  const submitSafetyReport = useCallback(async (
    report: Omit<SafetyReport, 'id' | 'timestamp'>,
    shouldBlock = false,
    shouldRestrict = false
  ) => {
    try {
      await fetch('/api/safety/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(report),
      });
    } catch (e) {
      console.warn('Backend safety report error:', e);
    }
    if (shouldBlock) blockUser(report.targetId);
    if (shouldRestrict) restrictUser(report.targetId);
  }, [blockUser, restrictUser]);

  const deactivateAccount = useCallback(async (reason?: string) => {
    await requestAccountDeactivation(reason, authClient.getToken());
    await signOut();
  }, [signOut]);

  const [replyingToMessage, setReplyingToMessage] = useState<ChatMessage | null>(null);

  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState<boolean>(false);
  const [settingsActiveTab, setSettingsActiveTab] = useState<'privacy' | 'notifications' | 'data' | 'language' | 'theme' | 'security' | 'account' | 'about'>('privacy');
  const [isEditProfileModalOpen, setIsEditProfileModalOpen] = useState<boolean>(false);

  // -------------------------------------------------------------
  // CHAT & VOICE NOTE MESSAGING
  // -------------------------------------------------------------
  const sendPrivateConversationMessage = useCallback(async (conversation: Conversation, message: ChatMessage) => {
    try {
      const channel = await privateConversationChannel(conversation, message.senderId);
      if (currentAccountIdRef.current !== message.senderId) return false;
      const link = (current: Conversation) => linkedPrivateConversation(current, channel);
      conversationsRef.current = conversationsRef.current.some(c => c.id === conversation.id)
        ? conversationsRef.current.map(c => c.id === conversation.id ? link(c) : c)
        : [link(conversation), ...conversationsRef.current];
      setConversations(prev => prev.some(c => c.id === conversation.id)
        ? prev.map(c => c.id === conversation.id ? link(c) : c) : [link(conversation), ...prev]);
      const savedId = await publishPrivateMessage(conversation, channel.id, message);
      if (currentAccountIdRef.current !== message.senderId) return false;
      setMessages(prev => ({
        ...prev, [conversation.id]: (prev[conversation.id] || []).map(m =>
          m.id === message.id ? { ...m, id: savedId, status: 'sent' } : m),
      }));
      playMessageSentTone();
      return true;
    } catch (error) {
      if (currentAccountIdRef.current !== message.senderId) throw new ChatSendError('session');
      setMessages(prev => ({
        ...prev, [conversation.id]: (prev[conversation.id] || []).map(m =>
          m.id === message.id ? { ...m, status: error instanceof ChatSendError && error.code === 'unconfirmed' ? 'unconfirmed' : 'failed' } : m),
      }));
      throw error;
    }
  }, []);

  const sendMessage = async (
    text: string,
    conversationIdOverride?: string,
    recipientOverride?: Participant,
    options?: { skipReplyQuote?: boolean; targetLanguageOverride?: string },
  ) => {
    if (!text.trim()) return;

    let targetConvId = conversationIdOverride || activeConversationId;
    let activeConv = conversations.find(c => c.id === targetConvId);
    if (!activeConv && conversationIdOverride && recipientOverride) {
      activeConv = {
        id: conversationIdOverride,
        type: 'direct',
        participants: [currentUser, recipientOverride],
        unreadCount: 0,
      };
    }
    if (!activeConv) {
      throw new ChatSendError('conversation');
    }

    // Refresh verified member profiles before choosing the translation target.
    // A saved conversation can predate the recipient's language change.
    activeConv=linkedPrivateConversation(activeConv,await privateConversationChannel(activeConv,currentUser.id));
    setConversations(previous=>previous.map(conversation=>conversation.id===targetConvId?activeConv!:conversation));
    // Realtime translation if recipient speaks a different language
    const otherParticipant = activeConv.participants.find(p => p.id !== currentUser.id);
    const effectiveTargetLang = options?.targetLanguageOverride || otherParticipant?.myLanguage;
    const translation = await prepareChatTranslation(
      text, myLanguage, effectiveTargetLang, globalLangpretationEnabled || Boolean(options?.targetLanguageOverride),
      (input, source, target) => NanivioTranslatorEngine.getInstance().translateText(input, source, target),
    );
    if (translation.translationStatus === 'translated' && effectiveTargetLang) {
      recordLangpretationUsage('TEXT_CHAT', 0.2, myLanguage, effectiveTargetLang).catch(() => {});
    }

    const activeReply = options?.skipReplyQuote ? null : replyingToMessage;
    const newMsg: ChatMessage = {
      id: `msg_${Date.now()}`,
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderAvatar: currentUser.avatar,
      senderLang: myLanguage,
      text,
      ...translation,
      timestamp: Date.now(),
      status: 'sending',
      replyTo: activeReply ? {
        id: activeReply.id,
        senderName: activeReply.senderName,
        text: activeReply.text,
      } : undefined,
    };

    if (!options?.skipReplyQuote) {
      setReplyingToMessage(null);
    }

    setMessages(prev => ({
      ...prev,
      [targetConvId]: [...(prev[targetConvId] || []), newMsg],
    }));

    // Update conversation last message preview
    setConversations(prev => prev.map(c => c.id === targetConvId ? {
      ...c,
      lastMessage: text,
      lastMessageTime: Date.now(),
    } : c));

    if (!await sendPrivateConversationMessage(activeConv, newMsg)) {
      throw new Error('Message was not sent. Check your connection and try again.');
    }
  };

  const sendMediaMessage = async (media: {
    type: 'image' | 'video' | 'document';
    url: string;
    caption?: string;
    fileName?: string;
    fileSize?: string;
  }) => {
    const activeConv = conversations.find(c => c.id === activeConversationId);
    if (!activeConv) throw new Error('Choose a conversation before attaching a file.');
    const channel = await privateConversationChannel(activeConv, currentUser.id);
    const extension = media.type === 'image' ? 'jpg' : media.type === 'video' ? 'webm' : 'pdf';
    const mediaUrl = await durableChatMedia(channel.id, media.url, media.fileName || `attachment.${extension}`);

    const newMsg: ChatMessage = {
      id: `msg_media_${Date.now()}`,
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderAvatar: currentUser.avatar,
      senderLang: myLanguage,
      text: media.caption || media.fileName || (media.type === 'document' ? 'Document' : media.type === 'video' ? 'Video' : 'Photo'),
      mediaType: media.type,
      mediaUrl,
      mediaCaption: media.caption,
      mediaFileName: media.fileName,
      mediaFileSize: media.fileSize,
      timestamp: Date.now(),
      status: 'sending',
      replyTo: replyingToMessage ? {
        id: replyingToMessage.id,
        senderName: replyingToMessage.senderName,
        text: replyingToMessage.text,
      } : undefined,
    };

    setReplyingToMessage(null);

    setMessages(prev => ({
      ...prev,
      [activeConversationId]: [...(prev[activeConversationId] || []), newMsg],
    }));

    setConversations(prev => prev.map(c => c.id === activeConversationId ? {
      ...c,
      lastMessage: `[${media.type.toUpperCase()}] ${media.caption || media.fileName || 'Media attached'}`,
      lastMessageTime: Date.now(),
    } : c));

    if (!await sendPrivateConversationMessage(activeConv, newMsg)) {
      throw new Error('Attachment uploaded, but the message was not sent. Please retry.');
    }
  };

  const deleteMessage = useCallback((conversationId: string, messageId: string) => {
    setMessages(prev => ({
      ...prev,
      [conversationId]: (prev[conversationId] || []).filter(m => m.id !== messageId),
    }));
  }, []);

  const reactToMessage = useCallback((conversationId: string, messageId: string, emoji: string) => {
    setMessages(prev => {
      const convMsgs = prev[conversationId] || [];
      const updated = convMsgs.map(msg => {
        if (msg.id !== messageId) return msg;
        const currentReactions = msg.reactions || [];
        const existingIdx = currentReactions.findIndex(r => r.emoji === emoji);
        let nextReactions = [...currentReactions];
        if (existingIdx >= 0) {
          const rx = nextReactions[existingIdx];
          const hasUser = rx.users.includes(currentUser.id);
          if (hasUser) {
            const newUsers = rx.users.filter(u => u !== currentUser.id);
            if (newUsers.length === 0) {
              nextReactions.splice(existingIdx, 1);
            } else {
              nextReactions[existingIdx] = { ...rx, count: newUsers.length, users: newUsers };
            }
          } else {
            nextReactions[existingIdx] = { ...rx, count: rx.count + 1, users: [...rx.users, currentUser.id] };
          }
        } else {
          nextReactions.push({ emoji, count: 1, users: [currentUser.id] });
        }
        return { ...msg, reactions: nextReactions };
      });
      return { ...prev, [conversationId]: updated };
    });
  }, [currentUser.id]);

  const forwardMessage = useCallback(async (message: ChatMessage, targetConvIds: string[]) => {
    for (const convId of targetConvIds) {
      const fwdMsg: ChatMessage = {
        ...message,
        id: `msg_fwd_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
        senderId: currentUser.id,
        senderName: currentUser.name,
        senderAvatar: currentUser.avatar,
        senderLang: myLanguage,
        timestamp: Date.now(),
        status: 'sending',
      };

      setMessages(prev => ({
        ...prev,
        [convId]: [...(prev[convId] || []), fwdMsg],
      }));

      setConversations(prev => prev.map(c => c.id === convId ? {
        ...c,
        lastMessage: fwdMsg.text || 'Forwarded message',
        lastMessageTime: Date.now(),
      } : c));

      const conversation = conversations.find(c => c.id === convId);
      if (conversation) await sendPrivateConversationMessage(conversation, fwdMsg);
    }
  }, [currentUser, myLanguage, conversations, sendPrivateConversationMessage]);

  const pinConversation = useCallback((convId: string) => {
    setConversations(prev => prev.map(c => c.id === convId ? { ...c, isPinned: !c.isPinned } : c));
  }, []);

  const archiveConversation = useCallback((convId: string) => {
    setConversations(prev => prev.map(c => c.id === convId ? { ...c, isArchived: !c.isArchived } : c));
  }, []);

  const muteConversation = useCallback((convId: string) => {
    setConversations(prev => prev.map(c => c.id === convId ? { ...c, isMuted: !c.isMuted } : c));
  }, []);

  const createGroup = useCallback(async (
    title: string,
    description: string,
    participantIds: string[],
    avatar?: string
  ): Promise<Conversation> => {
    const selectedParticipants = contacts
      .filter(c => participantIds.includes(c.id) || participantIds.includes(c.nvId))
      .map(c => ({
        id: c.id,
        name: c.name,
        avatar: c.avatar,
        nvId: c.nvId,
        myLanguage: 'en' as SupportedLanguageCode,
        isOnline: true,
        role: 'user' as const,
      }));

    const newGroup: Conversation = {
      id: `conv_grp_${Date.now()}`,
      isGroup: true,
      title,
      groupDescription: description,
      avatar: avatar || 'https://images.unsplash.com/photo-1522071820081-009f0129c71c?w=150&auto=format&fit=crop&q=80',
      participants: [currentUser, ...selectedParticipants],
      groupAdmins: [currentUser.id],
      groupCreatedBy: currentUser.id,
      lastMessage: `Group created: "${title}"`,
      lastMessageTime: Date.now(),
      unreadCount: 0,
    };

    setConversations(prev => [newGroup, ...prev]);
    setActiveConversationId(newGroup.id);
    setActiveTab('chat');
    return newGroup;
  }, [contacts, currentUser]);

  const updateGroup = useCallback((convId: string, updates: { title?: string; description?: string }) => {
    const conversation = conversationsRef.current.find(c => c.id === convId);
    if (!conversation) return;
    const updated = {
      ...conversation,
      ...(updates.title ? { title: updates.title } : {}),
      ...(updates.description !== undefined ? { groupDescription: updates.description } : {}),
    };
    const actorId = currentAccountIdRef.current;
    privateConversationChannel(updated, actorId).then(channel => {
      if (currentAccountIdRef.current !== actorId) return;
      setConversations(prev => prev.map(c => c.id === convId ? linkedPrivateConversation(updated, channel) : c));
    }).catch(() => window.alert('Group changes were not saved. Check your connection and channel permissions.'));
  }, []);

  const addMembersToGroup = useCallback((convId: string, participantIds: string[]) => {
    const newMembers = contacts
      .filter(c => participantIds.includes(c.id) || participantIds.includes(c.nvId))
      .map(c => ({
        id: c.id,
        name: c.name,
        avatar: c.avatar,
        nvId: c.nvId,
        myLanguage: 'en' as SupportedLanguageCode,
        isOnline: true,
        role: 'user' as const,
      }));

    const conversation = conversationsRef.current.find(c => c.id === convId);
    if (!conversation) return;
    const existingIds = conversation.participants.map(p => p.id);
    const updated = { ...conversation, participants: [...conversation.participants, ...newMembers.filter(m => !existingIds.includes(m.id))] };
    const actorId = currentAccountIdRef.current;
    privateConversationChannel(updated, actorId).then(channel => {
      if (currentAccountIdRef.current !== actorId) return;
      setConversations(prev => prev.map(c => c.id === convId ? linkedPrivateConversation(updated, channel) : c));
    }).catch(() => window.alert('Participants were not added. Only channel administrators can add registered accounts.'));
  }, [contacts]);

  const removeMemberFromGroup = useCallback((convId: string, participantId: string) => {
    const conversation = conversationsRef.current.find(c => c.id === convId);
    if (!conversation) return;
    const actorId = currentAccountIdRef.current;
    const remove = async () => {
      const channel = await privateConversationChannel(conversation, actorId);
      const selected = conversation.participants.find(p => p.id === participantId);
      const target = channel.members.find(m => m.userId === participantId || (selected?.nvId && m.nvId === selected.nvId));
      if (!target) throw new Error('Participant could not be verified.');
      await streamClient.removeChannelMember(channel.id, target.userId);
      if (currentAccountIdRef.current !== actorId) return;
      if (target.userId === actorId) {
        setConversations(prev => prev.filter(c => c.id !== convId));
        if (activeConversationIdRef.current === convId) setActiveConversationId('');
      } else {
        const linked = linkedPrivateConversation(conversation, channel);
        setConversations(prev => prev.map(c => c.id === convId ? {
          ...linked, participants: linked.participants.filter(p => p.id !== target.userId),
          groupAdmins: (linked.groupAdmins || []).filter(id => id !== target.userId),
        } : c));
      }
    };
    remove().catch(() => window.alert('Participant removal was not confirmed. Your local group has not been changed.'));
  }, []);

  const changeGroupModerator = useCallback((convId: string, participantId: string, action: 'promote' | 'demote') => {
    const conversation = conversationsRef.current.find(c => c.id === convId);
    if (!conversation) return;
    const actorId = currentAccountIdRef.current;
    const change = async () => {
      const channel = await privateConversationChannel(conversation, actorId);
      const selected = conversation.participants.find(p => p.id === participantId);
      const target = channel.members.find(m => m.userId === participantId || (selected?.nvId && m.nvId === selected.nvId));
      if (!target) throw new Error('Participant could not be verified.');
      const updated = await streamClient.moderateChannelMember(channel.id, target.userId, action);
      if (currentAccountIdRef.current !== actorId) return;
      setConversations(prev => prev.map(c => c.id === convId ? linkedPrivateConversation(c, updated) : c));
    };
    change().catch(() => window.alert('Moderator changes were not confirmed. Only the channel creator can change moderator roles.'));
  }, []);

  const promoteGroupAdmin = useCallback((convId: string, participantId: string) => {
    changeGroupModerator(convId, participantId, 'promote');
  }, [changeGroupModerator]);

  const dismissGroupAdmin = useCallback((convId: string, participantId: string) => {
    changeGroupModerator(convId, participantId, 'demote');
  }, [changeGroupModerator]);

  const prepareVoiceNoteOriginal = async (audioBlobUrl: string): Promise<string> => {
    const conversation = conversations.find(c => c.id === activeConversationId);
    if (!conversation) throw new Error('Choose a conversation before uploading a recording.');
    const channel = await privateConversationChannel(conversation, currentUser.id);
    return durableChatMedia(channel.id, audioBlobUrl, 'voice-note.webm');
  };

  const sendVoiceNote = async (
    duration: number,
    transcript: string,
    audioBlobUrl?: string,
    isLangpretation?: boolean,
    translatedAudioUrl?: string,
    translatedTranscriptParam?: string,
    targetLangParam?: string,
    sourceLangParam?: string
  ) => {
    const activeConv = conversations.find(c => c.id === activeConversationId);
    if (!activeConv) throw new Error('Choose a conversation before sending a voice note.');
    if (!audioBlobUrl) throw new Error('No microphone recording is available to send.');
    const channel = await privateConversationChannel(activeConv, currentUser.id);
    const [durableOriginal, durableTranslated] = await Promise.all([
      durableChatMedia(channel.id, audioBlobUrl, 'voice-note.webm'),
      translatedAudioUrl
        ? durableChatMedia(channel.id, translatedAudioUrl, 'translated-voice-note.wav') : undefined,
    ]);

    const otherParticipant = activeConv.participants.find(p => p.id !== currentUser.id);
    const resolvedTargetLang = targetLangParam || (otherParticipant ? otherParticipant.myLanguage : 'en');
    const shouldLangpretate = isLangpretation !== undefined ? isLangpretation : globalLangpretationEnabled;

    let finalTranslatedTranscript = translatedTranscriptParam || transcript;
    let finalTranslatedAudioUrl = durableTranslated;
    let voiceNoteProvider = 'direct-passthrough';

    if (shouldLangpretate) {
      if (!translatedTranscriptParam?.trim() || !translatedAudioUrl) {
        throw new Error('The server voice-note pipeline must complete before sending a translated recording.');
      }
      voiceNoteProvider = 'server-voice-note-pipeline';
      // Processing already persisted usage. Refresh the display, never debit again.
      refreshBilling().catch(() => console.warn('Unable to refresh the voice-note usage display.'));
    }

    const voiceNoteData: VoiceNoteData = {
      id: `vn_${Date.now()}`,
      duration,
      audioBlobUrl: durableOriginal,
      translatedAudioUrl: shouldLangpretate ? finalTranslatedAudioUrl : undefined,
      waveform: [],
      transcript,
      translatedTranscript: shouldLangpretate ? finalTranslatedTranscript : undefined,
      hasLangpretation: shouldLangpretate,
      sourceLang: sourceLangParam || speakingLanguage || myLanguage,
      targetLang: resolvedTargetLang,
      provider: voiceNoteProvider,
    };

    const newMsg: ChatMessage = {
      id: `msg_vn_${Date.now()}`,
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderAvatar: currentUser.avatar,
      senderLang: sourceLangParam || speakingLanguage || myLanguage,
      text: shouldLangpretate
        ? `🌐 Langpretation Voice Note (${duration}s)`
        : `🎤 Voice note (${duration}s)`,
      timestamp: Date.now(),
      isVoiceNote: true,
      voiceNote: voiceNoteData,
      status: 'sending',
    };

    setMessages(prev => ({
      ...prev,
      [activeConversationId]: [...(prev[activeConversationId] || []), newMsg],
    }));

    setConversations(prev => prev.map(c => c.id === activeConversationId ? {
      ...c,
      lastMessage: shouldLangpretate
        ? `🌐 Langpretation Voice Note (${duration}s)`
        : `🎤 Voice note (${duration}s)`,
      lastMessageTime: Date.now(),
    } : c));

    if (!await sendPrivateConversationMessage(activeConv, newMsg)) throw new Error('Voice note was not sent. Please retry.');
  };

  // Start direct chat with a participant
  const startDirectChatWithUser = (participant: Participant): string => {
    const cleanOtherNv = participant.nvId ? normalizeNanivioNumber(participant.nvId) : '';
    const cleanMyNv = currentUser.nvId ? normalizeNanivioNumber(currentUser.nvId) : '';
    const isSelf = (participant.id && participant.id === currentUser.id) || (cleanOtherNv && cleanMyNv && cleanOtherNv === cleanMyNv);

    if (isSelf) {
      const selfConvId = `conv_self_${currentUser.id}`;
      const existingSelf = conversations.find(c => c.id === selfConvId);
      if (existingSelf) {
        setActiveConversationId(existingSelf.id);
        setActiveTab('chat');
        return existingSelf.id;
      }
      const selfConv: Conversation = {
        id: selfConvId,
        isGroup: false,
        title: `${currentUser.name} (You / Personal Notes)`,
        avatar: currentUser.avatar || '',
        participants: [currentUser],
        lastMessage: 'Personal notes and saved messages',
        lastMessageTime: Date.now(),
        unreadCount: 0,
      };
      setConversations(prev => [selfConv, ...prev]);
      setMessages(prev => ({
        ...prev,
        [selfConvId]: []
      }));
      setActiveConversationId(selfConvId);
      setActiveTab('chat');
      return selfConvId;
    }

    const existing = conversations.find(
      c => !c.isGroup && c.participants.some(p => 
        (p.id && participant.id && p.id === participant.id) ||
        (p.nvId && cleanOtherNv && normalizeNanivioNumber(p.nvId) === cleanOtherNv)
      )
    );
    if (existing) {
      setActiveConversationId(existing.id);
      setActiveTab('chat');
      return existing.id;
    }

    const newConvId = `conv_${participant.id || 'direct'}_${Date.now()}`;
    const newConv: Conversation = {
      id: newConvId,
      isGroup: false,
      title: participant.name,
      avatar: participant.avatar || '',
      participants: [currentUser, participant],
      lastMessage: 'Conversation started',
      lastMessageTime: Date.now(),
      unreadCount: 0,
    };

    setConversations(prev => [newConv, ...prev]);
    setMessages(prev => ({
      ...prev,
      [newConvId]: []
    }));
    setActiveConversationId(newConvId);
    setActiveTab('chat');
    return newConvId;
  };

  // Start direct chat by NV User ID lookup
  const startDirectChatByNvId = async (nvId: string): Promise<{ success: boolean; conversationId?: string; error?: string }> => {
    try {
      const user = await lookupNanivioUser(nvId);
      if (!user) {
        return { success: false, error: 'The Nanivio number entered does not exist or is not registered in the directory.' };
      }
      const convId = startDirectChatWithUser(user);
      return { success: true, conversationId: convId };
    } catch (err) {
      console.error('Error starting direct chat by NV ID:', err);
      return { success: false, error: 'Failed to lookup Nanivio number.' };
    }
  };

  // Contacts Management with Live Backend Synchronization
  const addContact = async (contactData: Omit<SavedContact, 'id' | 'createdAt'>): Promise<SavedContact> => {
    const token=authClient.getToken();
    const response=await fetch('/api/contacts/save',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify(contactData)});
    const data=await response.json().catch(()=>({}));
    if(!response.ok||!data.contact) throw new Error(data.error||'Unable to save contact.');
    setContacts(prev=>[data.contact,...prev.filter(c=>c.id!==data.contact.id)]);
    return data.contact;
  };

  const updateContact = (id: string, updates: Partial<SavedContact>) => {
    setContacts(prev => prev.map(c => c.id === id ? { ...c, ...updates } : c));
    try {
      fetch(`/api/contacts/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...(authClient.getToken()?{Authorization:`Bearer ${authClient.getToken()}`}:{}) },
        body: JSON.stringify(updates),
      }).catch(() => {});
    } catch (_) {}
  };

  const deleteContact = (id: string) => {
    setContacts(prev => prev.filter(c => c.id !== id));
    try {
      fetch(`/api/contacts/${id}`, {
        method: 'DELETE',
        headers: authClient.getToken()?{Authorization:`Bearer ${authClient.getToken()}`}:{},
      }).catch(() => {});
    } catch (_) {}
  };

  const toggleFavoriteContact = (id: string) => { const contact=contacts.find(c=>c.id===id); if(!contact)return; const updates={isFavorite:!contact.isFavorite}; setContacts(prev=>prev.map(c=>c.id===id?{...c,...updates}:c)); fetch(`/api/contacts/${id}`,{method:'PUT',headers:{'Content-Type':'application/json',...(authClient.getToken()?{Authorization:`Bearer ${authClient.getToken()}`}:{})},body:JSON.stringify(updates)}).catch(()=>{}); };

  // -------------------------------------------------------------
  // FINTECH & BILLING
  // -------------------------------------------------------------
  const changePlan = (tier: PlanTier) => {
    const found = USER_PLANS.find(p => p.tier === tier);
    if (found) {
      if (tier === 'free') {
        setIsSubscribed(false);
        setIsFreeTrialActive(false);
        try {
          localStorage.setItem('nanivio_is_subscribed', 'false');
          localStorage.setItem('nanivio_is_free_trial', 'false');
          localStorage.setItem('nanivio_current_plan_rem', '0');
          localStorage.setItem('nanivio_current_plan_quota', '0');
        } catch (_) {}
        setCurrentPlan({
          ...found,
          name: 'Unsubscribed',
          langpretationMinutesQuota: 0,
          langpretationMinutesRemaining: 0,
        });
      } else {
        setIsSubscribed(true);
        setIsFreeTrialActive(false);
        try {
          localStorage.setItem('nanivio_is_subscribed', 'true');
          localStorage.setItem('nanivio_is_free_trial', 'false');
          localStorage.setItem('nanivio_current_plan_rem', String(found.langpretationMinutesRemaining));
          localStorage.setItem('nanivio_current_plan_quota', String(found.langpretationMinutesQuota));
        } catch (_) {}
        setCurrentPlan(found);
      }
      confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
    }
  };

  const sendMoney = async (recipientName: string, amount: number, currency: 'GHS' | 'USD', channel: string, note?: string): Promise<boolean> => {
    const wallet = wallets.find(w => w.currency === currency);
    if (!wallet || wallet.amount < amount) {
      alert(`Insufficient ${currency} balance. Please deposit funds into your Nanivio wallet.`);
      return false;
    }

    const fee = amount * (adminPricing.fintechTransferFeePercent / 100);
    const totalDeduction = amount + fee;

    setWallets(prev => prev.map(w => w.currency === currency ? { ...w, amount: Math.max(0, w.amount - totalDeduction) } : w));

    const newTx: FinancialTransaction = {
      id: `tx_${Date.now()}`,
      type: 'transfer_sent',
      title: `Transfer to ${recipientName}`,
      description: note || `Cross-border transfer via ${channel}`,
      amount,
      currency,
      fee,
      status: 'completed',
      timestamp: Date.now(),
      recipient: recipientName,
      channel: channel as any,
    };

    setTransactions(prev => [newTx, ...prev]);
    confetti({ particleCount: 100, spread: 80, origin: { y: 0.5 } });
    return true;
  };

  const buyLangpretationBundle = async (minutes: number, costGHS: number) => {
    const ghsWallet = wallets.find(w => w.currency === 'GHS');
    if (!ghsWallet || ghsWallet.amount < costGHS) {
      alert('Insufficient GH₵ balance to purchase Langpretation minute bundle.');
      return;
    }

    setWallets(prev => prev.map(w => w.currency === 'GHS' ? { ...w, amount: w.amount - costGHS } : w));
    setCurrentPlan(prev => ({
      ...prev,
      langpretationMinutesRemaining: prev.langpretationMinutesRemaining + minutes,
    }));

    setTransactions(prev => [
      {
        id: `tx_${Date.now()}`,
        type: 'langpretation_bundle',
        title: `+${minutes} Langpretation Minutes`,
        description: `Top-up bundle added to your Nanivio quota`,
        amount: costGHS,
        currency: 'GHS',
        fee: 0,
        status: 'completed',
        timestamp: Date.now(),
        channel: 'Nanivio Wallet',
      },
      ...prev
    ]);

    confetti({ particleCount: 70, spread: 60, origin: { y: 0.6 } });
  };

  const depositViaGateway = async (
    gateway: 'mobileMoney' | 'cardPayment' | 'payPal' | 'googlePay' | 'applePay' | 'bankPayment',
    amount: number,
    currency: string,
    details?: any
  ): Promise<{ success: boolean; referenceId: string; message: string }> => {
    const refId = `REF-DEP-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
    const gatewayConfig = adminPaymentGateways[gateway];
    
    if (!gatewayConfig?.enabled) {
      return {
        success: false,
        referenceId: refId,
        message: `${gateway} is currently disabled by system administrator.`,
      };
    }

    const fee = amount * ((gatewayConfig.feePercent || 0) / 100);
    const netAmount = amount;

    // Credit the target currency wallet
    setWallets((prev) =>
      prev.map((w) =>
        w.currency === currency
          ? { ...w, amount: +(w.amount + netAmount).toFixed(2) }
          : w
      )
    );

    const channelNames: Record<string, string> = {
      mobileMoney: details?.network ? `${details.network} MoMo` : 'MTN Mobile Money',
      cardPayment: details?.brand ? `${details.brand} Card` : 'Visa / Mastercard',
      payPal: 'PayPal Express',
      googlePay: 'Google Pay',
      applePay: 'Apple Pay',
      bankPayment: 'Direct Bank Wire',
    };

    const newTx: FinancialTransaction = {
      id: `tx_${Date.now()}`,
      type: 'deposit',
      title: `Deposit via ${channelNames[gateway] || gateway}`,
      description: `Funding of ${currency} ${amount.toFixed(2)} [Ref: ${refId}]`,
      amount,
      currency,
      fee,
      status: 'completed',
      timestamp: Date.now(),
      channel: (channelNames[gateway] || 'Nanivio Wallet') as any,
    };

    setTransactions((prev) => [newTx, ...prev]);
    confetti({ particleCount: 90, spread: 75, origin: { y: 0.5 } });

    return {
      success: true,
      referenceId: refId,
      message: `Deposit of ${currency} ${amount.toFixed(2)} completed successfully via ${channelNames[gateway] || gateway}.`,
    };
  };

  const transferP2PByNvId = async (
    recipientNvId: string,
    amount: number,
    currency: string,
    note?: string
  ): Promise<{ success: boolean; recipientName?: string; referenceId?: string; error?: string }> => {
    const refId = `REF-P2P-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
    const wallet = wallets.find((w) => w.currency === currency);
    
    if (!wallet || wallet.amount < amount) {
      return {
        success: false,
        error: `Insufficient ${currency} balance. Current balance is ${wallet ? wallet.symbol + wallet.amount.toFixed(2) : 0}.`,
      };
    }

    const recipient = await lookupNanivioUser(recipientNvId);
    const recipientName = recipient ? recipient.name : `Nanivio User (${recipientNvId})`;

    // Deduct from sender wallet (0% fee for Nanivio ID to ID)
    setWallets((prev) =>
      prev.map((w) =>
        w.currency === currency
          ? { ...w, amount: Math.max(0, +(w.amount - amount).toFixed(2)) }
          : w
      )
    );

    const newTx: FinancialTransaction = {
      id: `tx_${Date.now()}`,
      type: 'transfer_sent',
      title: `Transfer to ${recipientName}`,
      description: note || `Instant P2P Transfer to Nanivio ID ${recipientNvId} [Ref: ${refId}]`,
      amount,
      currency,
      fee: 0,
      status: 'completed',
      timestamp: Date.now(),
      recipient: recipientName,
      channel: 'Nanivio Wallet',
    };

    setTransactions((prev) => [newTx, ...prev]);
    confetti({ particleCount: 90, spread: 70, origin: { y: 0.5 } });

    return {
      success: true,
      recipientName,
      referenceId: refId,
    };
  };

  const subscribeWithGateway = async (
    planTier: PlanTier,
    gateway: 'mobileMoney' | 'cardPayment' | 'payPal' | 'googlePay' | 'applePay' | 'bankPayment',
    cycle: 'MONTHLY' | 'ANNUAL',
    details?: any
  ): Promise<{ success: boolean; referenceId: string; message: string }> => {
    const refId = `SUB-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
    const targetPlan = USER_PLANS.find((p) => p.tier === planTier) || USER_PLANS[1];

    setIsSubscribed(true);
    setIsFreeTrialActive(false);
    try {
      localStorage.setItem('nanivio_is_subscribed', 'true');
      localStorage.setItem('nanivio_is_free_trial', 'false');
      localStorage.setItem('nanivio_current_plan_rem', String(targetPlan.langpretationMinutesRemaining));
      localStorage.setItem('nanivio_current_plan_quota', String(targetPlan.langpretationMinutesQuota));
    } catch (_) {}

    setCurrentPlan(targetPlan);

    const channelNames: Record<string, string> = {
      mobileMoney: details?.network ? `${details.network} MoMo` : 'MTN Mobile Money',
      cardPayment: details?.brand ? `${details.brand} Card` : 'Visa / Mastercard',
      payPal: 'PayPal Express',
      googlePay: 'Google Pay',
      applePay: 'Apple Pay',
      bankPayment: 'Direct Bank Wire',
    };

    const newTx: FinancialTransaction = {
      id: `tx_${Date.now()}`,
      type: 'subscription',
      title: `${targetPlan.name} Subscription (${cycle})`,
      description: `Activated via ${channelNames[gateway] || gateway} [Ref: ${refId}]`,
      amount: cycle === 'ANNUAL' ? targetPlan.monthlyPriceGHS * 10 : targetPlan.monthlyPriceGHS,
      currency: 'GHS',
      fee: 0,
      status: 'completed',
      timestamp: Date.now(),
      channel: (channelNames[gateway] || 'Nanivio Wallet') as any,
    };

    setTransactions((prev) => [newTx, ...prev]);
    confetti({ particleCount: 110, spread: 85, origin: { y: 0.5 } });

    return {
      success: true,
      referenceId: refId,
      message: `Upgraded to ${targetPlan.name} successfully via ${channelNames[gateway] || gateway}!`,
    };
  };

  const topUpMinutesWithGateway = async (
    minutes: number,
    cost: number,
    currency: string,
    gateway: 'mobileMoney' | 'cardPayment' | 'payPal' | 'googlePay' | 'applePay' | 'bankPayment',
    details?: any
  ): Promise<{ success: boolean; referenceId: string; message: string }> => {
    const refId = `TOPUP-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
    
    setCurrentPlan((prev) => ({
      ...prev,
      langpretationMinutesRemaining: prev.langpretationMinutesRemaining + minutes,
    }));

    const channelNames: Record<string, string> = {
      mobileMoney: details?.network ? `${details.network} MoMo` : 'MTN Mobile Money',
      cardPayment: details?.brand ? `${details.brand} Card` : 'Visa / Mastercard',
      payPal: 'PayPal Express',
      googlePay: 'Google Pay',
      applePay: 'Apple Pay',
      bankPayment: 'Direct Bank Wire',
    };

    const newTx: FinancialTransaction = {
      id: `tx_${Date.now()}`,
      type: 'langpretation_bundle',
      title: `+${minutes} Langpretation Minutes`,
      description: `Purchased via ${channelNames[gateway] || gateway} [Ref: ${refId}]`,
      amount: cost,
      currency,
      fee: 0,
      status: 'completed',
      timestamp: Date.now(),
      channel: (channelNames[gateway] || 'Nanivio Wallet') as any,
    };

    setTransactions((prev) => [newTx, ...prev]);
    confetti({ particleCount: 80, spread: 65, origin: { y: 0.6 } });

    return {
      success: true,
      referenceId: refId,
      message: `+${minutes} Langpretation Minutes credited to your account.`,
    };
  };

  // Assemble full cross-view contextual memory snapshot for Malvi
  const getMalviMemorySnapshot = useCallback((): MalviContextMemory => {
    return buildMalviContextMemory({
      wallets,
      transactions,
      currentPlan,
      conversations: accountChats.conversations,
      activeConversationId,
      messages: accountChats.messages,
      activeCall,
      experts,
      currentUser,
      myLanguage,
      activeTab,
    });
  }, [
    wallets,
    transactions,
    currentPlan,
    conversations,
    activeConversationId,
    messages,
    activeCall,
    experts,
    currentUser,
    myLanguage,
    activeTab,
  ]);

  useEffect(() => {
    const emitResult = (ok: boolean, message: string) => {
      window.dispatchEvent(new CustomEvent('nanivio:voice-action-result', { detail: { ok, message } }));
    };
    const resolveParticipant = async (
      recipient: string,
      nvId?: string,
    ): Promise<{ participant: Participant | null; error?: string }> => {
      const cleanNv = nvId ? normalizeNanivioNumber(nvId) : '';
      if (cleanNv) {
        const byNv = contacts.find((c) => c.nvId && normalizeNanivioNumber(c.nvId) === cleanNv);
        if (byNv) return { participant: byNv };
        const looked = await lookupNanivioUser(cleanNv).catch(() => null);
        if (looked) return { participant: looked };
        return { participant: null, error: `No Nanivio account matched NV ${cleanNv}.` };
      }
      const needle = recipient.trim().toLowerCase();
      if (!needle) return { participant: null, error: 'No recipient was specified.' };
      const exactMatches = contacts.filter((c) => c.name.trim().toLowerCase() === needle);
      if (exactMatches.length === 1) return { participant: exactMatches[0] };
      if (exactMatches.length > 1) {
        return { participant: null, error: `Multiple contacts match "${recipient}". Please specify their NV-ID.` };
      }
      const partialMatches = contacts.filter((c) => c.name.trim().toLowerCase().includes(needle));
      if (partialMatches.length === 1) return { participant: partialMatches[0] };
      if (partialMatches.length > 1) {
        return { participant: null, error: `Multiple contacts match "${recipient}". Please specify their NV-ID.` };
      }
      return { participant: null, error: `Could not find "${recipient}". Select or add them in Contacts.` };
    };
    const handleVoiceAction = (event: Event) => {
      const action = (event as CustomEvent<{
        kind?: string;
        recipient?: string;
        nvId?: string;
        callType?: 'audio' | 'video';
        enableLangpretation?: boolean;
        targetLanguage?: string;
        message?: string;
      }>).detail;
      if (!action || typeof action !== 'object') return;
      void (async () => {
        if (action.kind === 'call') {
          const requestedType = action.callType === 'video' ? 'video' : 'audio';
          if (featureSettingsStatus !== 'ready') {
            emitResult(
              false,
              featureSettingsStatus === 'loading'
                ? 'Calling settings are still loading. Please try again in a moment.'
                : 'Calling settings could not be loaded. Please check your connection and try again.',
            );
            return;
          }
          if (requestedType === 'audio' && adminFeatures.audioCallsEnabled === false) {
            emitResult(false, 'Audio calling is currently turned OFF by system administration.');
            return;
          }
          if (requestedType === 'video' && adminFeatures.videoCallsEnabled === false) {
            emitResult(false, 'Video calling is currently turned OFF by system administration.');
            return;
          }
          const { participant: target, error } = await resolveParticipant(action.recipient || '', action.nvId);
          if (!target) {
            setActiveTab('contacts');
            emitResult(false, error || 'Contact not found.');
            return;
          }
          start1on1Call(target, requestedType);
          window.dispatchEvent(new CustomEvent('nanivio:malvi-close'));
          const langNote = action.enableLangpretation
            ? ' Tap Langpretation once connected to confirm translation.'
            : '';
          emitResult(true, `Starting ${requestedType} call with ${target.name}.${langNote}`);
          return;
        }
        if (action.kind === 'chat') {
          const text = (action.message || '').trim();
          if (!text) {
            emitResult(false, 'No message text was provided.');
            return;
          }
          const { participant: target, error } = await resolveParticipant(action.recipient || '', action.nvId);
          if (!target) {
            setActiveTab('chat');
            emitResult(false, error || 'Contact not found.');
            return;
          }
          const convId = startDirectChatWithUser(target);
          if (!convId) {
            emitResult(false, 'Could not open a direct chat with this contact.');
            return;
          }
          setActiveConversationId(convId);
          setActiveTab('chat');
          await sendMessage(text, convId, target, {
            skipReplyQuote: true,
            targetLanguageOverride: action.targetLanguage,
          });
          emitResult(true, `Sent message to ${target.name}.`);
        }
      })().catch(() => {
        emitResult(false, 'Could not complete the voice action. Please try manually.');
      });
    };
    window.addEventListener('nanivio:voice-action', handleVoiceAction);
    return () => window.removeEventListener('nanivio:voice-action', handleVoiceAction);
  });

  return (
    <NanivioContext.Provider
      value={{
        // Authentication & Identity
        authUser,
        isAuthenticated,
        isAdmin,
        isAuthModalOpen,
        setIsAuthModalOpen,
        authMode,
        setAuthMode,
        signIn,
        acceptSocialSignIn,
        signUpPersonal,
        signUpExpert,
        signUpBusiness,
        signUpDriver,
        signOut,
        updateUserProfile,
        quickSwitchDemoUser,
        signInWithAdminToken,

        // Admin Management Queues
        adminUsersList,
        adminExpertsList,
        adminBusinessesList,
        adminDriversList,
        adminAuditLogs,
        fetchAdminUsers,
        searchDossierByNvId,
        updateUserStatus,
        adminGrantUserSubscriptionOrMinutes,
        fetchAdminExperts,
        reviewExpert,
        toggleExpertFeatured,
        fetchAdminBusinesses,
        reviewBusiness,
        fetchAdminDrivers,
        reviewDriver,
        fetchAdminAuditLogs,

        // Navigation & User
        activeTab,
        setActiveTab,
        currentUser,
        inCallNotice,
        dismissInCallNotice,
        appLanguage,
        setAppLanguage,
        speakingLanguage,
        setSpeakingLanguage,
        translationLanguage,
        setTranslationLanguage,
        myLanguage,
        setMyLanguage,
        globalLangpretationEnabled,
        setGlobalLangpretationEnabled,
        getMalviMemorySnapshot,
        
        activeCall,
        incomingCall,
        onlineUsers,
        agoraStats,
        callLogs,
        clearCallLogs,
        clearMissedCallLogs,
        start1on1Call,
        startGroupCall,
        forceConnectCall,
        acceptIncomingCall,
        declineIncomingCall,
        endCall,
        toggleCallLangpretation,
        callTranslationRequest,
        respondToCallTranslationRequest,
        callBillingNotice,
        dismissCallBillingNotice:()=>setCallBillingNotice(null),
        toggleCallMute,
        toggleCallVideo,
        processLiveSpeechUtterance,

        streamState,
        chatSyncError,
        conversations: accountChats.conversations,
        activeConversationId,
        setActiveConversationId,
        messages: accountChats.messages,
        chatNotificationToast,
        dismissChatNotificationToast,
        sendMessage,
        prepareVoiceNoteOriginal,
        sendVoiceNote,
        sendMediaMessage,
        deleteMessage,
        reactToMessage,
        forwardMessage,
        replyingToMessage,
        setReplyingToMessage,
        pinConversation,
        archiveConversation,
        muteConversation,
        createGroup,
        updateGroup,
        addMembersToGroup,
        removeMemberFromGroup,
        promoteGroupAdmin,
        dismissGroupAdmin,
        startDirectChatWithUser,
        startDirectChatByNvId,

        userSettings,
        updateUserSettings,
        settingsSaveStatus,
        userSecuritySessions,
        terminateOtherSessions,
        deactivateAccount,
        blockUser,
        unblockUser,
        restrictUser,
        unrestrictUser,
        submitSafetyReport,

        isSettingsModalOpen,
        setIsSettingsModalOpen,
        settingsActiveTab,
        setSettingsActiveTab,
        isEditProfileModalOpen,
        setIsEditProfileModalOpen,

        contacts,
        addContact,
        updateContact,
        deleteContact,
        toggleFavoriteContact,

        experts,
        ads,
        selectedExpert,
        setSelectedExpert,
        isLiveAdsCollapsed,
        toggleLiveAdsCollapse,

        wallets,
        transactions,
        currentPlan,
        changePlan,
        sendMoney,
        buyLangpretationBundle,
        depositViaGateway,
        transferP2PByNvId,
        subscribeWithGateway,
        topUpMinutesWithGateway,

        billingSummary,
        billingSyncError,
        billingPlans,
        userInvoices,
        userDisputes,
        activeUsageSession,
        emergencyControls,
        refreshBilling,
        previewBillingCharge,
        startBillingSession,
        updateBillingMeter,
        completeBillingSession,
        redeemBillingVoucher,
        createBillingDispute,
        upgradeSubscriptionPlan,

        adminFeatures,
        adminPricing,
        adminPaymentGateways,
        updateAdminFeature,
        updateAdminPricing,
        updatePaymentGatewayDetails,
        adminAdjustUserMinutes,
        adminAdjustUserQuota,

        isSubscribed,
        isFreeTrialActive,
        freeTrialMinutesRemaining,
        usedLangpretationMinutes,
        startFreeTrial,
        adminSetMeterDigits,
        adminSetSubscriptionStatus,

        // Communication Minutes, Malvi Subscriptions & Production Meter
        communicationMinutePackages,
        malviPlans,
        malviSubscription,
        langpretationMeter,
        isMalviHubOpen,
        setIsMalviHubOpen,
        isMinutesModalOpen,
        setIsMinutesModalOpen,
        purchaseCommunicationMinutes,
        subscribeMalviPlan,
        recordLangpretationUsage,
        recordMalviVideoUsage,
        pendingBillingAction,
        setPendingBillingAction,
        openBillingWithPlan,

        activeCelebrationEffect,
        triggerCelebrationEffect,
        clearCelebrationEffect,

        isLanguageModalOpen,
        setIsLanguageModalOpen,
      }}
    >
      {children}
    </NanivioContext.Provider>
  );
};

export const useNanivio = () => {
  const context = useContext(NanivioContext);
  if (!context) {
    throw new Error('useNanivio must be used within a NanivioProvider');
  }
  return context;
};
