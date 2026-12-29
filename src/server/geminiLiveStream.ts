import { GoogleGenAI, Modality, type Session as GeminiSession } from '@google/genai';
import {
  LIVE_PCM_FRAME_SAMPLES,
  LIVE_PCM_FRAME_BYTES,
  LEGACY_PCM_FRAME_BYTES,
  LIVE_PCM_BASE64_LENGTH,
  LEGACY_PCM_BASE64_LENGTH,
} from '../shared/palabraLiveProtocol.ts';
import { supportsPalabraLivePair } from '../shared/palabraLanguages.ts';
import { PalabraError } from './palabraSpeech.ts';
import type { LangpretationAuthorizer } from './palabraLiveStream.ts';

const LIVE_LANGUAGE_NAMES: Record<string, string> = {
  en: 'English', fr: 'French', es: 'Spanish', ar: 'Arabic', de: 'German',
  it: 'Italian', pt: 'Portuguese', zh: 'Mandarin Chinese', ja: 'Japanese',
  ko: 'Korean', sw: 'Swahili',
};

type Peer = { send: (event: string, payload: any) => void; closed?: boolean };
type StartInput = {
  callId: string;
  streamId: string;
  sourceLang: string;
  targetLang: string;
  voiceConsent: boolean;
};

export interface GeminiLiveSessionHandle {
  sendRealtimeInput: (input: { audio: { data: string; mimeType: string } }) => void;
  close: () => void;
}

export type GeminiLiveConnector = (params: {
  model: string;
  systemInstruction: string;
  voiceName: string;
  callbacks: {
    onopen: () => void;
    onmessage: (message: any) => void;
    onerror: (error: any) => void;
    onclose: () => void;
  };
}) => Promise<GeminiLiveSessionHandle>;

type LiveSessionState = StartInput & {
  userId: string;
  peer: Peer;
  live: GeminiLiveSessionHandle | null;
  ready: boolean;
  upstreamReady: boolean;
  closed: boolean;
  sequence: number;
  outputSequence: number;
  bytes: number;
  started: number;
  lastFrame: number;
  lastActivity: number;
  timer: ReturnType<typeof setInterval>;
  deadline: ReturnType<typeof setTimeout>;
};

const MAX_CONCURRENT_GEMINI_LIVE = 24;
const MAX_STARTS_PER_MINUTE = 36;
const MAX_AUDIO_CHUNK_BYTES = 240000;

export const geminiLiveConfigured = (): boolean =>
  Boolean(process.env.GEMINI_API_KEY) && process.env.LANGPRETATION_ENABLE_GEMINI_LIVE !== 'false';

export const supportsGeminiLivePair = (sourceLang: string, targetLang: string): boolean =>
  supportsPalabraLivePair(sourceLang, targetLang);

export function buildGeminiLiveTranslationInstruction(sourceLang: string, targetLang: string): string {
  const sourceName = LIVE_LANGUAGE_NAMES[sourceLang] || sourceLang;
  const targetName = LIVE_LANGUAGE_NAMES[targetLang] || targetLang;
  return [
    `You are Nanivio Langpretation, a strict real-time spoken interpreter translating live call audio from ${sourceName} into ${targetName}.`,
    `Rules:`,
    `1. Translate every utterance spoken in ${sourceName} directly into natural, accurate ${targetName}.`,
    `2. Speak ONLY the ${targetName} translation. Never answer questions, add commentary, greet the caller, or explain anything.`,
    `3. Preserve tone, intent, names, and numbers accurately with minimal latency.`,
    `4. If the audio contains only silence or background noise with no speech, produce no speech output.`,
  ].join('\n');
}

const defaultGeminiConnector: GeminiLiveConnector = async ({
  model,
  systemInstruction,
  voiceName,
  callbacks,
}) => {
  const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
  const session: GeminiSession = await client.live.connect({
    model,
    config: {
      responseModalities: [Modality.AUDIO],
      systemInstruction,
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName },
        },
      },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
    },
    callbacks: {
      onopen: callbacks.onopen,
      onmessage: callbacks.onmessage,
      onerror: callbacks.onerror,
      onclose: callbacks.onclose,
    },
  });
  return {
    sendRealtimeInput: (input) => session.sendRealtimeInput(input),
    close: () => session.close(),
  };
};

/** Continuous real-time speech-to-speech call translation powered by Gemini Live.
 * Implements the same gateway interface and WebSocket protocol as PalabraLiveGateway
 * (16 kHz PCM16 mono input -> 24 kHz PCM16 mono output + live transcripts).
 */
export class GeminiLiveGateway {
  private sessions = new Map<Peer, LiveSessionState>();
  private users = new Set<string>();
  private pending = new Map<Peer, { userId: string; callId: string; streamId: string }>();
  private starts: number[] = [];

  constructor(
    private deps: {
      authorize: LangpretationAuthorizer;
      remote: (callId: string, speakerId: string, event: string, payload: any) => boolean;
      connect?: GeminiLiveConnector;
      configured?: () => boolean;
    },
  ) {}

  async start(peer: Peer, userId: string, input: StartInput) {
    if (this.sessions.has(peer) || this.pending.has(peer) || this.users.has(userId)) {
      throw new PalabraError(409, 'Stop the current translation before starting another.');
    }
    if (
      !input ||
      typeof input.callId !== 'string' ||
      input.callId.length > 160 ||
      typeof input.streamId !== 'string' ||
      !/^[a-zA-Z0-9-]{8,80}$/.test(input.streamId) ||
      !supportsGeminiLivePair(input.sourceLang, input.targetLang) ||
      typeof input.voiceConsent !== 'boolean'
    ) {
      throw new PalabraError(400, 'Choose a supported language pair to start live translation.');
    }
    const isConfigured = this.deps.configured ?? geminiLiveConfigured;
    if (!isConfigured()) {
      throw new PalabraError(503, 'Gemini live translation is not configured.');
    }
    if (this.users.size >= MAX_CONCURRENT_GEMINI_LIVE) {
      throw new PalabraError(429, 'Live translation is busy. Please try again later.');
    }
    this.starts = this.starts.filter((t) => Date.now() - t < 60000);
    if (this.starts.length >= MAX_STARTS_PER_MINUTE) {
      throw new PalabraError(429, 'Too many translation starts. Please wait a minute.');
    }

    const reservation = { userId, callId: input.callId, streamId: input.streamId };
    this.users.add(userId);
    this.pending.set(peer, reservation);
    try {
      await this.deps.authorize(userId, input.callId, input.sourceLang, input.targetLang);
    } catch (error) {
      if (this.pending.get(peer) === reservation) {
        this.users.delete(userId);
        this.pending.delete(peer);
      }
      throw error;
    }
    if (this.pending.get(peer) !== reservation) return;
    this.pending.delete(peer);
    if (peer.closed) {
      this.users.delete(userId);
      return;
    }
    this.starts.push(Date.now());

    const session: LiveSessionState = {
      ...input,
      voiceConsent: false,
      userId,
      peer,
      live: null,
      ready: false,
      upstreamReady: false,
      closed: false,
      sequence: 0,
      outputSequence: 0,
      bytes: 0,
      started: Date.now(),
      lastFrame: Date.now(),
      lastActivity: Date.now(),
      timer: undefined as any,
      deadline: undefined as any,
    };
    this.sessions.set(peer, session);

    const fail = (message: string) => this.stop(peer, message);
    session.deadline = setTimeout(
      () => fail('Live translation did not become ready. Please try again.'),
      12000,
    );

    let checking = false;
    let checkedAt = Date.now();
    session.timer = setInterval(() => {
      if (session.closed) return;
      if (session.upstreamReady && !session.ready) {
        this.remote(session, 'langpretation:remote_start', { voiceConsent: false });
      }
      if (Date.now() - session.started > 10 * 60000) {
        return fail('Translation session ended. Tap Listen to start again.');
      }
      if (session.ready && Date.now() - session.lastFrame > 4000) {
        return fail('Microphone audio stopped. Tap Listen to reconnect.');
      }
      if (Date.now() - session.lastActivity > 60000) {
        return fail('Translation paused after a minute without speech.');
      }
      if (!checking && Date.now() - checkedAt >= 10000) {
        checking = true;
        checkedAt = Date.now();
        void this.deps
          .authorize(userId, input.callId, input.sourceLang, input.targetLang)
          .catch(() => fail('Translation stopped. Check your call and remaining allowance.'))
          .finally(() => {
            checking = false;
          });
      }
    }, 3000);

    const connector = this.deps.connect ?? defaultGeminiConnector;
    const model = process.env.LANGPRETATION_GEMINI_LIVE_MODEL || 'gemini-3.8-live';
    const voiceName = process.env.LANGPRETATION_GEMINI_LIVE_VOICE || 'Kore';
    const systemInstruction = buildGeminiLiveTranslationInstruction(input.sourceLang, input.targetLang);

    try {
      const live = await connector({
        model,
        systemInstruction,
        voiceName,
        callbacks: {
          onopen: () => {
            if (session.closed || session.upstreamReady) return;
            session.upstreamReady = true;
            this.remote(session, 'langpretation:remote_start', { voiceConsent: false });
          },
          onmessage: (msg) => this.handleGeminiMessage(session, msg, fail),
          onerror: () => fail('Live translation connection failed.'),
          onclose: () => fail('Live translation disconnected. Tap Listen to reconnect.'),
        },
      });
      if (session.closed) {
        try { live.close(); } catch { /* ignore */ }
        return;
      }
      session.live = live;
      // Some SDK/mock connectors resolve connect() after socket open without re-firing onopen.
      if (!session.upstreamReady) {
        session.upstreamReady = true;
        this.remote(session, 'langpretation:remote_start', { voiceConsent: false });
      }
    } catch {
      fail('Live translation could not connect.');
    }
  }

  private handleGeminiMessage(session: LiveSessionState, msg: any, fail: (message: string) => void) {
    if (session.closed) return;
    const sc = msg?.serverContent;
    if (!sc || !session.ready) return;

    const inputText = sc.inputTranscription?.text;
    if (typeof inputText === 'string' && inputText.trim() && inputText.length <= 6000) {
      session.lastActivity = Date.now();
      const event = {
        callId: session.callId,
        streamId: session.streamId,
        speakerId: session.userId,
        text: inputText,
        language: session.sourceLang,
        translated: false,
        final: Boolean(sc.inputTranscription?.finished ?? sc.turnComplete),
      };
      session.peer.send('langpretation:transcript', event);
      this.remote(session, 'langpretation:transcript', event);
    }

    const outputText = sc.outputTranscription?.text;
    if (typeof outputText === 'string' && outputText.trim() && outputText.length <= 6000) {
      session.lastActivity = Date.now();
      const event = {
        callId: session.callId,
        streamId: session.streamId,
        speakerId: session.userId,
        text: outputText,
        language: session.targetLang,
        translated: true,
        final: Boolean(sc.outputTranscription?.finished ?? sc.turnComplete),
      };
      session.peer.send('langpretation:transcript', event);
      this.remote(session, 'langpretation:transcript', event);
    }

    const parts = Array.isArray(sc.modelTurn?.parts) ? sc.modelTurn.parts : [];
    for (let i = 0; i < parts.length; i++) {
      const inline = parts[i]?.inlineData;
      if (typeof inline?.data !== 'string' || !inline.data.length) continue;
      const bytes = Buffer.from(inline.data, 'base64');
      if (!bytes.length || bytes.length % 2 !== 0) continue;
      session.lastActivity = Date.now();
      for (let offset = 0; offset < bytes.length; offset += MAX_AUDIO_CHUNK_BYTES) {
        const slice = bytes.subarray(offset, Math.min(offset + MAX_AUDIO_CHUNK_BYTES, bytes.length));
        const isLast = Boolean(sc.turnComplete) && i === parts.length - 1 && offset + MAX_AUDIO_CHUNK_BYTES >= bytes.length;
        if (
          !this.remote(session, 'langpretation:audio_out', {
            data: slice.toString('base64'),
            sequence: session.outputSequence++,
            lastChunk: isLast,
          })
        ) {
          return fail('The other participant is not connected.');
        }
      }
    }
  }

  acknowledgeReceiver(callId: string, speakerId: string, streamId: string, listenerId: string) {
    for (const session of this.sessions.values()) {
      if (
        session.callId !== callId ||
        session.userId !== speakerId ||
        session.streamId !== streamId ||
        listenerId === speakerId ||
        !session.upstreamReady ||
        session.ready ||
        session.closed
      ) {
        continue;
      }
      session.ready = true;
      session.started = Date.now();
      session.lastFrame = Date.now();
      clearTimeout(session.deadline);
      session.peer.send('langpretation:ready', {
        callId,
        streamId,
        voiceConsent: false,
        voiceMode: 'standard',
        audioFrameSamples: LIVE_PCM_FRAME_SAMPLES,
      });
    }
  }

  announce(callId: string) {
    for (const session of this.sessions.values()) {
      if (session.callId === callId && session.upstreamReady && !session.closed) {
        this.remote(session, 'langpretation:remote_start', {
          voiceConsent: false,
          sequence: session.outputSequence,
        });
      }
    }
  }

  private remote(session: LiveSessionState, event: string, payload: any) {
    return this.deps.remote(session.callId, session.userId, event, {
      ...payload,
      callId: session.callId,
      streamId: session.streamId,
      speakerId: session.userId,
      targetLang: session.targetLang,
    });
  }

  audio(peer: Peer, payload: any) {
    const session = this.sessions.get(peer);
    if (!session || session.closed) return;
    if (
      !session.ready ||
      payload?.streamId !== session.streamId ||
      payload?.sequence !== session.sequence ||
      typeof payload.data !== 'string' ||
      ![LIVE_PCM_BASE64_LENGTH, LEGACY_PCM_BASE64_LENGTH].includes(payload.data.length) ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(payload.data)
    ) {
      return this.stop(peer, 'Microphone stream is out of order. Tap Listen to reconnect.');
    }
    const audio = Buffer.from(payload.data, 'base64');
    if (![LIVE_PCM_FRAME_BYTES, LEGACY_PCM_FRAME_BYTES].includes(audio.length)) {
      return this.stop(peer, 'Unsupported microphone audio format.');
    }
    session.bytes += audio.length;
    if (session.bytes > ((Date.now() - session.started) / 1000 + 1) * 32000) {
      return this.stop(peer, 'Microphone audio could not be delivered in real time.');
    }
    session.sequence++;
    session.lastFrame = Date.now();
    let energy = 0;
    for (let i = 0; i < audio.length; i += 2) energy += (audio.readInt16LE(i) / 32768) ** 2;
    if (Math.sqrt(energy / (audio.length / 2)) > 0.008) session.lastActivity = Date.now();
    if (!session.live) return this.stop(peer, 'Live translation disconnected.');
    try {
      session.live.sendRealtimeInput({
        audio: { data: payload.data, mimeType: 'audio/pcm;rate=16000' },
      });
    } catch {
      this.stop(peer, 'Live translation disconnected.');
    }
  }

  stop(peer: Peer, message?: string) {
    const pending = this.pending.get(peer);
    if (pending) {
      this.pending.delete(peer);
      this.users.delete(pending.userId);
    }
    const session = this.sessions.get(peer);
    if (!session || session.closed) return;
    session.closed = true;
    this.sessions.delete(peer);
    this.users.delete(session.userId);
    clearTimeout(session.deadline);
    clearInterval(session.timer);
    try {
      session.live?.close();
    } catch {
      // ignore close errors
    }
    session.live = null;
    peer.send('langpretation:stopped', {
      callId: session.callId,
      streamId: session.streamId,
      message: message || '',
    });
    this.remote(session, 'langpretation:remote_stop', {});
  }

  stopSpeaker(callId: string, speakerId: string) {
    for (const s of [...this.sessions.values()]) {
      if (s.callId === callId && s.userId === speakerId) {
        this.stop(
          s.peer,
          'The listener could not play translated audio. They need to enable their speaker, then you can restart.',
        );
      }
    }
  }

  stopStream(peer: Peer, streamId: string) {
    if (
      this.sessions.get(peer)?.streamId === streamId ||
      this.pending.get(peer)?.streamId === streamId
    ) {
      this.stop(peer);
    }
  }

  endCall(callId: string) {
    for (const [peer, pending] of [...this.pending]) {
      if (pending.callId === callId) this.stop(peer);
    }
    for (const s of [...this.sessions.values()]) {
      if (s.callId === callId) this.stop(s.peer);
    }
  }
}
