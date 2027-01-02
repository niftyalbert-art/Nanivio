import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Video } from 'lucide-react';
import { useNanivio } from '../../context/NanivioContext';
import { assistantRequest, deliverMalviAudio, malviLiveAvailability, parseMalviReferenceCitations, type MalviReferenceCitation, type LiveAvatarReadiness } from '../../lib/malviLiveClient';
import { startLocalMalviWakeWord, installLocalMalviWakeWordPack, LocalWakeWordError } from '../../lib/localMalviWakeWord';
import { getMalviLanguage, MALVI_LANGUAGES, malviLanguageCoverage } from '../../lib/malviLanguages';
import { malviPublicCopy } from '../../lib/malviPublicCopy';
import { realtimeClient } from '../../lib/realtimeClient';
import { MalviLiveOverlay } from './MalviLiveOverlay';
import { createMalviAvatarRenderer, prepareMalviAvatarRenderer, type MalviAvatarRenderer } from '../../lib/malviAvatarRenderer';
import { MalviVoicePlayback } from '../../lib/malviVoicePlayback';
import { malviAvatarSoundBlocked, playMalviAvatar, malviAvatarPlaybackFailure } from '../../lib/malviAvatarPlayback';
import { MALVI_AUDIO_QUEUE_MS, MALVI_AUDIO_QUEUE_PACKETS, MalviCaptionPlayer, estimatedMalviCaptionTrack, type MalviCaptionTrack } from '../../lib/malviSpeechTiming';
import { MalviAvatarPlayout } from '../../lib/malviAvatarPlayout';
import { MalviAvatarVideoGate } from '../../lib/malviAvatarVideoGate';
import { MalviAvatarStartup, MALVI_AVATAR_CONNECTION_TIMEOUT_MS, MALVI_AVATAR_FRAME_TIMEOUT_MS, type MalviAvatarConnectionStage } from '../../lib/malviAvatarStartup';
import { MalviBrainStartGate, sendMalviBrainStart } from '../../lib/malviBrainStart';
import MalviWakeControls from './MalviWakeControls';
import { NanivioMicEngine } from '../../lib/nanivioMic/NanivioMicEngine';
import { BrowserMicCapture, browserMicStreamId } from '../../lib/nanivioMic/BrowserMicCapture';
import { MalviUserTurnTranscript } from '../../lib/malviUserTurnTranscript';
import { NANIVIO_MIC_EVENTS } from '../../shared/nanivioMicProtocol';
import { parseMalviAssets, type MalviAssetResult } from '../../shared/malviInputTypes';
import { MalviSessionClock } from '../../lib/malviSessionClock';
import { MalviAllowanceClock } from '../../lib/malviAllowanceClock';
import { startMalviAvatarPresence } from '../../lib/malviAvatarPresence';
import { malviAllowanceIsUsedUp, openMalviSubscriptionPlans } from '../../lib/malviSubscriptionNavigation';
import { MalviPlaybackGuard } from '../../lib/malviPlaybackGuard';

type Phase = 'idle' | 'connecting' | 'connected' | 'error';
interface LiveControls {
  conversationLanguage: string;
  voiceProvider: 'elevenlabs' | 'gemini';
  saveVoice: (provider: 'elevenlabs' | 'gemini') => Promise<void>;
  voiceSaving: boolean;
  voiceFeedback: string;
  readiness: LiveAvatarReadiness | null;
  checkingReadiness: boolean;
  readinessError: string;
  notice: string;
  lastStartError: string | null;
  phase: Phase;
  wakeArmed: boolean;
  wakeChecking: boolean;
  wakeFeedback: string;
  wakePackRequired: boolean;
  wakePackInstalling: boolean;
  installWakePack: () => Promise<void>;
  start: (activation: 'manual' | 'wake-word') => Promise<void>;
  startVoiceTest: () => Promise<void>;
  startVoice: () => Promise<void>;
  armWake: () => Promise<void>;
  disarmWake: () => void;
  refresh: () => Promise<void>;
}
const LiveContext = createContext<LiveControls | null>(null);

export const MalviLiveAssistantProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser, appLanguage, activeTab, setPendingBillingAction, setActiveTab } = useNanivio();
  const [spokenLanguage, setSpokenLanguage] = useState<string | null>(null);
  const preferredLanguage = spokenLanguage || appLanguage || currentUser?.appLanguage || currentUser?.myLanguage || 'en';
  useEffect(() => { setSpokenLanguage(null); }, [appLanguage, currentUser?.id]);
  const languageRef = useRef(preferredLanguage);
  languageRef.current = preferredLanguage;
  const [rawReadiness, setReadiness] = useState<LiveAvatarReadiness | null>(null);
  const [checkingReadiness, setCheckingReadiness] = useState(true);
  const [readinessError, setReadinessError] = useState('');
  const readinessRequest = useRef(0);
  const [sessionVoice, setSessionVoice] = useState<'elevenlabs' | 'gemini' | null>(null);
  const voiceProvider = sessionVoice || rawReadiness?.speech?.provider || 'elevenlabs';
  const readiness = rawReadiness;
  const [voiceSaving, setVoiceSaving] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [lastStartError, setLastStartError] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [secondsRemaining, setSecondsRemaining] = useState(60);
  const [allowanceSecondsRemaining, setAllowanceSecondsRemaining] = useState<number | null>(null);
  const [allowanceUnavailable, setAllowanceUnavailable] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [brainReady, setBrainReady] = useState(false);
  const [microphoneOn, setMicrophoneOn] = useState(false);
  const [microphoneError, setMicrophoneError] = useState('');
  const [microphoneNotice, setMicrophoneNotice] = useState('');
  const [interrupted, setInterrupted] = useState(false);
  const [inputLevel, setInputLevel] = useState(0);
  const [hearingSpeech, setHearingSpeech] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const speakingRef = useRef(false);
  const [userTranscript, setUserTranscript] = useState('');
  const outputPending = useRef(false);
  const outputEndsAt = useRef(0);
  const microphoneWanted = useRef(false);
  const playbackGuard = useRef(new MalviPlaybackGuard());
  const [micReceiving, setMicReceiving] = useState(false);
  const userText = useRef(new MalviUserTurnTranscript());
  const captions = useRef<MalviCaptionPlayer | null>(null);
  if (!captions.current) captions.current = new MalviCaptionPlayer((text, playing) => {
    setCaption(text); setSpeaking(playing);
    speakingRef.current = playing;
    outputPending.current = playing;
    if (!playing) outputEndsAt.current = 0;
    if (playing) setProcessing(false);
  });
  const [referenceStatus, setReferenceStatus] = useState('idle');
  const [references, setReferences] = useState<MalviReferenceCitation[]>([]);
  const [searchSuggestions, setSearchSuggestions] = useState('');
  const [liveAssets, setLiveAssets] = useState<MalviAssetResult | null>(null);
  const [memoryFeedback, setMemoryFeedback] = useState('');
  const [unavailableSources, setUnavailableSources] = useState<string[]>([]);
  const [wakeArmed, setWakeArmed] = useState(false);
  const [wakeChecking, setWakeChecking] = useState(false);
  const [wakeFeedback, setWakeFeedback] = useState('');
  const [wakePackRequired, setWakePackRequired] = useState(false);
  const [wakePackInstalling, setWakePackInstalling] = useState(false);
  const wakeReadiness = useRef(readiness);
  wakeReadiness.current = readiness;
  const [activeLanguage, setActiveLanguage] = useState<string | null>(null);
  const [voiceOnly, setVoiceOnly] = useState(false);
  const voiceMode = useRef(false);
  const playback = useRef<MalviVoicePlayback | null>(null);
  const pendingAudio = useRef<{ audio: string; track: MalviCaptionTrack } | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const videoGate = useRef<MalviAvatarVideoGate | null>(null);
  const avatarStartup = useRef<MalviAvatarStartup | null>(null);
  const avatarPlayout = useRef<MalviAvatarPlayout | null>(null);
  const removeVideoListeners = useRef<(() => void) | null>(null);
  const mediaReady = useRef(false);
  const avatarAcceptingAudio = useRef(false);
  const startupAudio = useRef<any[]>([]);
  const receiveBrainAudio = useRef<((payload: any) => void) | null>(null);
  const sdk = useRef<MalviAvatarRenderer | null>(null);
  const stopAvatarPresence = useRef<(() => void) | null>(null);
  const sessionId = useRef<string | null>(null);
  const brainStartGate = useRef(new MalviBrainStartGate());
  const brainReadyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const micEngine = useRef<NanivioMicEngine | null>(null);
  const microphoneCapture = useRef<BrowserMicCapture | null>(null);
  const stopWake = useRef<(() => void) | null>(null);
  const wakeController = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const deadline = useRef(0);
  const sessionClock = useRef(new MalviSessionClock());
  const allowanceClock = useRef(new MalviAllowanceClock());
  const busy = useRef(false);
  const cleanupBarrier = useRef<Promise<unknown>>(Promise.resolve());
  const interruptAckTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);
  const stopMicrophone = useCallback(() => {
    const engine = micEngine.current; micEngine.current = null;
    engine?.stop();
    microphoneCapture.current?.stop(); microphoneCapture.current = null;
    setMicrophoneOn(false);
    setInputLevel(0); setMicReceiving(false); setHearingSpeech(false);
  }, []);
  const disarmWake = useCallback(() => {
    wakeController.current?.abort(); wakeController.current = null;
    stopWake.current?.(); stopWake.current = null; setWakeArmed(false);
    setWakeChecking(false); setWakeFeedback('Local wake listening is off.'); setNotice('');
  }, []);

  const clearBrainReadyTimer = useCallback(() => {
    if (brainReadyTimer.current !== null) clearTimeout(brainReadyTimer.current);
    brainReadyTimer.current = null;
  }, []);

  const cleanup = useCallback(async () => {
    const live = sdk.current, id = sessionId.current;
    brainStartGate.current.reset();
    clearBrainReadyTimer();
    stopAvatarPresence.current?.(); stopAvatarPresence.current=null;
    allowanceClock.current.reset(); setAllowanceSecondsRemaining(null); setAllowanceUnavailable(false);
    microphoneWanted.current = false;
    if (interruptAckTimer.current) clearTimeout(interruptAckTimer.current);
    interruptAckTimer.current = null;
    playbackGuard.current.cancel();
    outputPending.current = false;
    outputEndsAt.current = 0;
    speakingRef.current = false;
    setInterrupted(false); setMicrophoneNotice('');
    stopMicrophone();
    captions.current?.cancel();
    avatarPlayout.current?.close(); avatarPlayout.current = null;
    setProcessing(false); setUserTranscript(''); userText.current.reset();
    videoGate.current?.cancel(); videoGate.current = null;
    avatarStartup.current?.cancel(); avatarStartup.current = null;
    playback.current?.close(); playback.current = null; pendingAudio.current = null;
    avatarAcceptingAudio.current = false; startupAudio.current = [];
    if (id) realtimeClient.send('malvi:brain_stop', { sessionId: id });
    sdk.current = null; sessionId.current = null; deadline.current = 0; sessionClock.current.reset(); mediaReady.current = false;
    setActiveLanguage(null);
    setSessionVoice(null);
    const video = videoRef.current;
    if (video) { video.pause(); video.srcObject = null; }
    const pendingCleanup = Promise.allSettled([
      cleanupBarrier.current,
      live ? live.stop() : Promise.resolve(),
      id ? assistantRequest(`/session/${id}/end`, {}, true) : Promise.resolve(),
    ]);
    cleanupBarrier.current = pendingCleanup;
    await pendingCleanup;
  }, [stopMicrophone, clearBrainReadyTimer]);

  const close = useCallback(() => {
    generation.current++; busy.current = false; disarmWake();
    void cleanup();
    setPhase('idle'); setError(null); setAudioBlocked(false); setBrainReady(false);
  }, [cleanup, disarmWake]);
  const fail = useCallback((message: string) => {
    generation.current++; busy.current = false; void cleanup();
    if (mounted.current) { setError(message); setLastStartError(message); setPhase('error'); }
  }, [cleanup]);
  const sendBrainStart = useCallback((type: string, payload: { sessionId: string; language: string }) => {
    const sent = realtimeClient.send(type, payload) === true;
    if (sent) {
      brainStartGate.current.sent(payload.sessionId);
      clearBrainReadyTimer();
      brainReadyTimer.current = setTimeout(() => {
        if (sessionId.current === payload.sessionId) {
          fail('The conversation connection did not confirm that audio was ready. Start a new conversation to retry. Support code: STARTUP_BRAIN_READY.');
        }
      }, 15_000);
    }
    return sent;
  }, [clearBrainReadyTimer, fail]);
  const stopOutput = useCallback((waitForAcknowledgement = false) => {
    if (interruptAckTimer.current) clearTimeout(interruptAckTimer.current);
    interruptAckTimer.current = null;
    playbackGuard.current.cancel(waitForAcknowledgement);
    if (waitForAcknowledgement) interruptAckTimer.current = setTimeout(() => {
      if (playbackGuard.current.blocked) fail('Malvi did not confirm the interruption. Your conversation has stopped; reconnect when online.');
    }, 4000);
    outputPending.current = false;
    outputEndsAt.current = 0;
    speakingRef.current = false;
    startupAudio.current = [];
    pendingAudio.current = null;
    captions.current?.cancel();
    avatarPlayout.current?.cancel();
    videoGate.current?.cancel();
    playback.current?.interrupt();
    setProcessing(false);
    setSpeaking(false);
    setInterrupted(true);
    try { sdk.current?.interrupt(); }
    catch { fail('Malvi’s interrupted speech could not be stopped safely. Start a new conversation.'); }
  }, [fail]);
  useEffect(() => {
    const check = () => {
      const id = sessionId.current;
      if (document.visibilityState !== 'visible' || !id) return;
      void assistantRequest(`/session/${id}/clock`).then(data => {
        if (sessionId.current === id) sessionClock.current.update(data);
      }).catch(() => {
        if (sessionId.current === id) fail('Your conversation could not be confirmed after returning to the app. Start a new conversation when connected.');
      });
    };
    document.addEventListener('visibilitychange',check);
    return () => document.removeEventListener('visibilitychange',check);
  },[fail]);
  useEffect(() => {
    const changed = (event: Event) => {
      if ((event as CustomEvent).detail?.enabled === false) close();
    };
    window.addEventListener('nanivio:malvi-memory-change', changed);
    return () => window.removeEventListener('nanivio:malvi-memory-change', changed);
  }, [close]);
  const attachVideo = useCallback((video: HTMLVideoElement | null) => {
    removeVideoListeners.current?.();
    removeVideoListeners.current = null;
    const previous = videoRef.current;
    if (previous && previous !== video) { previous.pause(); previous.srcObject = null; }
    videoRef.current = video;
    if (!video) return;
    const checkSound = () => {
      if (videoRef.current === video && sdk.current && mediaReady.current) {
        const blocked = malviAvatarSoundBlocked(video);
        setAudioBlocked(blocked);
        if (!blocked) {
          try { avatarPlayout.current?.attach(video); }
          catch (error) { setMicrophoneError(error instanceof Error ? error.message : 'Live subtitle playback monitoring is unavailable.'); }
        }
      }
    };
    const videoFailed = () => {
      if (videoRef.current === video && sdk.current && mediaReady.current)
        fail('Malvi’s live video stopped playing. Reconnect to start a new conversation.');
    };
    const events = ['volumechange', 'playing', 'pause'] as const;
    events.forEach(event => video.addEventListener(event, checkSound));
    video.addEventListener('error', videoFailed);
    removeVideoListeners.current = () => {
      events.forEach(event => video.removeEventListener(event, checkSound));
      video.removeEventListener('error', videoFailed);
    };
    if (!sdk.current || !mediaReady.current) return;
    try {
      sdk.current.attach(video);
      avatarStartup.current?.observe(video);
      void playMalviAvatar(video).then(checkSound).catch(error => {
        if (videoRef.current !== video || !sdk.current || !mediaReady.current) return;
        const message = malviAvatarPlaybackFailure(error);
        if (message) fail(message);
        else setAudioBlocked(malviAvatarSoundBlocked(video));
      });
    } catch (error) {
      fail(error instanceof Error ? error.message : 'The live video could not be attached.');
    }
  }, [fail]);
  const refresh = useCallback(async () => {
    const id = ++readinessRequest.current;
    const isCurrent = () => mounted.current && id === readinessRequest.current;
    setCheckingReadiness(true);
    setReadinessError('');
    try {
      const status: LiveAvatarReadiness = await assistantRequest('/status');
      if (typeof status.configured !== 'boolean' || typeof status.enabled !== 'boolean'
        || (status.speech && !Array.isArray(status.speech.supportedLanguages))) {
        throw new Error('Malvi Live returned an incomplete setup check.');
      }
      if (isCurrent()) setReadiness(status);
    } catch (err) {
      if (!isCurrent()) return;
      setReadiness(null);
      setReadinessError(err instanceof Error && err.name !== 'TimeoutError' && !(err instanceof TypeError)
        ? err.message : 'The setup check could not reach the Malvi Live backend.');
    } finally {
      if (isCurrent()) setCheckingReadiness(false);
    }
  }, []);
  useEffect(() => {
    const isCurrent = (payload: any) => Boolean(payload?.sessionId && payload.sessionId === sessionId.current);
    const offReady = realtimeClient.on('malvi:brain_ready', (payload) => {
      if (isCurrent(payload)) {
        clearBrainReadyTimer();
        setActiveLanguage(payload.language || languageRef.current);
        if (payload.speechProvider === 'gemini' || payload.speechProvider === 'elevenlabs') setSessionVoice(payload.speechProvider);
        setBrainReady(true);
        if (voiceMode.current) setPhase('connected');
        setCaption('');
      }
    });
    const handleAudio = (payload: any) => {
      if (!isCurrent(payload) || playbackGuard.current.blocked || (payload.language && payload.language !== languageRef.current)) return;
      const outputIsCurrent = playbackGuard.current.checkpoint();
      const turnEnd = payload.avatarTurnEnd === true;
      if (!turnEnd) {
        outputPending.current = true;
        const durationMs = Number.isFinite(payload.durationMs) && payload.durationMs > 0 ? payload.durationMs : 0;
        outputEndsAt.current = Math.max(Date.now(), outputEndsAt.current) + durationMs + 600;
        setInterrupted(false);
      }
      if (!voiceMode.current && !avatarAcceptingAudio.current) {
        if (startupAudio.current.length >= MALVI_AUDIO_QUEUE_PACKETS || startupAudio.current.reduce((ms, packet) => ms + packet.durationMs, 0) + payload.durationMs > MALVI_AUDIO_QUEUE_MS) {
          fail('Malvi’s avatar did not become ready before the voice startup queue filled.'); return;
        }
        startupAudio.current.push(payload);
        return;
      }
      try {
        if (turnEnd) {
          const avatar = sdk.current;
          if (!voiceMode.current && avatar) {
            // Keep EOF behind all queued PCM, including startup packets. It
            // closes input, not playback: captions remain driven by heard audio.
            videoGate.current?.complete(() => {
              if (sdk.current === avatar && isCurrent(payload) && outputIsCurrent())
                avatar.finishAudio?.();
            });
          }
          return;
        }
        if (!voiceMode.current && !sdk.current) return;
        const track = captions.current!.enqueue(payload.speechProvider === 'gemini' && payload.captionTiming === 'estimated'
          ? estimatedMalviCaptionTrack(payload.text, payload.durationMs, payload.speechDurationMs, payload.streaming === true)
          : { alignment: payload.alignment, durationMs: payload.durationMs });
        setProcessing(true);
        if (voiceMode.current && playback.current) {
          deliverMalviAudio({ repeatAudio: audio => {
            void playback.current?.play(audio, {
              onStart: clock => captions.current?.start(clock, track),
              onEnd: () => captions.current?.finish(track),
            }).catch(() => {
              if (isCurrent(payload) && outputIsCurrent()) { pendingAudio.current = { audio, track }; setAudioBlocked(true); }
            });
          } }, payload);
        } else if (sdk.current) {
          const avatar = sdk.current;
          videoGate.current?.enqueue(payload.durationMs, () => {
            if (sdk.current !== avatar || !isCurrent(payload) || !outputIsCurrent()) return;
            avatarPlayout.current?.enqueue(track, payload.pcm24k);
            deliverMalviAudio(avatar, payload);
          });
        }
        else return;
      } catch {
        captions.current?.cancel(); avatarPlayout.current?.cancel(); videoGate.current?.cancel(); setProcessing(false);
        if (!voiceMode.current) fail('Malvi’s live voice could not be delivered to the avatar. Reconnect to retry.');
        else setMicrophoneError('Malvi’s voice audio could not be played.');
      }
    };
    receiveBrainAudio.current = handleAudio;
    const offAudio = realtimeClient.on('malvi:brain_audio', handleAudio);
    const offTurnEnd = realtimeClient.on('malvi:brain_turn_end', payload =>
      handleAudio({ ...payload, avatarTurnEnd: true, durationMs: 0 }));
    const offCaption = realtimeClient.on('malvi:brain_caption', (payload) => {
      if (!isCurrent(payload) || (payload.language && payload.language !== languageRef.current) || typeof payload.text !== 'string') return;
      if (payload.role === 'user') {
        setUserTranscript(userText.current.append(payload.text));
      } else if (payload.role === 'assistant') {
        if (playbackGuard.current.blocked) return;
        userText.current.assistantReply();
        outputPending.current = true;
        outputEndsAt.current = Math.max(outputEndsAt.current, Date.now() + 4000);
        // Brain tokens arrive before TTS; only playback may expose their text.
        setProcessing(true);
      }
    });
    const offActivity = realtimeClient.on('malvi:brain_activity', (payload) => {
      // Concurrent real-input renewals may arrive out of order.
      if (isCurrent(payload) && Number.isFinite(payload.idleDeadline)) {
        deadline.current = Math.max(deadline.current, payload.idleDeadline);
        sessionClock.current.update(payload);
      }
    });
    const offSources = realtimeClient.on('malvi:brain_sources', (payload) => {
      if (!isCurrent(payload)) return;
      if (payload.assets) {
        const assets = parseMalviAssets(payload.assets);
        if (assets) {
          setLiveAssets(assets);
          window.dispatchEvent(new CustomEvent('nanivio:malvi-assets', { detail: assets }));
        }
        return;
      }
      if (['searching', 'complete', 'empty', 'unavailable'].includes(payload.status)) setReferenceStatus(payload.status);
      setReferences(parseMalviReferenceCitations(payload.results));
      setSearchSuggestions(typeof payload.searchSuggestions === 'string' ? payload.searchSuggestions.slice(0,50000) : '');
      setUnavailableSources(Array.isArray(payload.unavailable)
        ? payload.unavailable.filter((source: unknown) => ['Wikipedia', 'Wikidata', 'arXiv', 'PubMed'].includes(String(source)))
        : []);
    });
    const offMemory = realtimeClient.on('malvi:brain_memory', payload => {
      if (isCurrent(payload) && typeof payload.message === 'string') setMemoryFeedback(payload.message);
    });
    const offError = realtimeClient.on('malvi:brain_error', (payload) => {
      if (isCurrent(payload) && typeof payload.message === 'string') {
        fail(payload.message);
      }
    });
    const offInterrupted = realtimeClient.on('malvi:brain_interrupted', payload => {
      if (isCurrent(payload)) {
        stopOutput();
        playbackGuard.current.acknowledge();
      }
    });
    const offLanguage = realtimeClient.on('malvi:brain_language', payload => {
      if (!isCurrent(payload) || typeof payload.language !== 'string') return;
      try { getMalviLanguage(payload.language); } catch { return; }
      // The server-confirmed spoken preference must reach playback filters before
      // the next audio packet, without changing the entire app's language.
      languageRef.current = payload.language;
      if (payload.source === 'voice') setSpokenLanguage(payload.language);
      if (payload.source === 'voice') {
        const pair = Array.isArray(payload.interpreterPair) ? payload.interpreterPair : null;
        setNotice(pair ? `Interpreting ${pair.map((code: string) => getMalviLanguage(code).name).join(' ↔ ')}. Speak one at a time; shared interpretation is not saved to account memory.`
          : `Speaking ${getMalviLanguage(payload.language).name}.`);
      }
      setActiveLanguage(payload.language);
      setBrainReady(true);
      setCaption(''); setUserTranscript(''); userText.current.reset();
    });
    const offLanguageError = realtimeClient.on('malvi:brain_language_error', payload => {
      if (isCurrent(payload)) fail(typeof payload.message === 'string' ? payload.message : 'The selected language could not be applied. Start a new conversation.');
    });
    const offConnectionLost = realtimeClient.on('connection:lost', () => {
      // The existing start loop waits for authenticated reconnect before
      // sending anything. Do not tear down the reserved session before then.
      if (brainStartGate.current.shouldStop(sessionId.current)) fail('The conversation connection was interrupted. Your microphone has stopped. Tap below to start a new conversation. Support code: REALTIME_DISCONNECTED.');
    });
    return () => { offConnectionLost(); offReady(); offAudio(); offTurnEnd(); offCaption(); offActivity(); offSources(); offMemory(); offError(); offLanguage(); offLanguageError(); offInterrupted(); };
  }, [stopOutput, fail, clearBrainReadyTimer]);

  useEffect(() => {
    const id = sessionId.current;
    if (!id || !brainReady || !activeLanguage || activeLanguage === preferredLanguage) return;
    try {
      const language = getMalviLanguage(preferredLanguage);
      // Keep the same microphone and brain connection across a language update.
      // The server changes the selected language in-place; capture is not a turn toggle.
      stopOutput();
      setBrainReady(false);
      setCaption('');
      realtimeClient.send('malvi:brain_language', { sessionId: id, language: language.code });
    } catch (error) {
      fail(error instanceof Error ? error.message : 'Choose a valid language for Malvi.');
    }
  }, [preferredLanguage, activeLanguage, brainReady, stopOutput, fail]);

  useEffect(() => {
    if (phase !== 'connected' || brainReady || !activeLanguage || activeLanguage === preferredLanguage) return;
    const timer = window.setTimeout(() => fail('Malvi’s language update was not acknowledged. Start a new conversation to use your selected language.'), 12_000);
    return () => window.clearTimeout(timer);
  }, [phase, brainReady, activeLanguage, preferredLanguage, fail]);

  const startMicrophone = useCallback(async () => {
    if (micEngine.current) return;
    const id = sessionId.current;
    if (!id || !brainReady) return;
    setMicrophoneError(''); setMicrophoneNotice('');
    let streamId: string;
    try { streamId = browserMicStreamId(); }
    catch (error) { setMicrophoneError(error instanceof Error ? error.message : 'Nanivio Mic could not start securely.'); return; }
    const engine = new NanivioMicEngine({
      sessionId: id, streamId,
      capture: microphoneCapture.current ?? (microphoneCapture.current = new BrowserMicCapture()),
      transport: {
        send: (type, payload) => realtimeClient.send(type, payload) === true,
        subscribe: listener => realtimeClient.on(NANIVIO_MIC_EVENTS.status, listener),
      },
      onState: snapshot => {
        if (micEngine.current !== engine || sessionId.current !== id || !mounted.current) return;
        setMicrophoneOn(snapshot.captureActive);
        setMicReceiving(snapshot.serverReceiving);
        setInputLevel(snapshot.level);
        setHearingSpeech(snapshot.state === 'hearing');
        setMicrophoneNotice(snapshot.warning);
        if (snapshot.error) {
          microphoneWanted.current = false;
          microphoneCapture.current = null;
          setProcessing(false);
          setMicrophoneError(snapshot.error); micEngine.current = null;
        }
      },
      onSpeechStart: () => { setProcessing(false); },
      onSpeechEnd: () => setProcessing(true),
      canInterrupt: () => {
        if (!outputPending.current || playbackGuard.current.blocked) return false;
        if (speakingRef.current) return true;
        if (Date.now() < outputEndsAt.current) return true;
        // If playback caption tracking is unavailable (e.g. Safari/iOS without
        // captureStream), expire outputPending once the projected playback ends
        // so later user speech never triggers phantom barge-ins.
        outputPending.current = false;
        return false;
      },
      onBargeIn: () => {
        if (micEngine.current !== engine || sessionId.current !== id) return;
        stopOutput(true);
        if (!realtimeClient.send('malvi:brain_interrupt', { sessionId: id, reason: 'barge-in' })) {
          fail('The interruption could not reach Malvi. Your conversation has stopped; reconnect when online.');
        }
      },
    });
    micEngine.current = engine;
    await engine.start();
  }, [brainReady, stopOutput, fail]);
  const toggleMicrophone = useCallback(async () => {
    if (micEngine.current) {
      microphoneWanted.current = false;
      stopMicrophone();
      setProcessing(false); setMicrophoneNotice('');
      return;
    }
    microphoneWanted.current = true;
    await startMicrophone();
  }, [startMicrophone, stopMicrophone]);
  useEffect(() => {
    if (phase === 'connected' && brainReady && microphoneWanted.current && !micEngine.current) {
      void startMicrophone();
    }
  }, [phase, brainReady, startMicrophone]);
  useEffect(() => {
    mounted.current = true;
    setReadiness(null);
    setLastStartError(null);
    return () => {
      mounted.current = false; readinessRequest.current++; generation.current++; busy.current = false;
      wakeController.current?.abort(); wakeController.current = null;
      stopWake.current?.(); stopWake.current = null; void cleanup();
    };
  }, [cleanup, currentUser?.id]);
  useEffect(() => {
    if (activeTab && activeTab !== 'malvi') return;
    void refresh();
    const recheckWhenOnline = () => { if (!busy.current && !sessionId.current) void refresh(); };
    window.addEventListener('online', recheckWhenOnline);
    return () => window.removeEventListener('online', recheckWhenOnline);
  }, [activeTab, refresh, currentUser?.id]);

  const start = useCallback(async (activation: 'manual' | 'wake-word') => {
    if (busy.current || sdk.current || sessionId.current) return;
    voiceMode.current = false; setVoiceOnly(false);
    busy.current = true;
    const run = ++generation.current;
    setError(null); setLastStartError(null); setCaption('Connecting your live avatar and selected brain provider.');
    setBrainReady(false); setMicrophoneError(''); setMicrophoneOn(false);
    setReferenceStatus('idle'); setReferences([]); setUnavailableSources([]); setSearchSuggestions(''); setMemoryFeedback(''); setLiveAssets(null);
    setSecondsRemaining(60); setAudioBlocked(false); setPhase('connecting');
    let stage = 'STARTUP_BROWSER';
    try {
      disarmWake(); setInterrupted(false);
      playbackGuard.current.cancel();
      microphoneWanted.current = true;
      const capture = microphoneCapture.current = new BrowserMicCapture();
      void capture.prepare().catch(() => {}); // No microphone access until the conversation is connected.
      // Overlap code download with the owned-session request; never start a second provider session.
      void prepareMalviAvatarRenderer(readiness?.renderer).catch(() => {});
      realtimeClient.connect();
      videoGate.current = new MalviAvatarVideoGate(() => videoRef.current, fail);
      const observer = new MalviAvatarPlayout(
        (track, clock) => captions.current?.start(clock, track),
        track => captions.current?.finish(track),
        message => { captions.current?.cancel(); setMicrophoneError(message); },
      );
      avatarPlayout.current = observer;
      // Caption monitoring is optional; a suspended AudioContext must not hold
      // the provider session and SDK download behind its resume promise.
      void observer.resume().catch(error => {
        if (run === generation.current && mounted.current)
          setMicrophoneError(error instanceof Error ? error.message : 'Live subtitle playback monitoring is unavailable.');
      });
      // No token exchange, SDK download, WebRTC, or provider audio before activation.
      stage = 'STARTUP_LANGUAGE';
      const language = getMalviLanguage(languageRef.current);
      stage = 'STARTUP_SESSION_REQUEST';
      const sessionRequest = assistantRequest('/session', { activation, language: language.code }).then(async info => {
        if (run !== generation.current || !mounted.current) {
          await assistantRequest(`/session/${info.id}/end`, {}, true).catch(() => {});
          return info;
        }
        sessionId.current = info.id; deadline.current = info.idleDeadline; sessionClock.current.update(info);
        // Begin the brain as soon as the owned session exists, not after the
        // much larger renderer bundle has downloaded.
        void sendMalviBrainStart(sendBrainStart,
          { sessionId: info.id, language: language.code },
          () => run === generation.current && mounted.current && sessionId.current === info.id,
        ).catch(error => {
          if (run === generation.current && mounted.current) fail(error instanceof Error ? error.message : 'Malvi’s conversation connection could not open.');
        });
        return info;
      });
      const info = await sessionRequest;
      if (run !== generation.current || !mounted.current) return;
      stage = 'STARTUP_RENDERER';
      const live = await createMalviAvatarRenderer(info);
      if (run !== generation.current || !mounted.current) { await live.stop(); return; }
      const connectionStage = (): MalviAvatarConnectionStage => !live.sessionId
        ? 'STARTUP_PROVIDER_REQUEST' : mediaReady.current
          ? 'STARTUP_CONTROL_CHANNEL' : 'STARTUP_MEDIA_CONNECTION';
      // Network initialization and decoded-frame readiness have separate,
      // bounded budgets; neither admits microphone capture or early speech.
      avatarStartup.current = new MalviAvatarStartup(() => {
        if (run !== generation.current || !mounted.current || !sdk.current) return;
        avatarAcceptingAudio.current = true;
        setPhase('connected'); setCaption('');
        const queued = startupAudio.current.splice(0);
        for (const audio of queued) receiveBrainAudio.current?.(audio);
      }, message => { if (run === generation.current && mounted.current) fail(message); },
      MALVI_AVATAR_FRAME_TIMEOUT_MS, { timeoutMs: MALVI_AVATAR_CONNECTION_TIMEOUT_MS, stage: connectionStage });
      sdk.current = live;
      live.on('speech-start', () => {
        if (run === generation.current) avatarPlayout.current?.providerStart();
      });
      live.on('speech-end', () => {
        if (run === generation.current) avatarPlayout.current?.providerEnd();
      });
      live.on('ready', () => {
        if (run !== generation.current) return;
        mediaReady.current = true;
        attachVideo(videoRef.current);
      });
      live.on('closed', () => {
        if (run === generation.current) {
          fail('The live avatar connection ended. Your microphone has stopped. Tap below to start a new conversation. Support code: AVATAR_CONNECTION_CLOSED.');
        }
      });
      // Brain startup is already in progress. The bounded early speech queue
      // still waits for actual renderer playback; no microphone is opened here.
      stage = connectionStage();
      const starting = live.start().then(async () => {
        if (run !== generation.current) await live.stop();
      });
      let connectionTimeout: ReturnType<typeof setTimeout>;
      try {
        await Promise.race([starting, new Promise<never>((_, reject) => {
          connectionTimeout = setTimeout(() => reject(new Error(
            `Malvi’s live connection did not finish starting. Support code: ${connectionStage()}.`,
          )), MALVI_AVATAR_CONNECTION_TIMEOUT_MS);
        })]);
      } finally { clearTimeout(connectionTimeout!); }
      // User audio belongs to our backend, not the provider-managed voice chat.
      if (run !== generation.current) { await live.stop(); return; }
      // Provider presence is separate from conversation activity. In LITE mode
      // user speech goes to our brain, not to the renderer's voice chat.
      stopAvatarPresence.current?.();
      stopAvatarPresence.current=startMalviAvatarPresence({
        isAuthorized:()=>mounted.current && run===generation.current &&
          sdk.current===live && sessionId.current===info.id &&
          (sessionClock.current.secondsRemaining()??0)>0,
        keepAlive:()=>live.keepAlive(),
        onFailure:()=>console.warn('[Malvi] Avatar connection check failed; retrying within the existing session.'),
      });
      avatarStartup.current?.started();
      busy.current = false;
    } catch (err) {
      if (run === generation.current) {
        const message = err instanceof Error && err.message ? err.message : 'Unable to connect the live avatar.';
        fail(message.includes('Support code:') ? message : `${message} Support code: ${stage}.`);
      }
    }
  }, [attachVideo, disarmWake, fail, readiness?.renderer, sendBrainStart]);

  const startVoiceTest = useCallback(async (customer = false) => {
    if (busy.current || sessionId.current || sdk.current) return;
    busy.current = true;
    const run = ++generation.current;
    playbackGuard.current.cancel();
    microphoneWanted.current = true;
    const capture = microphoneCapture.current = new BrowserMicCapture();
    void capture.prepare().catch(() => {});
    setInterrupted(false);
    voiceMode.current = true; setVoiceOnly(true);
    disarmWake(); setError(null); setLastStartError(null); setBrainReady(false); setActiveLanguage(null);
    setMicrophoneError(''); setMicrophoneOn(false); setAudioBlocked(false);
    setReferences([]); setReferenceStatus('idle'); setUnavailableSources([]); setSearchSuggestions(''); setMemoryFeedback(''); setLiveAssets(null);
    setSecondsRemaining(60); setPhase('connecting');
    setCaption('Connecting your voice conversation. No avatar session will be started.');
    try {
      // Unlock browser playback within the explicit user gesture, before HTTP.
      playback.current = new MalviVoicePlayback();
      await playback.current.resume();
      if (run !== generation.current) return;
      const language = getMalviLanguage(languageRef.current);
      realtimeClient.connect();
      const info = await assistantRequest(customer ? '/voice' : '/voice-session', { activation: 'manual', language: language.code });
      if (run !== generation.current || !mounted.current) {
        await assistantRequest(`/session/${info.id}/end`, {}, true).catch(() => {});
        return;
      }
      sessionId.current = info.id; deadline.current = info.idleDeadline; sessionClock.current.update(info);
      if (!await sendMalviBrainStart(sendBrainStart,
        { sessionId: info.id, language: language.code },
        () => run === generation.current && mounted.current && sessionId.current === info.id)) return;
      busy.current = false;
    } catch (error) {
      if (run === generation.current) fail(error instanceof Error ? error.message : 'The voice conversation could not start.');
    }
  }, [disarmWake, fail, sendBrainStart]);

  useEffect(() => {
    if (phase !== 'connecting' || !voiceOnly) return;
    const timeout = setTimeout(() => {
      if (!brainStartGate.current.shouldStop(sessionId.current)) {
        fail('Your voice conversation could not connect within 20 seconds. It has been stopped. Support code: STARTUP_VOICE_CONNECTION.');
      }
    }, 20_000);
    return () => clearTimeout(timeout);
  }, [phase, voiceOnly, fail]);

  const armWake = useCallback(async () => {
    if (wakeController.current || wakeChecking || wakeArmed || busy.current || sdk.current) return;
    const controller = new AbortController();
    wakeController.current = controller;
    if (phase === 'error') { setPhase('idle'); setError(null); }
    setWakeChecking(true); setNotice(''); setWakeFeedback('Checking browser support and starting local microphone listening…');
    const run = generation.current;
    try {
      const stop = await startLocalMalviWakeWord(
        () => {
          if (controller.signal.aborted || !mounted.current) return;
          wakeController.current = null; stopWake.current = null; setWakeArmed(false); setWakeChecking(false);
          if (!wakeReadiness.current?.enabled || !wakeReadiness.current?.configured) {
            setWakeFeedback('“Malvi” was detected locally, but the live assistant is not ready. Complete the setup shown below, then enable local listening again. No provider session was started.');
            return;
          }
          void start('wake-word');
        },
        message => {
          if (controller.signal.aborted || !mounted.current) return;
          wakeController.current = null; stopWake.current = null; setWakeArmed(false); setWakeChecking(false); setWakeFeedback(message);
        },
        controller.signal,
        state => {
          if (controller.signal.aborted || !mounted.current) return;
          setWakeArmed(state === 'listening');
          setWakeChecking(state === 'restarting');
          setWakeFeedback(state === 'listening'
            ? 'Enabled — Listening locally for “Malvi”, “Hey Malvi”, or “Nanivio”. Tap Enabled again to turn it off. No avatar connection is running.'
            : 'Restarting local microphone listening… You can cancel wake setup.');
        },
      );
      if (controller.signal.aborted || run !== generation.current || !mounted.current) { stop(); return; }
      setWakePackRequired(false);
      stopWake.current = stop; setWakeArmed(true);
    } catch (err) {
      if (!controller.signal.aborted && mounted.current) {
        wakeController.current = null;
        setWakePackRequired(err instanceof LocalWakeWordError && err.code === 'PACK_REQUIRED');
        setWakeFeedback(err instanceof Error ? err.message : 'On-device wake-word listening is unavailable.');
      }
    } finally { if (mounted.current && !controller.signal.aborted) setWakeChecking(false); }
  }, [start, wakeArmed, wakeChecking, phase]);

  const installWakePack = useCallback(async () => {
    if (wakePackInstalling) return;
    setWakePackInstalling(true);
    setWakeFeedback('Installing the English on-device speech pack. Your browser may request confirmation.');
    try {
      const installed = await installLocalMalviWakeWordPack();
      if (!mounted.current) return;
      setWakePackRequired(!installed);
      setWakeFeedback(installed ? 'Local speech pack installed. Tap Enable local wake word to begin listening.' : 'The speech pack could not be installed. You can still start Malvi manually.');
    } catch (error) {
      if (mounted.current) setWakeFeedback(error instanceof Error ? error.message : 'The local speech pack could not be installed.');
    } finally { if (mounted.current) setWakePackInstalling(false); }
  }, [wakePackInstalling]);

  useEffect(() => {
    const pause = () => {
      if (document.hidden && wakeController.current) {
        disarmWake();
        setWakeFeedback('Local wake listening paused because Nanivio is no longer visible. Enable it again when ready.');
      }
    };
    document.addEventListener('visibilitychange', pause);
    return () => document.removeEventListener('visibilitychange', pause);
  }, [disarmWake]);

  useEffect(() => {
    if (phase !== 'connected') return;
    const id = sessionId.current, run = generation.current;
    if (!id) return;
    let disposed = false, pending = false;
    const current = () => !disposed && mounted.current && sessionId.current === id && generation.current === run;
    const refreshAllowance = async () => {
      if (!current() || pending || document.visibilityState !== 'visible') return;
      pending = true;
      try {
        const data = await assistantRequest(`/session/${id}/allowance`);
        if (current()) {
          if (!allowanceClock.current.update(data)) throw new Error('Invalid remaining-time snapshot.');
          setAllowanceSecondsRemaining(allowanceClock.current.secondsRemaining());
          setAllowanceUnavailable(false);
        }
      } catch {
        if (current()) {
          allowanceClock.current.reset(); setAllowanceSecondsRemaining(null); setAllowanceUnavailable(true);
        }
      } finally { pending = false; }
    };
    void refreshAllowance();
    const timer = setInterval(() => { void refreshAllowance(); }, 30_000);
    const visible = () => { void refreshAllowance(); };
    document.addEventListener('visibilitychange', visible);
    return () => { disposed = true; clearInterval(timer); document.removeEventListener('visibilitychange', visible); };
  }, [phase]);
  useEffect(() => {
    if (phase !== 'connecting' && phase !== 'connected') return;
    const timer = setInterval(() => {
      if (!deadline.current) return;
      const seconds = sessionClock.current.secondsRemaining();
      if (seconds === null) return;
      setSecondsRemaining(seconds);
      const remaining = allowanceClock.current.secondsRemaining();
      setAllowanceSecondsRemaining(remaining);
      if (!seconds) {
        if (remaining === 0) { fail('Your Malvi allowance is used up. Open Billing to review your plan.'); return; }
        setNotice('Live conversation ended after inactivity or reaching its session limit.'); close();
      }
    }, 250);
    return () => clearInterval(timer);
  }, [phase, close, fail]);
  useEffect(() => {
    const leave = () => { disarmWake(); generation.current++; void cleanup(); };
    window.addEventListener('pagehide', leave);
    return () => window.removeEventListener('pagehide', leave);
  }, [cleanup, disarmWake]);
  const interrupt = () => {
    stopOutput(true);
    const id = sessionId.current;
    if (id && !realtimeClient.send('malvi:brain_interrupt', { sessionId: id })) {
      fail('The interruption could not reach Malvi. Your conversation has stopped; reconnect when online.');
      return;
    }
    if (id) void assistantRequest(`/session/${id}/activity`, { kind: 'interrupt' }).then(data => {
      if (id === sessionId.current) {
        deadline.current = Math.max(deadline.current, data.idleDeadline);
        sessionClock.current.update(data);
      }
    }).catch(err => fail(err instanceof Error ? err.message : 'The session has ended.'));
  };
  return (
    <LiveContext.Provider value={{ conversationLanguage: preferredLanguage, readiness, checkingReadiness, readinessError, voiceProvider, voiceSaving, voiceFeedback, saveVoice: async provider => {
      if (!readiness?.canManageVoice || phase !== 'idle' || voiceSaving) return;
      disarmWake(); setVoiceSaving(true); setVoiceFeedback('');
      try {
        await assistantRequest('/admin/voice', { provider });
        const updated = await assistantRequest('/status');
        setReadiness(updated);
        setVoiceFeedback('Saved. This voice applies to all new Malvi sessions. Existing sessions keep their current voice.');
      } catch (error) {
        setVoiceFeedback(error instanceof Error ? error.message : 'Could not save Malvi’s voice setting.');
      } finally { setVoiceSaving(false); }
    }, notice, lastStartError, phase, wakeArmed, wakeChecking, wakeFeedback, wakePackRequired, wakePackInstalling, installWakePack, start, startVoiceTest, startVoice: () => startVoiceTest(true), armWake, disarmWake, refresh }}>
      {children}
      {phase !== 'idle' && <MalviLiveOverlay
        activeSessionId={sessionId.current}
        searchSuggestions={searchSuggestions}
      memoryNotice={memoryFeedback}
      assets={liveAssets}
        videoRef={videoRef} onVideoElement={attachVideo} phase={phase} error={error} secondsRemaining={secondsRemaining}
        allowanceSecondsRemaining={allowanceSecondsRemaining} allowanceUnavailable={allowanceUnavailable}
        languageCode={preferredLanguage}
        onOpenBilling={() => openMalviSubscriptionPlans({ close, setPendingBillingAction, setActiveTab })}
        onClose={close} onInterrupt={interrupt} audioBlocked={audioBlocked} caption={caption}
        onSubscribe={malviAllowanceIsUsedUp(error) ? () => openMalviSubscriptionPlans({
          close, setPendingBillingAction, setActiveTab,
        }) : undefined}
        onRetry={phase === 'error' ? () => {
          const wasVoiceOnly = voiceMode.current;
          close();
          const run = generation.current;
          void cleanupBarrier.current.then(() => {
            if (!mounted.current || run !== generation.current) return;
            return wasVoiceOnly ? startVoiceTest(true) : start('manual');
          });
        } : undefined}
        approximateCaptions={voiceProvider === 'gemini'}
        speechProvider={voiceProvider}
        voiceOnly={voiceOnly}
        onPlayAudio={() => {
          if (voiceMode.current && playback.current) {
            const outputIsCurrent = playbackGuard.current.checkpoint();
            const id = sessionId.current;
            const pending = pendingAudio.current;
            void (pending ? playback.current.play(pending.audio, {
              onStart: clock => captions.current?.start(clock, pending.track),
              onEnd: () => captions.current?.finish(pending.track),
            }) : playback.current.resume()).then(() => {
              if (!outputIsCurrent() || sessionId.current !== id) return;
              pendingAudio.current = null; setAudioBlocked(false);
            }).catch(() => { if (outputIsCurrent() && sessionId.current === id) setAudioBlocked(true); });
          } else {
            const video = videoRef.current;
            if (!video) return;
            void avatarPlayout.current?.resume().catch(error => {
              setMicrophoneError(error instanceof Error ? error.message : 'Live subtitle playback monitoring is unavailable.');
            });
            void playMalviAvatar(video, true).then(() => {
              if (videoRef.current === video && sdk.current) {
                setAudioBlocked(false);
                try { avatarPlayout.current?.attach(video); }
                catch (error) { setMicrophoneError(error instanceof Error ? error.message : 'Live subtitle playback monitoring is unavailable.'); }
              }
            }).catch(error => {
              if (videoRef.current !== video || !sdk.current) return;
              const message = malviAvatarPlaybackFailure(error);
              if (message) fail(message);
              else setAudioBlocked(malviAvatarSoundBlocked(video));
            });
          }
        }}
        brainReady={brainReady}
        microphoneOn={microphoneOn}
        inputLevel={inputLevel}
        inputState={!microphoneOn ? 'off' : !micReceiving ? 'connecting' : hearingSpeech ? 'hearing' : processing ? 'processing' : 'listening'}
        speaking={speaking}
        userTranscript={userTranscript}
        microphoneError={microphoneError}
        microphoneNotice={microphoneNotice}
        interrupted={interrupted}
        brainProvider={readiness?.brainProvider || null}
        references={references} referenceStatus={referenceStatus} unavailableSources={unavailableSources}
        onToggleMicrophone={() => void toggleMicrophone()}
      />}
    </LiveContext.Provider>
  );
};

export const MalviLiveControls: React.FC = () => {
  const { appLanguage, setAppLanguage } = useNanivio();
  const live = useContext(LiveContext);
  const [diagnostic, setDiagnostic] = useState('');
  const [checking, setChecking] = useState(false);
  if (!live) return null;
  const { readiness, checkingReadiness, readinessError, phase, notice, wakeArmed, wakeChecking } = live;
  const { canStartAvatar, canStartVoice, languageSupported, alternateLanguages } =
    malviLiveAvailability(readiness, checkingReadiness, live.conversationLanguage || 'en');
  const controlsBusy = phase !== 'idle' || live.voiceSaving;
  return (
    <section aria-label="Malvi live conversation" className="mb-6 rounded-3xl border border-[var(--nv-border)] bg-[var(--nv-surface)] p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-xl">
          <p className="text-xs font-semibold uppercase tracking-[.2em] text-[var(--nv-gold)]">Nanivio · Malvi Live</p>
          <h2 className="mt-2 text-xl font-semibold text-white">Meet Malvi, face to face</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">Starting a conversation enables your microphone when Malvi connects. Speak naturally, even while she is talking. You can pause the microphone at any time.</p>
        </div>
        <span className="rounded-full border border-[var(--nv-border)] px-3 py-1.5 text-xs text-[var(--nv-gold)]">Video only after activation</span>
      </div>
      {readiness?.canManageVoice && readiness.voiceOptions && <div className="mt-4 max-w-lg">
        <label htmlFor="malvi-voice-provider" className="block text-sm font-semibold text-slate-200">Malvi’s voice · admin control</label>
        <p className="mt-1 text-xs text-slate-400">Sets the voice for everyone’s new sessions. Users cannot change this setting.</p>
        <select id="malvi-voice-provider" value={live.voiceProvider} disabled={phase !== 'idle' || live.voiceSaving}
          onChange={event => void live.saveVoice(event.target.value as 'elevenlabs' | 'gemini')}
          className="mt-2 w-full rounded-xl border border-[var(--nv-border)] bg-[var(--nv-surface)] px-3 py-3 text-sm text-white disabled:opacity-50">
          <option value="elevenlabs">ElevenLabs · approved Malvi voice</option>
          <option value="gemini">Gemini · Sulafat · approved Malvi style</option>
        </select>
        <p role="status" className="mt-2 text-xs text-[var(--nv-gold)]">{live.voiceSaving ? 'Saving voice setting…' : live.voiceFeedback}</p>
        <p className="mt-2 text-xs leading-relaxed text-slate-400">{live.voiceProvider === 'gemini'
          ? 'Uses Sulafat with Malvi’s approved warm, fuller voice direction and gentle ambience/echo. English uses a light British–Ghanaian blend; other languages keep their own pronunciation. This is not a clone of her ElevenLabs voice, and generated delivery may vary. Gemini usage limits and charges apply; no ElevenLabs credits are used. Speech arrives in short packets without waiting for the complete response. Captions have approximate timing.'
          : 'Uses the approved Malvi voice and ElevenLabs credits, with provider-timed captions. No automatic switch to another voice.'}</p>
      </div>}
      <div className="mt-5 flex flex-wrap gap-3">
        <button type="button" disabled={!canStartVoice || controlsBusy} aria-describedby="malvi-live-readiness" onClick={() => void live.startVoice()} className="min-h-11 rounded-xl border border-[var(--nv-gold)] px-4 py-3 text-sm font-semibold text-[var(--nv-gold)] disabled:opacity-45">
          Start voice &amp; microphone · no avatar
        </button>
        {readiness?.canRunSetupTests && <button type="button" disabled={!readiness.voiceTestAvailable || readiness.speech?.configured === false || !languageSupported || phase !== 'idle'} onClick={() => void live.startVoiceTest()} className="rounded-xl border border-[var(--nv-gold)] px-4 py-3 text-sm font-semibold text-[var(--nv-gold)] disabled:opacity-45">
          Test voice only · admin
        </button>}
        <button type="button" onClick={() => void live.start('manual')} disabled={!canStartAvatar || controlsBusy} aria-describedby="malvi-live-readiness" style={{ backgroundColor: 'var(--nv-gold)', color: 'var(--nv-bg)' }} className="inline-flex min-h-11 items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45">
          <Video className="h-4 w-4" /> Start live avatar &amp; microphone <ArrowUpRight className="h-4 w-4" />
        </button>
      </div>
      {phase === 'idle' && live.lastStartError && (
        <div role="alert" className="mt-3 rounded-xl border border-amber-500/60 bg-amber-50 p-3 text-sm text-amber-950">
          <p className="font-semibold">The last Malvi Live session stopped</p>
          <p className="mt-1 break-words">{malviPublicCopy(live.lastStartError)}</p>
        </div>
      )}
      <div id="malvi-live-readiness" className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[var(--nv-text,#0a1f5c)]">
        <span role="status">
          {checkingReadiness ? 'Checking Malvi Live setup…'
            : readinessError ? `${malviPublicCopy(readinessError)} You can recheck setup or try starting a conversation.`
            : !readiness?.enabled ? 'Malvi Live must be enabled in administrator settings.'
            : !languageSupported ? 'Your selected language is not listed for Malvi’s selected voice. Choose a supported language; Malvi will not substitute English or another voice.'
            : !readiness.configured && !readiness.voiceAvailable ? 'Live avatar and voice need administrator setup.'
            : !readiness.configured ? 'Live avatar needs administrator setup. Voice without avatar is available.'
            : 'Malvi Live setup is ready. Plan and allowance are checked when you start.'}
        </span>
        {(checkingReadiness || readinessError || !readiness?.configured || !readiness.enabled || !languageSupported) && (
          <button type="button" onClick={() => void live.refresh()} disabled={checkingReadiness || controlsBusy}
            className="min-h-11 rounded-xl border border-current px-3 font-semibold underline underline-offset-4 disabled:opacity-55">
            {checkingReadiness ? 'Checking setup…' : 'Recheck live setup'}
          </button>
        )}
        {readiness?.canRunSetupTests && readiness.missing?.length > 0 && (
          <p className="w-full break-words">Missing server configuration: {readiness.missing.join(', ')}.</p>
        )}
      </div>
      <MalviWakeControls
        armed={wakeArmed} checking={wakeChecking} installing={live.wakePackInstalling}
        packRequired={live.wakePackRequired} feedback={malviPublicCopy(live.wakeFeedback)}
        disabled={phase === 'connecting' || phase === 'connected' || live.wakePackInstalling}
        onToggle={() => wakeArmed || wakeChecking ? live.disarmWake() : void live.armWake()}
        onInstall={() => void live.installWakePack()}
      />
      {readiness?.canRunSetupTests && <div className="mt-4 text-xs leading-relaxed text-slate-300">
        <p>Voice-only testing uses your selected brain and voice and may incur provider charges. No avatar is started. Microphone access requires a separate tap. The same session limits apply.</p>
        <button type="button" disabled={checking} className="mt-2 min-h-11 underline underline-offset-4 disabled:opacity-45" onClick={() => {
          setChecking(true); setDiagnostic('');
          void assistantRequest('/diagnostics', {}).then(data => {
            setDiagnostic(`Redis: ${data.redis}. Brain credentials: ${data.brain.configured ? 'configured, not live-tested' : 'missing'}. Avatar readiness: not verified. No provider session started.`);
          }).catch(error => setDiagnostic(error instanceof Error ? error.message : 'Setup check failed.')).finally(() => setChecking(false));
        }}>{checking ? 'Checking connection…' : 'Check Redis connection (no provider session)'}</button>
        {diagnostic && <p role="status">{diagnostic}</p>}
      </div>}
      <label className="mt-4 block text-sm text-slate-200">
        App language · Malvi’s starting language
        <select aria-label="Malvi conversation language" value={appLanguage} onChange={event => setAppLanguage(event.target.value)} className="mt-2 block w-full max-w-full rounded-xl border border-slate-600 bg-slate-900 p-3 text-white">
          {MALVI_LANGUAGES.map(language => <option key={language.code} value={language.code}>{language.name} · {language.nativeName}{alternateLanguages.length > 0 && !alternateLanguages.includes(language.code) ? ' — not available for live voice' : ''}</option>)}
        </select>
      </label>
      <p className="mt-2 text-xs text-slate-400">Currently speaking {MALVI_LANGUAGES.find(item => item.code === live.conversationLanguage)?.name || 'your selected language'}. Ask “Malvi, speak French” or “Interpret between English and French.”</p>
      <p role="status" className="mt-2 text-xs leading-relaxed text-amber-200">
        {MALVI_LANGUAGES.some(language => language.code === appLanguage)
          ? malviLanguageCoverage(appLanguage, readiness?.brainProvider).notice
          : 'Choose a valid app language before starting Malvi.'}
      </p>
      <p id="malvi-wake-help" className="mt-3 text-xs leading-relaxed text-slate-400">Enable listening, then say “Hey Malvi” while this page is open. If your browser doesn’t support it, tap Start live avatar.</p>
      {notice && <p role="status" className="mt-3 text-sm text-amber-200">{malviPublicCopy(notice)}</p>}
    </section>
  );
};
