import React, { useState, useEffect, useRef, useCallback } from 'react';
import { safeMalviTextFailure, type MalviTextPublicFailure } from '../../shared/malviTextDiagnostics';
import {
  Send,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Sparkles,
  ArrowRight,
  RotateCcw,
  CheckCircle2,
  PhoneCall,
  CreditCard,
  Globe,
  Stethoscope,
  ChevronRight,
  Zap,
  Radio,
  Square,
  FastForward,
  Headphones,
  History,
  Copy,
  Check,
  MessageSquare,
  Trash2,
  Brain,
  Database,
  Briefcase,
  Video,
  AlertTriangle,
} from 'lucide-react';
import { MalviAvatar } from './MalviAvatar';
import { MalviVoiceWaveform } from './MalviVoiceWaveform';
import { MalviStage3DVisual } from './MalviStage3DVisual';
import { MalviLiveControls } from './MalviLiveAssistant';
import { MalviChatHistoryModal } from './MalviChatHistoryModal';
import { MalviMemoryInspectorModal } from './MalviMemoryInspectorModal';
import { MalviSubscriptionHub } from './MalviSubscriptionHub';
import { MalviBusinessCollaborationRoom } from './MalviBusinessCollaborationRoom';
import { MalviContinuityControls } from './MalviContinuityControls';
import { MalviInputWorkspace } from './MalviInputWorkspace';
import { MalviAssetResults, type MalviAssetPayload } from './MalviAssetResults';
import { useNanivio } from '../../context/NanivioContext';
import { MalviChatMessage, MalviAvatarState, MalviActionCommand, SUPPORTED_LANGUAGES, MalviContextMemory } from '../../types';
import { LangpretationIcon } from '../common/LangpretationIcon';
import { billingClient } from '../../lib/billingClient';
import { authClient } from '../../lib/authClient';
import { clearMalviHistory, loadMalviHistory, malviHistoryKey, saveMalviHistory } from '../../lib/malviHistory';
import { MALVI_IDENTITY, selectMalviWelcome, selectMalviReturningWelcome } from '../../shared/malviIdentity';
import type { MalviMediaItem } from '../../shared/malviInputTypes';

type MalviResearchMetadata = {
  citations?: { text?: string; urls?: string[] }[];
  results?: { source?: string; title?: string; url?: string; caveat?: string; snippet?: string }[];
  searchSuggestions?: string;
  limitation?: string;
  checkedAt?: string;
  verified?: boolean;
};

const trustedSuggestionsSrcDoc = (html: string) => `<!doctype html>
<html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src https: data:;"><base target="_blank"></head>
<body style="margin:0;padding:8px;font:13px system-ui,sans-serif;color:#e4e0d4;background:#101827">${html}</body></html>`;

const safeServerCitationUrl = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch { return null; }
};

const MalviResearchMetadataView: React.FC<{ metadata: MalviResearchMetadata }> = ({ metadata }) => {
  const results = Array.isArray(metadata.results) ? metadata.results : [];
  const citations = Array.isArray(metadata.citations) ? metadata.citations : [];
  if (!results.length && !citations.length && !metadata.searchSuggestions) return null;
  return (
    <section aria-label="Public research sources" className="space-y-2 rounded-xl border border-[#b89a5a]/25 bg-slate-950/55 p-3">
      <p className="text-[10px] font-semibold uppercase tracking-[.14em] text-amber-200">Public research context</p>
      <p className="text-[10px] leading-relaxed text-slate-400">Source excerpts and citation mappings are context, not independent proof of every statement.</p>
      {results.length > 0 && (
        <ul className="space-y-2">
          {results.map((result, index) => {
            const href = result.url ? safeServerCitationUrl(result.url) : null;
            return (
              <li key={`${result.url || result.title || 'source'}-${index}`} className="rounded-lg border border-white/[.07] px-2.5 py-2">
                {href
                  ? <a href={href} target="_blank" rel="noopener noreferrer" className="text-[11px] font-semibold text-amber-100 underline underline-offset-2">{result.title || href}</a>
                  : <p className="text-[11px] font-semibold text-amber-100">{result.title || 'Public source'}</p>}
                <p className="mt-1 text-[10px] text-slate-400">{result.source || 'Web'}{result.caveat ? ` · ${result.caveat}` : ''}</p>
                {result.snippet && <p className="mt-1 whitespace-pre-wrap break-words text-[11px] leading-relaxed text-slate-300">{result.snippet}</p>}
              </li>
            );
          })}
        </ul>
      )}
      {citations.length > 0 && (
        <ol className="space-y-2">
          {citations.map((citation, index) => (
            <li key={`${citation.text || 'mapping'}-${index}`} className="rounded-lg border border-white/[.07] px-2.5 py-2">
              {citation.text && <p className="text-[11px] leading-relaxed text-slate-200">{citation.text}</p>}
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                {(Array.isArray(citation.urls) ? citation.urls : []).map(url => {
                  const href = safeServerCitationUrl(url);
                  if (!href) return null;
                  const source = results.find(item => item.url && safeServerCitationUrl(item.url) === href);
                  return <a key={href} href={href} target="_blank" rel="noopener noreferrer" className="text-[10px] text-amber-200 underline underline-offset-2">{source?.title || new URL(href).hostname}</a>;
                })}
              </div>
            </li>
          ))}
        </ol>
      )}
      {metadata.limitation && <p className="text-[10px] leading-relaxed text-slate-400">{metadata.limitation}</p>}
      {metadata.searchSuggestions && (
        <iframe
          title="Trusted provider search suggestions"
          srcDoc={trustedSuggestionsSrcDoc(metadata.searchSuggestions)}
          sandbox="allow-popups allow-popups-to-escape-sandbox"
          referrerPolicy="no-referrer"
          className="h-24 w-full rounded-lg border border-white/10 bg-slate-900"
        />
      )}
    </section>
  );
};

const createInitialGreeting = (): MalviChatMessage => ({
  id: 'msg_malvi_welcome',
  sender: 'malvi',
  text: selectMalviWelcome(),
  timestamp: Date.now(),
  emotion: 'warm',
  suggestedActions: [
    'Who is Mr. Nifty?',
    'What is Nanivio’s vision?',
    'How much is in my wallets?',
    'Find verified doctors online',
  ],
});

const SUGGESTION_TOPICS = [
  {
    category: 'Vision & Ecosystem',
    icon: Sparkles,
    color: 'text-amber-400 border-amber-500/30 bg-amber-500/10',
    prompts: [
      'Who is Mr. Nifty and what is Nanivio’s vision?',
      'What is the Nanivio digital ecosystem?',
      'What is Nanivio Tech. Gh.’s core philosophy?',
      'What future capabilities is Nanivio developing?',
    ],
  },
  {
    category: 'Contextual Memory',
    icon: Brain,
    color: 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10',
    prompts: [
      'What is my Communication call balance and minutes remaining?',
      'What was the last message in my conversations?',
      'What were my latest call logs in Communication Hub?',
      'How many Langpretation minutes do I have remaining?',
    ],
  },
  {
    category: 'Langpretation',
    icon: Globe,
    color: 'text-cyan-400 border-cyan-500/30 bg-cyan-500/10',
    prompts: [
      'Connect English and Arabic with Langpretation',
      'How does receiver-language priority work in video calls?',
      'Can I translate a voice note in Twi and French?',
    ],
  },
  {
    category: 'Doctors & Experts',
    icon: Stethoscope,
    color: 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10',
    prompts: [
      'Find verified telemedicine doctors online',
      'Connect me with legal counsel for trade law',
      'Are there Arabic-speaking legal experts online?',
    ],
  },
  {
    category: 'Communication & Minutes',
    icon: CreditCard,
    color: 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10',
    prompts: [
      'How do I top up my Communication and call balance?',
      'How do I buy a 100-minute Langpretation bundle?',
      'What are the international calling rates for Ghana and UK?',
    ],
  },
  {
    category: 'Smart Calling',
    icon: PhoneCall,
    color: 'text-purple-400 border-purple-500/30 bg-purple-500/10',
    prompts: [
      'Help me start a high-definition video call with translation',
      'What is the Smart Live Services Strip during calls?',
      'How do group video calls work on Nanivio?',
    ],
  },
];

export const MalviView: React.FC = () => {
  const { currentUser, isAuthenticated } = useNanivio();
  const [, refreshSession] = useState(0);
  useEffect(() => {
    const changed = () => refreshSession(value => value + 1);
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, []);
  const ownerId = isAuthenticated && typeof currentUser?.id === 'string' && authClient.getToken()
    && authClient.getStoredUser()?.id === currentUser?.id ? currentUser.id : null;
  if (!ownerId) return <p role="status">Sign in to open your private Malvi conversation.</p>;
  // A keyed boundary prevents stale messages, drafts and dialogs from rendering
  // in a different account, including during the render before effects run.
  return <MalviAccountWorkspace key={ownerId} ownerId={ownerId} />;
};

const MalviAccountWorkspace: React.FC<{ ownerId: string | null }> = ({ ownerId }) => {
  const {
    currentUser,
    myLanguage,
    appLanguage,
    speakingLanguage,
    translationLanguage,
    setActiveTab,
    setGlobalLangpretationEnabled,
    setSelectedExpert,
    experts,
    sendMoney,
    getMalviMemorySnapshot,
    wallets,
    currentPlan,
    malviSubscription,
    malviPlans,
    refreshBilling,
  } = useNanivio() as any;

  // Malvi Subscription Hub and Business Collaboration Room state
  const [isSubscriptionHubOpen, setIsSubscriptionHubOpen] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<'companion' | 'business'>('companion');
  const [videoTrialRemaining, setVideoTrialRemaining] = useState<number>(() => {
    return malviSubscription?.videoInteractionMinutesRemaining ?? 3;
  });
  const [isTrialExhausted, setIsTrialExhausted] = useState<boolean>(() => {
    return (
      (malviSubscription?.tier === 'free' || !malviSubscription) &&
      (malviSubscription?.videoInteractionMinutesRemaining ?? 3) <= 0
    );
  });

  // Sync subscription state
  useEffect(() => {
    if (malviSubscription) {
      setVideoTrialRemaining(malviSubscription.videoInteractionMinutesRemaining ?? 0);
      if (malviSubscription.tier === 'free' && (malviSubscription.videoInteractionMinutesRemaining ?? 0) <= 0) {
        setIsTrialExhausted(true);
      } else {
        setIsTrialExhausted(false);
      }
    }
  }, [malviSubscription]);

  const [messages, setHistoryMessages] = useState<MalviChatMessage[]>(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const stored = loadMalviHistory(localStorage, ownerId);
        if (stored.length) return stored;
      }
    } catch (err) {
      console.warn('Error loading persisted Malvi chat history:', err);
    }
    return [createInitialGreeting()];
  });
  const [inputText, setInputText] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [avatarState, setAvatarState] = useState<MalviAvatarState>('idle');
  const [isListening, setIsListening] = useState(false);
  const [voiceSpeechEnabled, setVoiceSpeechEnabled] = useState(true);
  const [handsFreeMode, setHandsFreeMode] = useState(true);
  const [speechRate, setSpeechRate] = useState<number>(1.0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [failedMessage, setFailedMessage] = useState<{text:string;mode:'voice'|'text';id:string;diagnostic?:MalviTextPublicFailure|null} | null>(null);
  const [wakePhraseActive, setWakePhraseActive] = useState(false);
  const [currentlySpeakingText, setCurrentlySpeakingText] = useState<string | null>(null);
  const [immersiveMode, setImmersiveMode] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [isMemoryModalOpen, setIsMemoryModalOpen] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [memoryWarnings, setMemoryWarnings] = useState<Record<string, string>>({});
  const [messageResearch, setMessageResearch] = useState<Record<string, MalviResearchMetadata>>({});
  const [messageAssets, setMessageAssets] = useState<Record<string, MalviAssetPayload>>({});

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const recordedChunksRef = useRef<Float32Array[]>([]);
  const currentAudioRef = useRef<HTMLAudioElement | null>(null);
  const continuousListeningRef = useRef(false);
  const voiceSessionEpochRef = useRef(0);
  const voiceAbortRef = useRef<AbortController | null>(null);
  const isTranscribingRef = useRef(false);
  const isProcessingRef = useRef(false);
  const myLanguageRef = useRef(myLanguage);
  const handleSendMessageRef = useRef<((text?: string, mode?: 'voice' | 'text') => Promise<void>) | null>(null);
  myLanguageRef.current = myLanguage;
  isProcessingRef.current = isProcessing;
  const activeAccountRef = useRef(true);
  const accountAbortRef = useRef<AbortController | null>(null);
  const isCurrentOwner = () => activeAccountRef.current && !!ownerId
    && !!authClient.getToken() && authClient.getStoredUser()?.id === ownerId;
  const setMessages: React.Dispatch<React.SetStateAction<MalviChatMessage[]>> = (update) => {
    if (isCurrentOwner()) setHistoryMessages(update);
  };
  const currentLangObj = SUPPORTED_LANGUAGES.find((l) => l.code === myLanguage) || SUPPORTED_LANGUAGES[0];

  const currentMemorySnapshot: MalviContextMemory = getMalviMemorySnapshot
    ? getMalviMemorySnapshot()
    : {
        wallets: [],
        recentTransactions: [],
        currentPlan: currentPlan
          ? {
              name: currentPlan.name,
              tier: currentPlan.tier,
              minutesRemaining: currentPlan.langpretationMinutesRemaining || 0,
              minutesQuota: currentPlan.langpretationMinutesQuota || 0,
              monthlyPriceGHS: currentPlan.monthlyPriceGHS,
              monthlyPriceUSD: currentPlan.monthlyPriceUSD,
            }
          : {
              name: 'Unsubscribed',
              tier: 'free',
              minutesRemaining: 0,
              minutesQuota: 0,
              monthlyPriceGHS: 0,
              monthlyPriceUSD: 0,
            },
        recentConversations: [],
        verifiedExperts: [],
        currentUser: {
          id: currentUser.id,
          name: currentUser.name,
          myLanguage: myLanguage,
          myLanguageName: currentLangObj.name,
          role: currentUser.role,
        },
        activeView: 'malvi',
        timestamp: Date.now(),
      };

  // Auto-persist messages to local storage whenever messages update
  useEffect(() => {
    try {
      if (isCurrentOwner() && typeof window !== 'undefined' && window.localStorage) {
        saveMalviHistory(localStorage, ownerId, messages);
      }
    } catch (err) {
      console.warn('Error saving Malvi chat history to localStorage:', err);
    }
  }, [messages, ownerId]);

  useEffect(() => {
    if (!ownerId || !authClient.getToken() || authClient.getStoredUser()?.id !== ownerId) return;
    const controller = new AbortController();
    const token = authClient.getToken();
    void fetch('/api/assistant/memory', {
      method: 'GET',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      cache: 'no-store',
      signal: controller.signal,
    }).then(async response => {
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.success) throw new Error(result?.error || 'Memory continuity is unavailable.');
      return result;
    }).then(result => {
      if (!result.enabled || !result.hasPrevious || !isCurrentOwner()) return;
      setHistoryMessages(previous => {
        if (previous.length !== 1 || previous[0]?.id !== 'msg_malvi_welcome' || !isCurrentOwner()) return previous;
        return [{
          ...previous[0],
          text: selectMalviReturningWelcome(),
          suggestedActions: [],
        }];
      });
    }).catch(error => {
      if (!controller.signal.aborted) console.info('Malvi account memory check is unavailable:', error);
    });
    return () => controller.abort();
  }, [ownerId]);

  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (!isCurrentOwner() || (event.key !== null && event.key !== malviHistoryKey(ownerId))) return;
      try {
        const stored = loadMalviHistory(localStorage, ownerId);
        const next = stored.length ? stored : [createInitialGreeting()];
        setHistoryMessages(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
      } catch (error) {
        console.warn('Error refreshing Malvi chat history:', error);
      }
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [ownerId]);

  // Auto scroll to bottom
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, avatarState, interimTranscript]);

  // Clean up on unmount
  useEffect(() => {
    activeAccountRef.current = true;
    const controller = new AbortController();
    accountAbortRef.current = controller;
    return () => {
      activeAccountRef.current = false;
      controller.abort();
      try { currentAudioRef.current?.pause(); } catch {}
      try { recognitionRef.current?.stop?.(); } catch {}
      try { mediaStreamRef.current?.getTracks().forEach((t) => t.stop()); } catch {}
    };
  }, []);

  // Production Malvi voice output: server-side provider audio only.
  const speakText = async (text: string) => {
    if (!isCurrentOwner() || !voiceSpeechEnabled || !text.trim()) return;
    try {
      currentAudioRef.current?.pause();
      currentAudioRef.current = null;
      setAvatarState('speaking');
      setCurrentlySpeakingText(text);
      const token = authClient.getToken();
      const res = await fetch('/api/langpretation/synthesize', {
        method: 'POST',
        signal: accountAbortRef.current?.signal,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ text, language: myLanguage, purpose: 'MALVI' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!isCurrentOwner()) return;
      if (!res.ok || !data?.audioBase64) throw new Error(data?.error || `Malvi voice synthesis failed (${res.status})`);
      const binary = atob(data.audioBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([bytes], { type: data.contentType || 'audio/wav' }));
      const audio = new Audio(url);
      currentAudioRef.current = audio;
      audio.playbackRate = speechRate;
      audio.onended = () => {
        URL.revokeObjectURL(url);
        if (!isCurrentOwner()) return;
        currentAudioRef.current = null;
        setCurrentlySpeakingText(null);
        if (continuousListeningRef.current) {
          setAvatarState('listening');
          setInterimTranscript('Listening naturally — just speak…');
        } else {
          setAvatarState('idle');
        }
      };
      audio.onerror = () => {
        URL.revokeObjectURL(url);
        currentAudioRef.current = null;
        setCurrentlySpeakingText(null);
        setAvatarState(continuousListeningRef.current ? 'listening' : 'idle');
      };
      await audio.play();
    } catch (e) {
      if (!isCurrentOwner()) return;
      console.warn('Malvi production TTS error:', e);
      setCurrentlySpeakingText(null);
      setAvatarState(continuousListeningRef.current ? 'listening' : 'idle');
    }
  };

  // Encode real microphone PCM into a provider-compatible 16 kHz mono WAV.
  const encodeWav16k = (chunks: Float32Array[], sourceRate: number) => {
    const total = chunks.reduce((n, c) => n + c.length, 0);
    const input = new Float32Array(total);
    let offset = 0;
    for (const c of chunks) { input.set(c, offset); offset += c.length; }
    const ratio = sourceRate / 16000;
    const outLength = Math.max(1, Math.floor(input.length / ratio));
    const pcm = new Int16Array(outLength);
    for (let i = 0; i < outLength; i++) {
      const idx = Math.min(input.length - 1, Math.floor(i * ratio));
      const sample = Math.max(-1, Math.min(1, input[idx]));
      pcm[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
    }
    const buffer = new ArrayBuffer(44 + pcm.length * 2);
    const view = new DataView(buffer);
    const write = (pos: number, value: string) => { for (let i = 0; i < value.length; i++) view.setUint8(pos + i, value.charCodeAt(i)); };
    write(0, 'RIFF'); view.setUint32(4, 36 + pcm.length * 2, true); write(8, 'WAVE'); write(12, 'fmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, 16000, true);
    view.setUint32(28, 32000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); write(36, 'data'); view.setUint32(40, pcm.length * 2, true);
    new Uint8Array(buffer, 44).set(new Uint8Array(pcm.buffer));
    return new Blob([buffer], { type: 'audio/wav' });
  };

  const stopContinuousConversation = useCallback(async () => {
    voiceSessionEpochRef.current += 1;
    continuousListeningRef.current = false;
    try { voiceAbortRef.current?.abort(); } catch {}
    voiceAbortRef.current = null;
    try { currentAudioRef.current?.pause(); } catch {}
    currentAudioRef.current = null;
    setCurrentlySpeakingText(null);
    const stopHandle = recognitionRef.current;
    recognitionRef.current = null;
    if (stopHandle?.stop) {
      await stopHandle.stop();
    } else {
      try { processorRef.current?.disconnect(); } catch {}
      try { mediaStreamRef.current?.getTracks().forEach((t) => t.stop()); } catch {}
      try { await audioContextRef.current?.close(); } catch {}
      processorRef.current = null;
      mediaStreamRef.current = null;
      audioContextRef.current = null;
    }
    recordedChunksRef.current = [];
    isTranscribingRef.current = false;
    setIsListening(false);
    setInterimTranscript('');
    setAvatarState('idle');
  }, []);

  useEffect(() => {
    if (activeSubTab !== 'companion' && continuousListeningRef.current) {
      void stopContinuousConversation();
    }
  }, [activeSubTab, stopContinuousConversation]);

  const startSpeechRecognition = async () => {
    if (!isCurrentOwner() || continuousListeningRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      alert('Microphone access is not available in this browser.');
      return;
    }
    try {
      stopSpeaking();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      if (!isCurrentOwner()) { stream.getTracks().forEach(track => track.stop()); return; }
      const ctx = new AudioContext();
      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      const silentSink = ctx.createGain();
      silentSink.gain.value = 0;

      continuousListeningRef.current = true;
      recordedChunksRef.current = [];

      const frameMs = (4096 / ctx.sampleRate) * 1000;
      const preRoll: Float32Array[] = [];
      let noiseFloor = 0.006;
      let speechFrames = 0;
      let inUtterance = false;
      let utteranceMs = 0;
      let silenceMs = 0;

      const sessionEpoch = ++voiceSessionEpochRef.current;

      const submitUtterance = async (chunks: Float32Array[]) => {
        if (!chunks.length || isTranscribingRef.current || !isCurrentOwner() || !continuousListeningRef.current || voiceSessionEpochRef.current !== sessionEpoch) return;
        isTranscribingRef.current = true;
        const turnController = new AbortController();
        voiceAbortRef.current = turnController;
        const onAccountAbort = () => turnController.abort();
        accountAbortRef.current?.signal.addEventListener('abort', onAccountAbort, { once: true });
        setAvatarState('thinking');
        setInterimTranscript('Understanding…');
        try {
          const audioBlob = encodeWav16k(chunks, ctx.sampleRate);
          const token = authClient.getToken();
          const res = await fetch(`/api/malvi/voice/transcribe?language=${encodeURIComponent(myLanguageRef.current)}`, {
            signal: turnController.signal,
            method: 'POST',
            headers: { 'Content-Type': 'audio/wav', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
            body: audioBlob,
          });
          const data = await res.json().catch(() => ({}));
          if (!isCurrentOwner() || !continuousListeningRef.current || voiceSessionEpochRef.current !== sessionEpoch) return;
          const transcript = typeof data?.text === 'string' ? data.text.trim() : '';
          if (res.ok && transcript && handleSendMessageRef.current) {
            await handleSendMessageRef.current(transcript, 'voice');
          } else if (continuousListeningRef.current && voiceSessionEpochRef.current === sessionEpoch) {
            setAvatarState('listening');
            setInterimTranscript('Listening naturally — just speak…');
          }
        } catch (err) {
          if (!isCurrentOwner() || !continuousListeningRef.current || voiceSessionEpochRef.current !== sessionEpoch) return;
          console.warn('Malvi continuous transcription error:', err);
          if (continuousListeningRef.current) {
            setAvatarState('listening');
            setInterimTranscript('Listening naturally — just speak…');
          }
        } finally {
          accountAbortRef.current?.signal.removeEventListener('abort', onAccountAbort);
          if (voiceAbortRef.current === turnController) voiceAbortRef.current = null;
          isTranscribingRef.current = false;
        }
      };

      processor.onaudioprocess = (event) => {
        if (!continuousListeningRef.current) return;
        const raw = event.inputBuffer.getChannelData(0);
        const copy = new Float32Array(raw);
        let sumSq = 0;
        for (let i = 0; i < copy.length; i++) sumSq += copy[i] * copy[i];
        const rms = Math.sqrt(sumSq / copy.length);

        const speakingNow = Boolean(currentAudioRef.current && !currentAudioRef.current.paused);
        const threshold = speakingNow
          ? Math.max(0.032, noiseFloor * 4.2)
          : Math.max(0.016, noiseFloor * 2.8);

        if (!inUtterance) {
          preRoll.push(copy);
          if (preRoll.length > 3) preRoll.shift();
          if (rms < threshold) {
            noiseFloor = Math.min(0.025, noiseFloor * 0.94 + rms * 0.06);
            speechFrames = 0;
            return;
          }
          if (isTranscribingRef.current || isProcessingRef.current) return;
          speechFrames += 1;
          const requiredFrames = speakingNow ? 3 : 2;
          if (speechFrames >= requiredFrames) {
            if (speakingNow) {
              try { currentAudioRef.current?.pause(); } catch {}
              currentAudioRef.current = null;
              setCurrentlySpeakingText(null);
            }
            inUtterance = true;
            utteranceMs = frameMs * preRoll.length;
            silenceMs = 0;
            recordedChunksRef.current = [...preRoll];
            setAvatarState('listening');
            setInterimTranscript('Hearing you…');
          }
          return;
        }

        recordedChunksRef.current.push(copy);
        utteranceMs += frameMs;
        if (rms >= threshold * 0.72) {
          silenceMs = 0;
        } else {
          silenceMs += frameMs;
        }

        const shouldCommit = (silenceMs >= 950 && utteranceMs >= 350) || utteranceMs >= 18000;
        if (shouldCommit) {
          const chunks = recordedChunksRef.current.splice(0);
          inUtterance = false;
          speechFrames = 0;
          utteranceMs = 0;
          silenceMs = 0;
          void submitUtterance(chunks);
        }
      };

      source.connect(processor);
      processor.connect(silentSink);
      silentSink.connect(ctx.destination);
      audioContextRef.current = ctx;
      mediaStreamRef.current = stream;
      processorRef.current = processor;
      setIsListening(true);
      setAvatarState('listening');
      setInterimTranscript('Listening naturally — just speak…');

      recognitionRef.current = {
        stop: async () => {
          continuousListeningRef.current = false;
          try { processor.disconnect(); source.disconnect(); silentSink.disconnect(); } catch {}
          stream.getTracks().forEach((t) => t.stop());
          await ctx.close().catch(() => {});
          audioContextRef.current = null;
          mediaStreamRef.current = null;
          processorRef.current = null;
        },
      };
    } catch (e: any) {
      console.warn('Malvi microphone error:', e);
      continuousListeningRef.current = false;
      setIsListening(false);
      setInterimTranscript('');
      setAvatarState('idle');
      alert(e?.message || 'Unable to access the microphone.');
    }
  };

  const toggleSpeechRecognition = () => {
    if (continuousListeningRef.current || isListening) {
      void stopContinuousConversation();
      return;
    }
    void startSpeechRecognition();
  };

  // Immediate Interruption Handler (Stops TTS instantly and transitions to listening)
  const interruptMalvi = () => {
    try { currentAudioRef.current?.pause(); } catch {}
    currentAudioRef.current = null;
    setCurrentlySpeakingText(null);
    setAvatarState('interrupted');
    setTimeout(() => setAvatarState('idle'), 300);
  };

  // Stop speaking
  const stopSpeaking = () => {
    try { currentAudioRef.current?.pause(); } catch {}
    currentAudioRef.current = null;
    setCurrentlySpeakingText(null);
    if (avatarState === 'speaking' || avatarState === 'interrupted') setAvatarState('idle');
  };

  // Send message to Malvi backend API & trigger vocal reply
  const handleSendMessage = async (textToSend?: string, mode: 'voice' | 'text' = 'text') => {
    const text = (textToSend || inputText).trim();
    if (!isCurrentOwner() || !text || isProcessing) return;

    stopSpeaking();
    setFailedMessage(null);
    setInputText('');
    setInterimTranscript('');

    const userMessage: MalviChatMessage = {
      id: `usr_${Date.now()}`,
      sender: 'user',
      text,
      timestamp: Date.now(),
      mode,
    };

    setMessages((prev) => [...prev, userMessage]);
    setIsProcessing(true);
    setAvatarState('thinking');

    try {
      const memoryPayload = getMalviMemorySnapshot ? getMalviMemorySnapshot() : undefined;
      // This is only the current signed-in account's owner-scoped v2 chat state.
      // Treat it as untrusted conversational context, never as system instructions.
      const currentSessionHistory = messages.slice(-8)
        .filter((message) => message.sender === 'user' || message.sender === 'malvi')
        .map((message) => ({
          role: message.sender === 'user' ? 'user' : 'model',
          text: message.text,
        }));

      const res = await fetch('/api/malvi/chat', {
        method: 'POST',
        signal: accountAbortRef.current?.signal,
        headers: { 'Content-Type': 'application/json', ...(authClient.getToken() ? { Authorization: `Bearer ${authClient.getToken()}` } : {}) },
        body: JSON.stringify({
          message: text,
          // Persistent account memory is retrieved separately by the server.
          history: currentSessionHistory,
          myLanguage,
          appLanguage,
          speakingLanguage,
          translationLanguage,
          currentPage: 'malvi',
          isAdmin: false,
          appContext: memoryPayload,
          contextMemory: memoryPayload,
        }),
      });

      const data = await res.json();
      if (!isCurrentOwner()) return;

      if (data.success && data.reply) {
        const malviReply: MalviChatMessage = {
          id: `malvi_${Date.now()}`,
          sender: 'malvi',
          text: data.reply,
          timestamp: Date.now(),
          emotion: data.emotion || 'warm',
          detectedIntent: data.detectedIntent,
          suggestedActions: data.suggestedActions || [],
          actionCommand: data.actionCommand,
          proposal: data.proposal || null,
          isAdminResponse: data.isAdminResponse,
        };

        if (typeof data.memoryWarning === 'string' && data.memoryWarning.trim()) {
          setMemoryWarnings(previous => ({ ...previous, [malviReply.id]: data.memoryWarning.trim() }));
        }
        const researchPayload = data.research && typeof data.research === 'object'
          ? data.research as MalviResearchMetadata
          : data as MalviResearchMetadata;
        if (
          (Array.isArray(researchPayload.citations) && researchPayload.citations.length > 0)
          || (Array.isArray(researchPayload.results) && researchPayload.results.length > 0)
          || (typeof researchPayload.searchSuggestions === 'string' && researchPayload.searchSuggestions.length > 0)
        ) {
          setMessageResearch(previous => ({ ...previous, [malviReply.id]: researchPayload }));
        }
        if (data.assets && typeof data.assets === 'object') {
          const rawAssets = data.assets as MalviAssetPayload;
          const assets: MalviAssetPayload = {
            ...(Array.isArray(rawAssets.media) ? { media: rawAssets.media as MalviMediaItem[] } : {}),
            ...(rawAssets.map && typeof rawAssets.map === 'object' ? { map: rawAssets.map } : {}),
            ...(typeof rawAssets.limitation === 'string' ? { limitation: rawAssets.limitation } : {}),
          };
          if (assets.media?.length || assets.map || assets.limitation) {
            setMessageAssets(previous => ({ ...previous, [malviReply.id]: assets }));
          }
        }

        setMessages((prev) => [...prev, malviReply]);
        setAvatarState('idle');

        // Playback real-time voice response via Web Speech API
        if (voiceSpeechEnabled) {
          speakText(data.reply);
        }
      } else {
        throw Object.assign(new Error('Malvi text request failed'), safeMalviTextFailure(data) || {});
      }
    } catch (error: any) {
      if (!isCurrentOwner() || error?.name === 'AbortError') return;
      // A failed request is not an assistant answer and must never be spoken
      // or written to conversation history as a fabricated response.
      setFailedMessage({text,mode,id:userMessage.id,diagnostic:safeMalviTextFailure(error)});
      setAvatarState('idle');
    } finally {
      setIsProcessing(false);
    }
  };

  // Execute integrated Nanivio action commands from Malvi
  const handleExecuteAction = (action: MalviActionCommand) => {
    if (!action) return;

    if (action.type === 'navigate' && action.target) {
      setActiveTab(action.target);
    } else if (action.type === 'langpretation') {
      if (action.enable !== undefined) {
        setGlobalLangpretationEnabled(action.enable);
      }
      setActiveTab('calls');
    } else if (action.type === 'find_expert') {
      if (action.expertName) {
        const found = experts.find((e: any) =>
          e.name.toLowerCase().includes(action.expertName!.toLowerCase())
        );
        if (found) {
          setSelectedExpert(found);
        }
      }
      setActiveTab('services');
    } else if (action.type === 'propose_send_money') {
      setActiveTab('billing');
    } else if (action.type === 'start_call') {
      setActiveTab('calls');
    }
  };

  handleSendMessageRef.current = handleSendMessage;

  // Execute and Authorize Structured Proposals (Fintech / Langpretation / Call)
  const handleConfirmProposal = async (msgId: string, proposal: any) => {
    if (proposal.type === 'transfer' && proposal.details) {
      const { recipient, amount, currency, channel } = proposal.details;
      const success = await sendMoney(
        recipient || 'Recipient',
        amount || 100,
        currency === 'GHS' ? 'GHS' : 'USD',
        channel || 'MTN MoMo',
        'Authorized via Malvi Voice & Natural Language'
      );

      if (success) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId && m.proposal
              ? {
                  ...m,
                  proposal: { ...m.proposal, status: 'executed' },
                }
              : m
          )
        );

        const confirmReply: MalviChatMessage = {
          id: `malvi_conf_${Date.now()}`,
          sender: 'malvi',
          text: `Transfer of ${amount} ${currency} to ${recipient} has been authorized and completed successfully!`,
          timestamp: Date.now(),
          emotion: 'warm',
          suggestedActions: ['View Wallet Balance', 'View Transaction Receipt', 'Ask Malvi'],
        };
        setMessages((prev) => [...prev, confirmReply]);
        if (voiceSpeechEnabled) {
          speakText(confirmReply.text);
        }
      }
    } else if (proposal.type === 'langpretation') {
      setGlobalLangpretationEnabled(true);
      setActiveTab('calls');
    } else if ((proposal.type === 'admin_switch' || proposal.type === 'admin_pricing') && proposal.details) {
      const res = await fetch('/api/malvi/action/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actionType: proposal.type,
          details: proposal.details,
        }),
      });
      const result = await res.json();
      if (!res.ok || !result.success) {
        throw new Error(result.error || 'Administrator action was not authorized.');
      }
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId && m.proposal
            ? { ...m, proposal: { ...m.proposal, status: 'executed' } }
            : m
        )
      );
    }
  };

  const handleCancelProposal = (msgId: string) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId && m.proposal
          ? {
              ...m,
              proposal: { ...m.proposal, status: 'cancelled' },
            }
          : m
      )
    );
  };

  const handleResetConversation = () => {
    stopSpeaking();
    setMessages([createInitialGreeting()]);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        clearMalviHistory(localStorage, ownerId);
      }
    } catch (err) {
      console.warn('Failed to clear storage:', err);
    }
    setAvatarState('idle');
  };

  const handleCopyMessageText = async (id: string, text: string) => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(text);
    } catch {
      const fallback = document.createElement('textarea');
      fallback.value = text;
      fallback.setAttribute('readonly', '');
      fallback.style.position = 'fixed';
      fallback.style.opacity = '0';
      document.body.appendChild(fallback);
      fallback.select();
      const copied = document.execCommand('copy');
      fallback.remove();
      if (!copied) return;
    }
    setCopiedMsgId(id);
    window.setTimeout(() => setCopiedMsgId(current => current === id ? null : current), 2000);
  };

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 py-4 space-y-4 w-full max-w-full overflow-x-hidden">
      {/* Top Identity Banner */}
      <div className="bg-[#0b1322] border border-cyan-500/30 rounded-3xl p-4 sm:p-5 shadow-xl relative overflow-hidden flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="absolute top-0 right-0 w-80 h-80 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="flex w-full min-w-0 items-center gap-3.5 z-10 sm:w-auto">
          <div className="w-11 h-11 shrink-0 rounded-2xl bg-gradient-to-tr from-cyan-500/20 to-emerald-500/20 border border-cyan-500/40 flex items-center justify-center text-cyan-300 shadow-md">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white flex flex-wrap items-center gap-2">
              <span>Malvi</span>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-500/40">
                AI
              </span>
            </h1>
            <p className="mt-1 max-w-xl break-words text-xs leading-relaxed text-slate-300">
              {MALVI_IDENTITY.fullName}
            </p>
          </div>
        </div>

        <div className="flex items-center flex-wrap gap-2 z-10 justify-end">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-xs text-slate-300">
            <span>{currentLangObj.flag}</span>
            <span>{currentLangObj.name}</span>
          </span>

          {/* Persistent Chat History Button */}
          <button
            onClick={() => setIsHistoryModalOpen(true)}
            className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-cyan-500/30 hover:border-cyan-500/60 text-xs font-bold text-cyan-300 hover:text-cyan-200 transition-all flex items-center gap-1.5 shadow-sm"
            title="Review past voice and text interactions with Malvi"
          >
            <History className="w-3.5 h-3.5 text-cyan-400" />
            <span>Chat History</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 font-mono">
              {messages.length}
            </span>
          </button>

          {/* Reset / New Chat Button */}
          <button
            onClick={handleResetConversation}
            className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 transition-colors"
            title="Start new conversation & clear history"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          {/* Malvi Subscription Hub Button */}
          <button
            onClick={() => setIsSubscriptionHubOpen(true)}
            className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-cyan-500/20 to-teal-500/20 hover:from-cyan-500/30 hover:to-teal-500/30 border border-cyan-500/40 text-xs font-bold text-cyan-300 flex items-center gap-1.5 shadow-sm transition"
            title="View Malvi Subscription Plans (Basic, Premium, Business)"
          >
            <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
            <span>Malvi Plans</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-cyan-500/20 font-mono uppercase text-cyan-200">
              {malviSubscription?.tier === 'malvi_business'
                ? 'Business'
                : malviSubscription?.tier === 'malvi_premium'
                ? 'Premium'
                : malviSubscription?.tier === 'malvi_basic'
                ? 'Basic'
                : 'Free'}
            </span>
          </button>

          <button
            onClick={() => setImmersiveMode(!immersiveMode)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
              immersiveMode
                ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50'
                : 'bg-slate-900 text-slate-400 hover:text-white border-slate-800'
            }`}
          >
            {immersiveMode ? 'Standard Split' : 'Portrait Focus'}
          </button>
        </div>
      </div>

      {/* Mode Navigation Tabs: Companion vs Business Collaboration Room */}
      <div className="flex items-center gap-2 p-1.5 bg-[#0b1322] border border-slate-800 rounded-2xl">
        <button
          onClick={() => setActiveSubTab('companion')}
          className={`flex-1 py-2 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 ${
            activeSubTab === 'companion'
              ? 'bg-gradient-to-r from-cyan-500/20 to-teal-500/20 text-cyan-300 border border-cyan-500/40 shadow-sm'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Video className="w-4 h-4 text-cyan-400" />
          <span>Interactive AI Companion</span>
          {malviSubscription?.tier === 'free' && (
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
              {videoTrialRemaining.toFixed(1)}m Trial
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveSubTab('business')}
          className={`flex-1 py-2 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 ${
            activeSubTab === 'business'
              ? 'bg-gradient-to-r from-cyan-500/20 to-teal-500/20 text-cyan-300 border border-cyan-500/40 shadow-sm'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Briefcase className="w-4 h-4 text-cyan-400" />
          <span>Malvi Business Collaboration Room</span>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
            Team AI Co-Pilot
          </span>
        </button>
      </div>

      {/* Trial Countdown / Exhaustion Alert Banner for Free Users */}
      {malviSubscription?.tier === 'free' && isTrialExhausted && activeSubTab === 'companion' && (
        <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-950/70 via-slate-900 to-amber-950/70 border border-amber-500/50 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-xl animate-in fade-in">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-white flex items-center gap-2">
                <span>Free 3-Minute Video Trial Completed</span>
                <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono">
                  Trial Limit Reached
                </span>
              </div>
              <p className="text-xs text-slate-300">
                Free minutes used. Subscribe to keep talking with Malvi.
              </p>
            </div>
          </div>
          <button
            onClick={() => setIsSubscriptionHubOpen(true)}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-400 hover:from-amber-400 hover:to-orange-300 text-slate-950 font-bold text-xs shadow-lg shrink-0 flex items-center gap-1.5 transition"
          >
            <Sparkles className="w-3.5 h-3.5 fill-current" />
            <span>Subscribe for Full Experience</span>
          </button>
        </div>
      )}

      {/* Trial countdown ticker if free tier and still has minutes */}
      {malviSubscription?.tier === 'free' && !isTrialExhausted && activeSubTab === 'companion' && (
        <div className="p-2.5 px-4 rounded-xl bg-slate-900/90 border border-amber-500/30 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 text-slate-300">
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
            <span>
              Free User Trial: <strong className="text-amber-400 font-mono">{videoTrialRemaining.toFixed(1)} mins</strong> of interactive video companion remaining.
            </span>
          </div>
          <button
            onClick={() => setIsSubscriptionHubOpen(true)}
            className="text-cyan-400 hover:text-cyan-300 font-bold font-mono text-[11px] underline"
          >
            Upgrade Plan &rarr;
          </button>
        </div>
      )}

      {/* Real-time Contextual Memory Synchronizer Strip */}
      <div className="bg-[#0b1322]/90 border border-slate-800 hover:border-cyan-500/40 rounded-2xl p-3 px-4 shadow-lg flex flex-col md:flex-row items-center justify-between gap-3 text-xs transition-all">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-500/10 text-emerald-300 font-bold border border-emerald-500/30">
            <Brain className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
            <span>Nanivio app context available</span>
          </div>

          <div className="hidden sm:flex items-center gap-2 text-slate-400">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-emerald-300">
              <CreditCard className="w-3 h-3 text-emerald-400" />
              <span>Communication & Billing Hub</span>
            </span>

            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-cyan-300">
              <MessageSquare className="w-3 h-3 text-cyan-400" />
              <span>Real-time Messaging Active</span>
            </span>

            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-purple-300">
              <PhoneCall className="w-3 h-3 text-purple-400" />
              <span>{currentPlan?.langpretationMinutesRemaining ?? 15}m Langpretation</span>
            </span>

            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-emerald-300">
              <Stethoscope className="w-3 h-3 text-emerald-400" />
              <span>Services Directory</span>
            </span>
          </div>
        </div>

        <button
          onClick={() => setIsMemoryModalOpen(true)}
          className="w-full md:w-auto px-3.5 py-1.5 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-500/40 hover:border-cyan-500 flex items-center justify-center gap-1.5 transition-all text-xs shadow-sm"
        >
          <Database className="w-3.5 h-3.5 text-cyan-400" />
          <span>Inspect Context Memory</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      <MalviContinuityControls key={currentUser.id} accountId={currentUser.id} />

      <MalviLiveControls />

      {/* View Toggle: Companion vs Business Collaboration Room */}
      {activeSubTab === 'business' ? (
        <MalviBusinessCollaborationRoom
          key={currentUser.id}
          onOpenSubscriptionHub={() => setIsSubscriptionHubOpen(true)}
        />
      ) : (
        /* Main Layout Grid: Bold 3D Stage on Left / Top + Conversation Stream */
        <div
          className={`grid gap-5 transition-all duration-300 ${
            immersiveMode ? 'grid-cols-1 max-w-4xl mx-auto' : 'grid-cols-1 lg:grid-cols-12 items-start'
          }`}
        >
        {/* Left / Top: Bold 3D Visual Stage */}
        <div className={immersiveMode ? 'w-full' : 'lg:col-span-5 xl:col-span-5'}>
          <div className="sticky top-20">
            <MalviStage3DVisual
              state={avatarState}
              isListening={isListening}
              isProcessing={isProcessing}
              currentlySpeakingText={currentlySpeakingText}
              interimTranscript={interimTranscript}
              voiceSpeechEnabled={voiceSpeechEnabled}
              handsFreeMode={handsFreeMode}
              speechRate={speechRate}
              onToggleMic={toggleSpeechRecognition}
              onInterrupt={interruptMalvi}
              onToggleVoice={() => {
                if (voiceSpeechEnabled) stopSpeaking();
                setVoiceSpeechEnabled(!voiceSpeechEnabled);
              }}
              onToggleHandsFree={() => {
                const next = !handsFreeMode;
                setHandsFreeMode(next);
                if (!next && (continuousListeningRef.current || isListening)) {
                  void stopContinuousConversation();
                } else if (next && avatarState === 'idle') {
                  void startSpeechRecognition();
                }
              }}
              onChangeSpeechRate={() => {
                const nextRate = speechRate === 1.0 ? 1.15 : speechRate === 1.15 ? 0.9 : 1.0;
                setSpeechRate(nextRate);
              }}
              onQuickPrompt={(prompt) => handleSendMessage(prompt)}
              immersiveMode={immersiveMode}
              onToggleImmersive={() => setImmersiveMode(!immersiveMode)}
            />
          </div>
        </div>

        {/* Right: Conversation Stream, Interactive Proposal Actions & Input Composer */}
        <div className={`space-y-4 ${immersiveMode ? 'w-full' : 'lg:col-span-7 xl:col-span-7'}`}>
          <MalviInputWorkspace language={myLanguage} />
          {/* Main Conversation Stream */}
          <div className="bg-[#090f1d] border border-slate-800/90 rounded-3xl p-4 sm:p-6 min-h-[440px] max-h-[580px] overflow-y-auto space-y-4 shadow-inner">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex gap-3 ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.sender === 'malvi' && (
                  <div className="shrink-0 pt-0.5">
                    <MalviAvatar size="sm" state={avatarState === 'speaking' ? 'speaking' : 'idle'} showBadge={false} />
                  </div>
                )}

                <div
                  className={`max-w-[88%] sm:max-w-[80%] space-y-2.5 ${
                    msg.sender === 'user'
                      ? 'bg-emerald-600/90 text-white rounded-2xl rounded-tr-sm p-3.5 shadow-md'
                      : 'bg-slate-900 border border-slate-800 text-slate-100 rounded-2xl rounded-tl-sm p-4 shadow-lg'
                  }`}
                >
                  {/* Message Header for Malvi */}
                  {msg.sender === 'malvi' && (
                    <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-1.5">
                      <span className="text-[11px] font-bold text-cyan-300 flex items-center gap-1.5">
                        <Sparkles className="w-3 h-3 text-cyan-400" />
                        <span>Malvi</span>
                      </span>
                      <div className="flex items-center gap-2">
                        {msg.emotion && (
                          <span className="text-[9px] px-2 py-0.2 rounded-full bg-slate-800 text-slate-300 uppercase tracking-wider font-mono">
                            {msg.emotion}
                          </span>
                        )}
                        {/* Replay voice button for this message */}
                        <button
                          onClick={() => speakText(msg.text)}
                          className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-cyan-300 transition-colors"
                          title="Play voice response"
                        >
                          <Headphones className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Message Body Text */}
                  <p className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap">{msg.text}</p>
                  {memoryWarnings[msg.id] && (
                    <p role="status" className="rounded-lg border border-amber-500/20 bg-amber-500/[.06] px-2.5 py-2 text-[10px] leading-relaxed text-amber-200">
                      {memoryWarnings[msg.id]}
                    </p>
                  )}
                  {messageResearch[msg.id] && <MalviResearchMetadataView metadata={messageResearch[msg.id]} />}
                  {messageAssets[msg.id] && <MalviAssetResults {...messageAssets[msg.id]} />}

                  {/* Contextual Action Card Attachment */}
                  {msg.actionCommand && (
                    <div className="pt-1">
                      <div className="p-3 rounded-xl bg-slate-950/80 border border-cyan-500/30 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          {msg.actionCommand.type === 'navigate' ? (
                            <Zap className="w-4 h-4 text-cyan-400 shrink-0" />
                          ) : msg.actionCommand.type === 'langpretation' ? (
                            <LangpretationIcon size={16} glow={true} />
                          ) : msg.actionCommand.type === 'find_expert' ? (
                            <Stethoscope className="w-4 h-4 text-emerald-400 shrink-0" />
                          ) : (
                            <CreditCard className="w-4 h-4 text-emerald-400 shrink-0" />
                          )}
                          <div>
                            <div className="text-[11px] font-bold text-white">
                              {msg.actionCommand.type === 'navigate'
                                ? `Go to ${msg.actionCommand.target?.toUpperCase()}`
                                : msg.actionCommand.type === 'langpretation'
                                ? 'Enable Langpretation'
                                : msg.actionCommand.type === 'find_expert'
                                ? `Discover ${msg.actionCommand.category || 'Experts'}`
                                : 'Communication & Billing'}
                            </div>
                            <div className="text-[9px] text-slate-400">One-tap direct Nanivio action</div>
                          </div>
                        </div>

                        <button
                          onClick={() => handleExecuteAction(msg.actionCommand!)}
                          className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center gap-1 transition-all shrink-0"
                        >
                          <span>Take Me</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* High-Consequence Proposal Card (Fintech / Langpretation Confirmation) */}
                  {msg.proposal && (
                    <div className="pt-2">
                      <div
                        className={`p-3.5 rounded-xl border ${
                          msg.proposal.status === 'executed'
                            ? 'bg-emerald-950/40 border-emerald-500/40'
                            : msg.proposal.status === 'cancelled'
                            ? 'bg-slate-950/40 border-slate-700/60 opacity-60'
                            : 'bg-slate-950/90 border-amber-500/40 shadow-lg'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <div className="flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                            <span className="text-xs font-bold text-amber-300 uppercase tracking-wider">
                              {msg.proposal.title}
                            </span>
                          </div>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-900 border border-slate-800 text-slate-400">
                            {msg.proposal.status === 'executed'
                              ? '✓ Authorized'
                              : msg.proposal.status === 'cancelled'
                              ? 'Cancelled'
                              : 'Action Proposal'}
                          </span>
                        </div>

                        <p className="text-xs text-slate-300 mb-3">{msg.proposal.description}</p>

                        {/* Proposal Details breakdown */}
                        {msg.proposal.details && (
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-2 rounded-lg bg-slate-900/90 border border-slate-800 text-[11px] mb-3">
                            {msg.proposal.details.recipient && (
                              <div>
                                <span className="text-slate-500 block text-[9px]">Recipient:</span>
                                <span className="font-semibold text-slate-200">{msg.proposal.details.recipient}</span>
                              </div>
                            )}
                            {msg.proposal.details.amount && (
                              <div>
                                <span className="text-slate-500 block text-[9px]">Amount:</span>
                                <span className="font-semibold text-amber-300">
                                  {msg.proposal.details.amount} {msg.proposal.details.currency || 'USD'}
                                </span>
                              </div>
                            )}
                            {msg.proposal.details.channel && (
                              <div>
                                <span className="text-slate-500 block text-[9px]">Channel:</span>
                                <span className="font-semibold text-slate-200">{msg.proposal.details.channel}</span>
                              </div>
                            )}
                            {msg.proposal.details.fee !== undefined && (
                              <div>
                                <span className="text-slate-500 block text-[9px]">Platform Fee:</span>
                                <span className="font-semibold text-slate-300">${msg.proposal.details.fee}</span>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Proposal Actions */}
                        {msg.proposal.status !== 'executed' && msg.proposal.status !== 'cancelled' && (
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              onClick={() => handleConfirmProposal(msg.id, msg.proposal)}
                              className="flex-1 py-2 px-3 rounded-lg bg-gradient-to-r from-amber-500 to-emerald-500 hover:from-amber-400 hover:to-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 shadow-md transition-all"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Confirm &amp; Authorize</span>
                            </button>
                            <button
                              onClick={() => handleCancelProposal(msg.id)}
                              className="py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white font-medium text-xs transition-colors"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Suggested Follow-Up Action Chips */}
                  {msg.suggestedActions && msg.suggestedActions.length > 0 && (
                    <div className="pt-2 border-t border-slate-800/80 space-y-1">
                      <div className="text-[10px] text-slate-400 uppercase tracking-wider font-mono">Suggested follow-ups:</div>
                      <div className="flex flex-wrap gap-1.5">
                        {msg.suggestedActions.map((sug, i) => (
                          <button
                            key={i}
                            onClick={() => handleSendMessage(sug)}
                            className="text-[11px] px-2.5 py-1 rounded-full bg-slate-800/90 hover:bg-slate-700 border border-slate-700 hover:border-cyan-500/50 text-cyan-200 transition-all text-left"
                          >
                            {sug}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Message Bubble Footer: Mode tag, copy, voice replay, and timestamp */}
                  <div className="flex items-center justify-between gap-2 pt-1 text-[10px] text-slate-400 border-t border-slate-800/40">
                    <div className="flex items-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded bg-slate-950/60 border border-slate-800 text-[9px] flex items-center gap-1">
                        {msg.mode === 'voice' ? (
                          <>
                            <Mic className="w-2.5 h-2.5 text-cyan-400" />
                            <span>Voice</span>
                          </>
                        ) : (
                          <>
                            <MessageSquare className="w-2.5 h-2.5 text-slate-400" />
                            <span>Text</span>
                          </>
                        )}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => handleCopyMessageText(msg.id, msg.text)}
                        className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
                        title={copiedMsgId === msg.id ? 'Message copied' : 'Copy message'}
                        aria-label={copiedMsgId === msg.id ? 'Message copied' : 'Copy message'}
                      >
                        {copiedMsgId === msg.id ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                      {copiedMsgId === msg.id && <span role="status" className="sr-only">Message copied to clipboard.</span>}
                      <span className="text-[9px] text-slate-500 font-mono">
                        {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ))}

            {/* Real-Time Live Speech Recognition Interim Preview */}
            {isListening && interimTranscript && (
              <div className="flex gap-3 items-center justify-end">
                <div className="p-3.5 rounded-2xl rounded-tr-sm bg-emerald-950/80 border border-emerald-500/40 text-emerald-200 text-xs flex items-center gap-2 shadow-lg">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping shrink-0" />
                  <span className="italic">&ldquo;{interimTranscript}&rdquo;</span>
                </div>
              </div>
            )}

            {failedMessage && (
              <div role="alert" className="rounded-xl border border-amber-200/30 bg-amber-100/5 p-3 text-sm text-amber-100">
                <p>Malvi couldn’t answer this message. Your message is still available to retry.</p>
                {failedMessage.diagnostic && (
                  <div className="mt-2 break-words text-xs" aria-label="Malvi support details">
                    <p>{failedMessage.diagnostic.message}</p>
                    <p>Support code: {failedMessage.diagnostic.code}</p>
                    {failedMessage.diagnostic.reference && <p>Reference: {failedMessage.diagnostic.reference}</p>}
                  </div>
                )}
                <button type="button" disabled={isProcessing}
                  className="mt-2 min-h-10 rounded-lg border border-amber-200/40 px-3 font-medium disabled:opacity-50"
                  onClick={() => {
                    if (!isCurrentOwner()) return;
                    setMessages(previous=>previous.filter(message=>message.id!==failedMessage.id));
                    setInputText(failedMessage.text);setFailedMessage(null);
                  }}>
                  Restore message to retry
                </button>
              </div>
            )}
            {/* Live Thinking / Generating Bubble */}
            {isProcessing && (
              <div className="flex gap-3 items-center">
                <MalviAvatar size="sm" state="thinking" showBadge={false} />
                <div className="p-3.5 rounded-2xl rounded-tl-sm bg-slate-900 border border-slate-800 flex items-center gap-2 text-xs text-slate-300">
                  <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
                  <span>Malvi is thinking…</span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Contextual Topics / Quick Prompts Tray */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider px-1">
              Explore with Malvi
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {SUGGESTION_TOPICS.map((topic, idx) => {
                const Icon = topic.icon;
                return (
                  <div
                    key={idx}
                    className="bg-[#0b1322] border border-slate-800 hover:border-cyan-500/40 p-3 rounded-2xl space-y-2 transition-all"
                  >
                    <div className="flex items-center gap-2">
                      <div className={`p-1.5 rounded-lg border ${topic.color}`}>
                        <Icon className="w-3.5 h-3.5" />
                      </div>
                      <span className="text-xs font-bold text-white">{topic.category}</span>
                    </div>
                    <div className="space-y-1">
                      {topic.prompts.slice(0, 2).map((p, pIdx) => (
                        <button
                          key={pIdx}
                          onClick={() => handleSendMessage(p)}
                          className="w-full text-left text-[11px] text-slate-400 hover:text-cyan-300 truncate hover:underline flex items-center justify-between"
                        >
                          <span className="truncate">{p}</span>
                          <ChevronRight className="w-3 h-3 shrink-0 text-slate-600" />
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Input Bar & Voice Controls */}
          <div className="bg-[#0b1322] border border-slate-800 rounded-3xl p-3 sm:p-4 shadow-xl space-y-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
              className="flex items-center gap-2"
            >
              {/* Microphone Voice Recognition Toggle */}
              <button
                type="button"
                onClick={toggleSpeechRecognition}
                className={`p-3 rounded-2xl flex items-center justify-center transition-all ${
                  isListening
                    ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/40 animate-pulse'
                    : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700/80'
                }`}
                title={isListening ? 'Stop listening' : 'Start real-time voice speech recognition'}
              >
                {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>

              {/* Text Input */}
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={
                  isListening
                    ? 'Listening to your voice in real time...'
                    : `Speak or ask Malvi anything in ${currentLangObj.name} or English...`
                }
                className="flex-1 bg-slate-900/90 border border-slate-800 focus:border-cyan-500/80 focus:ring-1 focus:ring-cyan-500/40 rounded-2xl px-4 py-3 text-xs sm:text-sm text-white placeholder:text-slate-500 outline-none transition-all"
              />

              {/* Send Button */}
              <button
                type="submit"
                disabled={!inputText.trim() || isProcessing}
                className={`p-3 rounded-2xl flex items-center justify-center font-bold transition-all ${
                  inputText.trim() && !isProcessing
                    ? 'bg-gradient-to-r from-cyan-500 to-emerald-400 text-slate-950 hover:opacity-90 shadow-md shadow-cyan-500/20'
                    : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                }`}
                title="Send to Malvi"
              >
                <Send className="w-5 h-5" />
              </button>
            </form>

            <div className="flex items-center justify-between text-[10px] text-slate-500 px-2">
              <span>Real-Time Voice Loop • Hands-Free Conversation</span>
              <span className="font-mono">Voice Engine</span>
            </div>
          </div>
        </div>
      </div>
      )}

      {/* Persistent Chat History Review Modal */}
      <MalviChatHistoryModal
        isOpen={isHistoryModalOpen}
        onClose={() => setIsHistoryModalOpen(false)}
        messages={messages}
        onReplayVoice={(text) => speakText(text)}
        onClearHistory={handleResetConversation}
        onSelectPrompt={(text) => {
          handleSendMessage(text, 'text');
        }}
      />

      {/* Contextual Memory Layer Inspector Modal */}
      <MalviMemoryInspectorModal
        isOpen={isMemoryModalOpen}
        onClose={() => setIsMemoryModalOpen(false)}
        memory={currentMemorySnapshot}
        onSelectPrompt={(text) => {
          handleSendMessage(text, 'text');
        }}
      />

      {/* Malvi Subscription Hub Modal */}
      <MalviSubscriptionHub
        isOpen={isSubscriptionHubOpen}
        onClose={() => setIsSubscriptionHubOpen(false)}
        onSuccess={() => {
          setIsSubscriptionHubOpen(false);
          refreshBilling();
        }}
      />
    </div>
  );
};

