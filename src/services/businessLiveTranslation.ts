import { authenticatedFetch } from '../lib/authenticatedFetch';
import { realtimeClient } from '../lib/realtimeClient';
import { TranslationPcmPlayer } from './liveCallTranslation';
import { ProviderSpeechRecorder } from './providerSpeechRecorder';
import { supportsInternationalPair } from '../shared/internationalLanguages';

type Options = {
  roomId: string; userId: string; targetLanguage: string;
  onRemote: (rtcUid: number, active: boolean) => void;
  onTranscript: (p: { text: string; speakerId: string; translated: boolean; final: boolean }) => void;
  onError: (message: string) => void;
  onState: (state: 'off' | 'listening' | 'speaking') => void;
};
type Transport = Pick<typeof realtimeClient, 'on' | 'send'>;

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

export class BusinessLiveTranslation {
  private callId: string;
  private off: (() => void)[] = [];
  private activeSpeakers = new Map<string, { uid: number; source: AudioBufferSourceNode | null; queue: Array<{ audioBase64: string; uid: number }>; playing: boolean }>();
  private output = new TranslationPcmPlayer();
  private recorder: ProviderSpeechRecorder | null = null;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private waiting: { resolve: () => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> } | null = null;
  private listening = false;
  private speaking = false;
  private closed = false;

  constructor(private options: Options, private transport: Transport = realtimeClient) {
    this.callId = `business:${options.roomId}`;
    this.off.push(transport.on('langpretation:business_ready', p => {
      if (p.callId !== this.callId || this.closed || (!this.waiting && !this.listening)) return;
      if (p.targetLanguage !== options.targetLanguage) return this.fail('The meeting language changed. Reopen live Langpretation.');
      this.listening = true;
      if (this.waiting) { clearTimeout(this.waiting.timer); this.waiting.resolve(); this.waiting = null; }
      options.onState(this.speaking ? 'speaking' : 'listening');
    }));
    this.off.push(transport.on('langpretation:business_error', p => {
      if (p.callId === this.callId) this.fail(p.message || 'Meeting Langpretation could not connect.');
    }));
    this.off.push(transport.on('langpretation:staged_audio', p => {
      if (!this.listening || p.callId !== this.callId || p.speakerId === options.userId || typeof p.speakerId !== 'string') return;
      if (typeof p.audioBase64 !== 'string' || !p.audioBase64 || !Number.isInteger(p.speakerRtcUid) || p.speakerRtcUid <= 0) return;
      this.enqueueStagedAudio(p.speakerId, p.speakerRtcUid, p.audioBase64);
    }));
    this.off.push(transport.on('langpretation:transcript', p => {
      if (this.listening && p.callId === this.callId && typeof p.text === 'string' && p.text.length <= 6000 && typeof p.speakerId === 'string') {
        options.onTranscript({ text: p.text, speakerId: p.speakerId, translated: p.translated === true, final: p.final === true });
      }
    }));
    this.off.push(transport.on('connection:lost', () => this.fail('Meeting connection lost. Original RTC audio is not replaced by Langpretation.')));
  }

  private enqueueStagedAudio(speakerId: string, uid: number, audioBase64: string) {
    let entry = this.activeSpeakers.get(speakerId);
    if (!entry) {
      if (this.activeSpeakers.size >= 12) return;
      entry = { uid, source: null, queue: [], playing: false };
      this.activeSpeakers.set(speakerId, entry);
    }
    entry.uid = uid;
    if (entry.queue.length >= 4) entry.queue.shift();
    entry.queue.push({ audioBase64, uid });
    if (!entry.playing) void this.drainSpeakerQueue(speakerId);
  }

  private async drainSpeakerQueue(speakerId: string) {
    const entry = this.activeSpeakers.get(speakerId);
    if (!entry || entry.playing) return;
    entry.playing = true;
    try {
      while (!this.closed && this.listening && entry.queue.length > 0) {
        const next = entry.queue.shift()!;
        const ctx = this.output.captureContext();
        if (!ctx) break;
        if (ctx.state === 'suspended') await ctx.resume();
        const decoded = await ctx.decodeAudioData(base64ToArrayBuffer(next.audioBase64));
        if (this.closed || !this.listening) break;
        await new Promise<void>(resolve => {
          const source = ctx.createBufferSource();
          source.buffer = decoded;
          source.connect(ctx.destination);
          entry.source = source;
          this.options.onRemote(next.uid, true);
          source.onended = () => {
            if (entry.source === source) entry.source = null;
            resolve();
          };
          source.start();
        });
      }
    } catch {
      this.options.onError('A translated phrase could not play. Original meeting audio remains available.');
    } finally {
      entry.playing = false;
      this.options.onRemote(entry.uid, false);
      if (entry.queue.length === 0) this.activeSpeakers.delete(speakerId);
    }
  }

  private remove(speakerId: string) {
    const entry = this.activeSpeakers.get(speakerId);
    if (!entry) return;
    entry.queue = [];
    try { entry.source?.stop(); } catch {}
    entry.source = null;
    this.options.onRemote(entry.uid, false);
    this.activeSpeakers.delete(speakerId);
  }

  private fail(message: string) {
    this.stopListening();
    this.options.onError(message);
  }

  private stopListening() {
    this.listening = false;
    this.speaking = false;
    this.recorder?.stop();
    this.recorder = null;
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
    if (this.waiting) {
      clearTimeout(this.waiting.timer);
      this.waiting.reject(new Error('Meeting listening stopped.'));
      this.waiting = null;
    }
    for (const key of [...this.activeSpeakers.keys()]) this.remove(key);
    this.transport.send('langpretation:business_leave', { callId: this.callId });
    this.options.onState('off');
  }

  async listen() {
    if (this.closed) throw new Error('Reopen meeting Langpretation.');
    if (this.listening) return;
    if (this.waiting) throw new Error('Meeting listening is still connecting.');
    await this.output.unlock();
    const ready = new Promise<void>((resolve, reject) => {
      this.waiting = { resolve, reject, timer: setTimeout(() => this.fail('Meeting Langpretation did not connect. Try Listen again.'), 10000) };
    });
    if (!this.transport.send('langpretation:business_listen', { callId: this.callId })) this.fail('The meeting connection is not ready.');
    await ready;
    if (this.closed || !this.listening) return;
    this.heartbeat = setInterval(() => {
      if (!this.transport.send('langpretation:business_listen', { callId: this.callId })) this.fail('Meeting listening disconnected.');
    }, 15000);
  }

  async start(track: MediaStreamTrack, sourceLanguage: string, _voiceConsent = false) {
    if (!supportsInternationalPair(sourceLanguage, this.options.targetLanguage)) {
      throw new Error('Choose a supported pair with different languages. You can still listen without sending speech.');
    }
    if (track.readyState !== 'live' || track.kind !== 'audio') throw new Error('Enable the meeting microphone first.');
    if (!this.listening) await this.listen();
    if (this.closed || !this.listening) return false;
    this.recorder?.stop();
    const recorder = new ProviderSpeechRecorder();
    this.recorder = recorder;
    const started = await recorder.start(
      sourceLanguage,
      () => {},
      error => {
        if (this.recorder === recorder) {
          recorder.stop();
          this.speaking = false;
          this.recorder = null;
          this.options.onState(this.listening ? 'listening' : 'off');
          this.options.onError(error.message || 'Meeting microphone translation stopped.');
        }
      },
      {
        targetLanguage: this.options.targetLanguage,
        inputStream: new MediaStream([track]),
        audioContext: this.output.captureContext() || undefined,
        onAudio: async (audioBase64, signal) => {
          const response = await authenticatedFetch('/api/langpretation/call/translate-audio', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              sessionId: this.callId,
              sourceLang: sourceLanguage,
              targetLang: this.options.targetLanguage,
              audioBase64,
            }),
            signal,
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok || !data.success) {
            throw new Error(data.error || 'Meeting speech translation could not complete.');
          }
          if (typeof data.text === 'string' && data.text) {
            this.options.onTranscript({ text: data.text, speakerId: this.options.userId, translated: false, final: true });
          }
          if (typeof data.translatedText === 'string' && data.translatedText) {
            this.options.onTranscript({ text: data.translatedText, speakerId: this.options.userId, translated: true, final: true });
          }
        },
      },
    );
    if (started && this.recorder === recorder && !this.closed && this.listening) {
      this.speaking = true;
      this.options.onState('speaking');
      return true;
    }
    if (this.recorder === recorder) this.recorder = null;
    return false;
  }

  stopSpeaking() {
    this.speaking = false;
    this.recorder?.stop();
    this.recorder = null;
    this.options.onState(this.listening ? 'listening' : 'off');
  }

  dispose() {
    if (this.closed) return;
    this.closed = true;
    this.stopListening();
    this.off.forEach(off => off());
    this.off = [];
    this.output.dispose();
  }
}
