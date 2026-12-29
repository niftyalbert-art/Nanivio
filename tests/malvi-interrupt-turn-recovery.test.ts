import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { SustainedSpeechGate } from '../src/lib/nanivioMic/SustainedSpeechGate.ts';

async function loadIsolatedBrain() {
  const fixtures: Record<string, string> = {
    gemini: `
      export const Modality = { AUDIO: 'AUDIO' };
      export const StartSensitivity = { START_SENSITIVITY_HIGH: 'START_SENSITIVITY_HIGH' };
      export const EndSensitivity = { END_SENSITIVITY_HIGH: 'END_SENSITIVITY_HIGH', END_SENSITIVITY_LOW: 'END_SENSITIVITY_LOW' };
      export class GoogleGenAI {
        live = { connect: async options => {
          const state = globalThis.__malviInterruptTest;
          state.geminiOptions = options;
          return {
            sendRealtimeInput: data => state.geminiInput.push(data),
            sendClientContent: data => state.geminiContent.push(data),
            sendToolResponse: result => state.geminiTools.push(result),
            close: () => { state.geminiCloses++; },
          };
        }};
      }`,
    openai: `export default class OpenAI {}`,
    live: `export class LiveWS { constructor() {} on() {} send() {} close() {} socket = { on() {} }; }`,
    plan: `export const requireMalviCapability = async () => {};`,
    knowledge: `export const getNanivioAppKnowledge = async () => '';`,
    database: `export const getServerSupabase = () => { throw new Error('unused'); }; export const isServerSupabaseConfigured = () => false;`,
    memory: `
      export const MEMORY_TOOL_NAME = 'recall_conversation';
      export const MEMORY_TOOL = { name: MEMORY_TOOL_NAME, description: 'test', parameters: { type: 'OBJECT', properties: {} } };
      export const readConversationMemory = async () => ({ enabled: false, generation: 0, messages: [], hasPrevious: false });
      export const conversationMemoryContext = () => '';
      export const appendConversationMemory = async () => {};
      export const memoryQuery = v => typeof v === 'string' ? v : '';
    `,
    service: `
      export const liveAvatarService = {
        owned: async (_user, id) => ({
          id, owner: 'owner', language: 'en', speechProvider: 'gemini',
          mode: 'LITE', deadline: Date.now() + 60000, hardDeadline: Date.now() + 120000,
        }),
        stop: async () => {},
        activity: async () => ({ idleDeadline: Date.now() + 60000 }),
      };
    `,
  };
  const bundled = await build({
    entryPoints: ['src/server/assistant/liveBrain.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    plugins: [{
      name: 'fixture',
      setup(b) {
        b.onResolve({ filter: /^@google\/genai$/ }, () => ({ path: 'gemini', namespace: 'f' }));
        b.onResolve({ filter: /^openai$/ }, () => ({ path: 'openai', namespace: 'f' }));
        b.onResolve({ filter: /^openai\/resources\/live\/ws$/ }, () => ({ path: 'live', namespace: 'f' }));
        b.onResolve({ filter: /liveAvatarService(\.ts)?$/ }, () => ({ path: 'service', namespace: 'f' }));
        b.onResolve({ filter: /planAccess(\.ts)?$/ }, () => ({ path: 'plan', namespace: 'f' }));
        b.onResolve({ filter: /nanivioAppKnowledge(\.ts)?$/ }, () => ({ path: 'knowledge', namespace: 'f' }));
        b.onResolve({ filter: /conversationMemory(\.ts)?$/ }, () => ({ path: 'memory', namespace: 'f' }));
        b.onResolve({ filter: /supabaseClient(\.ts)?$/ }, () => ({ path: 'database', namespace: 'f' }));
        b.onLoad({ filter: /.*/, namespace: 'f' }, args => ({ contents: fixtures[args.path], loader: 'js' }));
      },
    }],
  });
  const mod = { exports: {} as any };
  const req = createRequire(import.meta.url);
  new Function('require', 'module', 'exports', bundled.outputFiles[0].text)(req, mod, mod.exports);
  return mod.exports.malviLiveBrainController;
}

const spokenChunk = {
  inlineData: { data: Buffer.alloc(12000, 1).toString('base64'), mimeType: 'audio/pcm;rate=24000' },
};

function mockSocket() {
  const events: Array<{ type: string; payload: any }> = [];
  return {
    readyState: 1,
    OPEN: 1,
    events,
    send(raw: string) { events.push(JSON.parse(raw)); },
  } as any;
}

test('barge-in after Gemini already finished generating does not drop the user next reply', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  const prevProvider = process.env.MALVI_BRAIN_PROVIDER;
  process.env.GEMINI_API_KEY = 'test-key';
  process.env.MALVI_BRAIN_PROVIDER = 'gemini';
  const state: any = { geminiInput: [], geminiContent: [], geminiTools: [], geminiCloses: 0 };
  (globalThis as any).__malviInterruptTest = state;
  const controller = await loadIsolatedBrain();
  const socket = mockSocket();
  const sessionId = '11111111-1111-4111-8111-111111111111';
  try {
    await controller.start(socket, 'owner', sessionId, 'en');
    await new Promise(r => setImmediate(r));
    const emit = state.geminiOptions.callbacks.onmessage;

    // 1. Greeting completes on Gemini (faster than avatar playback).
    emit({ serverContent: { modelTurn: { parts: [spokenChunk] }, outputTranscription: { text: 'Hello from Malvi!' }, turnComplete: true } });
    assert.equal(socket.events.filter((e: any) => e.type === 'malvi:brain_audio').length, 1);

    // 2. Client barges in while avatar is still speaking the completed greeting.
    const contentBefore = state.geminiContent.length;
    controller.interrupt(socket, 'owner', sessionId, 'barge-in');
    assert.equal(socket.events.filter((e: any) => e.type === 'malvi:brain_interrupted').length, 1);
    assert.equal(state.geminiContent.length, contentBefore, 'Must not inject synthetic clientContent after turn already completed');

    // 3. User speaks and Gemini responds (with NO serverContent.interrupted event).
    emit({ serverContent: { inputTranscription: { text: 'What is the capital of Ghana?' } } });
    emit({ serverContent: { modelTurn: { parts: [spokenChunk] }, outputTranscription: { text: 'Accra is the capital of Ghana.' }, turnComplete: true } });
    const audioEvents = socket.events.filter((e: any) => e.type === 'malvi:brain_audio');
    assert.equal(audioEvents.length, 2, 'The reply after a post-turn barge-in must be delivered, not dropped');
    assert.match(audioEvents[1].payload.text, /Accra/);
  } finally {
    controller.closeSocket(socket);
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = prevKey;
    if (prevProvider === undefined) delete process.env.MALVI_BRAIN_PROVIDER; else process.env.MALVI_BRAIN_PROVIDER = prevProvider;
    delete (globalThis as any).__malviInterruptTest;
  }
});

test('mid-generation Gemini barge-in discards stale output without injecting synthetic clientContent', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  const prevProvider = process.env.MALVI_BRAIN_PROVIDER;
  process.env.GEMINI_API_KEY = 'test-key';
  process.env.MALVI_BRAIN_PROVIDER = 'gemini';
  const state: any = { geminiInput: [], geminiContent: [], geminiTools: [], geminiCloses: 0 };
  (globalThis as any).__malviInterruptTest = state;
  const controller = await loadIsolatedBrain();
  const socket = mockSocket();
  const sessionId = '22222222-2222-4222-8222-222222222222';
  try {
    await controller.start(socket, 'owner', sessionId, 'en');
    await new Promise(r => setImmediate(r));
    const emit = state.geminiOptions.callbacks.onmessage;

    // Greeting is still generating when user barges in.
    const contentBefore = state.geminiContent.length;
    controller.interrupt(socket, 'owner', sessionId, 'barge-in');
    assert.equal(state.geminiContent.length, contentBefore, 'Gemini speech barge-in relies on live audio VAD, not synthetic text');

    // Remaining stale chunks of the interrupted turn are discarded.
    emit({ serverContent: { modelTurn: { parts: [spokenChunk] }, outputTranscription: { text: 'Stale greeting' }, turnComplete: true } });
    assert.equal(socket.events.filter((e: any) => e.type === 'malvi:brain_audio').length, 0);

    // Next turn plays normally.
    emit({ serverContent: { modelTurn: { parts: [spokenChunk] }, outputTranscription: { text: 'Fresh answer' }, turnComplete: true } });
    assert.equal(socket.events.filter((e: any) => e.type === 'malvi:brain_audio').length, 1);
  } finally {
    controller.closeSocket(socket);
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = prevKey;
    if (prevProvider === undefined) delete process.env.MALVI_BRAIN_PROVIDER; else process.env.MALVI_BRAIN_PROVIDER = prevProvider;
    delete (globalThis as any).__malviInterruptTest;
  }
});

test('manual interrupt before a follow-up produces output still cancels the pending reply', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  const prevProvider = process.env.MALVI_BRAIN_PROVIDER;
  process.env.GEMINI_API_KEY = 'test-key';
  process.env.MALVI_BRAIN_PROVIDER = 'gemini';
  const state: any = { geminiInput: [], geminiContent: [], geminiTools: [], geminiCloses: 0 };
  (globalThis as any).__malviInterruptTest = state;
  const controller = await loadIsolatedBrain();
  const socket = mockSocket();
  const sessionId = '33333333-3333-4333-8333-333333333333';
  try {
    await controller.start(socket, 'owner', sessionId, 'en');
    await new Promise(r => setImmediate(r));
    const emit = state.geminiOptions.callbacks.onmessage;

    // Greeting completes so modelGenerating is false.
    emit({ serverContent: { modelTurn: { parts: [spokenChunk] }, outputTranscription: { text: 'Hello!' }, turnComplete: true } });
    assert.equal(socket.events.filter((e: any) => e.type === 'malvi:brain_audio').length, 1);

    // User speaks a follow-up, then taps manual Interrupt before Gemini emits any output chunk.
    emit({ serverContent: { inputTranscription: { text: 'Tell me a long story' } } });
    const contentBefore = state.geminiContent.length;
    controller.interrupt(socket, 'owner', sessionId, 'manual');
    assert.equal(state.geminiContent.length, contentBefore + 1, 'Manual interrupt must cancel a pending reply even before first output chunk');

    // Pending reply arrives and is discarded.
    emit({ serverContent: { modelTurn: { parts: [spokenChunk] }, outputTranscription: { text: 'Once upon a time' }, turnComplete: true } });
    assert.equal(socket.events.filter((e: any) => e.type === 'malvi:brain_audio').length, 1, 'Canceled pending reply must not play');

    // Subsequent turn plays normally.
    emit({ serverContent: { modelTurn: { parts: [spokenChunk] }, outputTranscription: { text: 'Ready for your next question.' }, turnComplete: true } });
    assert.equal(socket.events.filter((e: any) => e.type === 'malvi:brain_audio').length, 2);
  } finally {
    controller.closeSocket(socket);
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = prevKey;
    if (prevProvider === undefined) delete process.env.MALVI_BRAIN_PROVIDER; else process.env.MALVI_BRAIN_PROVIDER = prevProvider;
    delete (globalThis as any).__malviInterruptTest;
  }
});

test('SustainedSpeechGate ignores faint speaker echo while keeping normal speech barge-in responsive', () => {
  const gate = new SustainedSpeechGate();
  for (let i = 0; i < 6; i++) {
    assert.equal(gate.update(0.012, true), false, 'Faint residual speaker echo must not self-interrupt Malvi');
  }
  assert.equal(gate.update(0.04, true), false);
  assert.equal(gate.update(0.04, true), true, 'Sustained human speech still triggers barge-in');
});

test('SustainedSpeechGate caps noise floor under steady 0.015 RMS background noise so 0.04 speech still interrupts', () => {
  const gate = new SustainedSpeechGate();
  for (let i = 0; i < 120; i++) {
    assert.equal(gate.update(0.015, true), false, 'Steady background noise must not self-interrupt');
  }
  assert.equal(gate.update(0.04, true), false);
  assert.equal(gate.update(0.04, true), true, 'Speech at 0.04 RMS must still trigger barge-in under steady 0.015 noise');
});
