import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GeminiLiveGateway,
  buildGeminiLiveTranslationInstruction,
  geminiLiveConfigured,
  supportsGeminiLivePair,
  type GeminiLiveConnector,
} from '../src/server/geminiLiveStream.ts';
import { LIVE_PCM_FRAME_BYTES, LIVE_PCM_FRAME_SAMPLES } from '../src/shared/palabraLiveProtocol.ts';

test('GeminiLiveGateway streams 16kHz PCM input to Gemini Live and forwards 24kHz PCM + transcripts to listener', async () => {
  const peerEvents: Array<{ event: string; payload: any }> = [];
  const remoteEvents: Array<{ event: string; payload: any }> = [];
  const sentAudio: Array<{ data: string; mimeType: string }> = [];
  let closed = false;
  let capturedCallbacks: any = null;

  const mockConnect: GeminiLiveConnector = async ({ callbacks }) => {
    capturedCallbacks = callbacks;
    callbacks.onopen();
    return {
      sendRealtimeInput: (input) => { sentAudio.push(input.audio); },
      close: () => { closed = true; },
    };
  };

  const gateway = new GeminiLiveGateway({
    authorize: async () => {},
    remote: (_callId, _speakerId, event, payload) => {
      remoteEvents.push({ event, payload });
      return true;
    },
    connect: mockConnect,
    configured: () => true,
  });

  const peer = { send: (event: string, payload: any) => peerEvents.push({ event, payload }) };
  await gateway.start(peer, 'speaker-1', {
    callId: 'call-123',
    streamId: 'stream-12345678',
    sourceLang: 'en',
    targetLang: 'fr',
    voiceConsent: false,
  });

  assert.equal(remoteEvents.some((e) => e.event === 'langpretation:remote_start'), true);

  gateway.acknowledgeReceiver('call-123', 'speaker-1', 'stream-12345678', 'listener-2');
  const ready = peerEvents.find((e) => e.event === 'langpretation:ready');
  assert.ok(ready);
  assert.equal(ready.payload.audioFrameSamples, LIVE_PCM_FRAME_SAMPLES);
  assert.equal(ready.payload.voiceMode, 'standard');

  const pcmFrame = Buffer.alloc(LIVE_PCM_FRAME_BYTES, 1).toString('base64');
  gateway.audio(peer, { streamId: 'stream-12345678', sequence: 0, data: pcmFrame });
  assert.equal(sentAudio.length, 1);
  assert.equal(sentAudio[0].mimeType, 'audio/pcm;rate=16000');

  const outPcm = Buffer.alloc(4800, 2).toString('base64');
  capturedCallbacks.onmessage({
    serverContent: {
      inputTranscription: { text: 'Hello everyone', finished: true },
      outputTranscription: { text: 'Bonjour tout le monde', finished: true },
      modelTurn: { parts: [{ inlineData: { data: outPcm, mimeType: 'audio/pcm;rate=24000' } }] },
      turnComplete: true,
    },
  });

  const audioOut = remoteEvents.find((e) => e.event === 'langpretation:audio_out');
  assert.ok(audioOut);
  assert.equal(audioOut.payload.sequence, 0);
  assert.equal(audioOut.payload.data, outPcm);
  assert.equal(audioOut.payload.lastChunk, true);

  const translatedCaption = remoteEvents.find(
    (e) => e.event === 'langpretation:transcript' && e.payload.translated === true,
  );
  assert.equal(translatedCaption?.payload.text, 'Bonjour tout le monde');

  gateway.stop(peer);
  assert.equal(closed, true);
  assert.equal(remoteEvents.some((e) => e.event === 'langpretation:remote_stop'), true);
});

test('GeminiLiveGateway rejects unauthorized or unsupported pairs without opening Gemini Live', async () => {
  let connectCalled = false;
  const gateway = new GeminiLiveGateway({
    authorize: async () => { throw new Error('No Langpretation allowance.'); },
    remote: () => true,
    connect: async () => { connectCalled = true; return { sendRealtimeInput: () => {}, close: () => {} }; },
    configured: () => true,
  });

  const peer = { send: () => {} };
  await assert.rejects(
    gateway.start(peer, 'speaker-1', {
      callId: 'call-123',
      streamId: 'stream-12345678',
      sourceLang: 'en',
      targetLang: 'fr',
      voiceConsent: false,
    }),
    /allowance/i,
  );
  assert.equal(connectCalled, false);
});

test('Gemini Live helpers report supported pairs and strict translation instructions', () => {
  assert.equal(supportsGeminiLivePair('en', 'fr'), true);
  assert.equal(supportsGeminiLivePair('en', 'sw'), true);
  assert.equal(supportsGeminiLivePair('en', 'en'), false);
  const prompt = buildGeminiLiveTranslationInstruction('en', 'fr');
  assert.match(prompt, /English/i);
  assert.match(prompt, /French/i);
  assert.match(prompt, /ONLY/i);

  const prevKey = process.env.GEMINI_API_KEY;
  const prevFlag = process.env.LANGPRETATION_ENABLE_GEMINI_LIVE;
  try {
    process.env.GEMINI_API_KEY = 'fixture-key';
    delete process.env.LANGPRETATION_ENABLE_GEMINI_LIVE;
    assert.equal(geminiLiveConfigured(), true);
    process.env.LANGPRETATION_ENABLE_GEMINI_LIVE = 'false';
    assert.equal(geminiLiveConfigured(), false);
  } finally {
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = prevKey;
    if (prevFlag === undefined) delete process.env.LANGPRETATION_ENABLE_GEMINI_LIVE; else process.env.LANGPRETATION_ENABLE_GEMINI_LIVE = prevFlag;
  }
});
