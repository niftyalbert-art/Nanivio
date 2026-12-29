import { GoogleGenAI, Modality, StartSensitivity, EndSensitivity, type Session } from '@google/genai';
import OpenAI from 'openai';
import { LiveWS } from 'openai/resources/live/ws';
import type { WebSocket } from 'ws';
import { liveAvatarService } from './liveAvatarService.ts';
import { getLiveBrainProviderConfig, type LiveBrainProviderId } from './brainProviderConfig.ts';
import { buildMalviLiveInstructions, malviLanguageInstruction, malviGreetingInstruction } from './malviSystemPrompt.ts';
import { getMalviLanguage, malviLanguageCoverage } from '../../lib/malviLanguages.ts';
import { IDLE_MS } from './redisStore.ts';
import { REFERENCE_TOOL_NAME, REFERENCE_TOOL_DESCRIPTION, REFERENCE_TOOL_PARAMETERS } from './referenceTools.ts';
import { createGeminiReferenceBridge, createOpenAIReferenceBridge } from './referenceToolBridges.ts';
import { createMalviSpeechQueue, MAX_SPEECH_TEXT } from './malviSpeech.ts';
import { markMalviPacketSent, malviTurnTimingSummary, newMalviTurnTiming, type MalviTurnTiming } from './malviTurnTiming.ts';
import { malviOpeningBoundary } from './malviResponsePacing.ts';
import { assertMalviVoiceLanguage, malviVoiceSetup, type MalviVoiceProvider } from './malviVoiceConfig.ts';
import { GeminiNativeVoice } from './geminiNativeVoice.ts';
import { MALVI_GEMINI_VOICE, malviGeminiVoiceDirection } from './geminiVoiceStyle.ts';
import { appendConversationMemory, conversationMemoryContext, readConversationMemory, MEMORY_TOOL, type MemoryState } from './conversationMemory.ts';
import { createConversationTools } from './conversationTools.ts';
import { requireMalviCapability } from './planAccess.ts';
import { WEB_TOOL } from './webResearch.ts';
import { MEDIA_TOOL } from './mediaResearch.ts';
import { MAPS_TOOL } from './mapTools.ts';
import { VOICE_COMMAND_TOOLS } from './voiceCommandTools.ts';
import { VISION_INSTRUCTION } from './visionInput.ts';
import { AssistantError } from './redisStore.ts';
import { getNanivioAppKnowledge } from './nanivioAppKnowledge.ts';
import { createLanguageControlTool, languageMentioned, parseLanguageControl } from './languageControl.ts';

type BrainEvent = (type: string, payload: Record<string, unknown>) => void;
type BrainConnection = {
  socket: WebSocket;
  owner: string;
  sessionId: string;
  provider: LiveBrainProviderId;
  language: string;
  interpreterPair: [string, string] | null;
  ready: boolean;
  changeLanguage: (code: string) => void;
  sendAudio: (base64: string) => void;
  endAudio: () => void;
  close: () => void;
  closeProvider: () => void;
  cancelGeneration: () => void;
  closed: boolean;
  lastActivityAt: number;
  idleTimer: ReturnType<typeof setTimeout> | null;
  hardTimer: ReturnType<typeof setTimeout> | null;
  outputActivityTimer: ReturnType<typeof setTimeout> | null;
  frameWindowStartedAt: number;
  framesInWindow: number;
  speech: ReturnType<typeof createMalviSpeechQueue>;
  speechProvider: MalviVoiceProvider;
  nativeVoice: GeminiNativeVoice;
  playbackUntil: number;
  outputLanguage: string | null;
  modelGenerating: boolean;
  recentUserText: string;
  transcript: string;
  openingSent: boolean;
  timing: MalviTurnTiming;
  outputCharacters: number;
  outputGeneration: number;
  interruptGeneration: number;
  startedAt: number;
  isFirstTurn: boolean;
  research: ReturnType<typeof createConversationTools>;
  memory: MemoryState;
  productKnowledge: string;
  memoryUser: string;
  memoryAssistant: string;
  memoryTurn: number;
  memoryWrites: Promise<unknown>;
  lastSpeech: Promise<void>;
  sendVision: (image: { data: string; mimeType: string }) => void;
  visionAt: number;
};

const MAX_INPUT_BYTES = 12_000;
const activeBySocket = new WeakMap<WebSocket, Map<string, BrainConnection>>();
const activeBySession = new Map<string, BrainConnection>();

function saveMemoryTurn(connection: BrainConnection) {
  const user = connection.memoryUser.trim(), assistant = connection.memoryAssistant.trim();
  connection.memoryUser = ''; connection.memoryAssistant = '';
  if (connection.interpreterPair || !connection.memory.enabled || !user) return; // Shared interpretation is not private account memory.
  const turn = ++connection.memoryTurn;
  const events = [
    { key: `${connection.sessionId}:${turn}:user`, role: 'user' as const, text: user },
    { key: `${connection.sessionId}:${turn}:assistant`, role: 'assistant' as const, text: assistant },
  ];
  // Never put a database round-trip on the speech/playback path.
  connection.memoryWrites = connection.memoryWrites.then(() =>
    appendConversationMemory(connection.owner, connection.memory.generation, events)).catch(() => {
      send(connection.socket, 'malvi:brain_memory', { sessionId: connection.sessionId, status: 'unavailable',
        message: 'This turn could not be saved to account memory.' });
    });
}

function send(socket: WebSocket, type: string, payload: Record<string, unknown>) {
  if (socket.readyState === 1) socket.send(JSON.stringify({ type, payload }));
}

function base64Buffer(value: unknown) {
  if (typeof value !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) return null;
  const bytes = Buffer.from(value, 'base64');
  return bytes.length > 0 ? bytes : null;
}

export const MALVI_INPUT_ACTIVITY = Object.freeze({
  disabled: false,
  startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_HIGH,
  endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_LOW,
  // Despite its name, the SDK defines this as minimum detected speech
  // duration, not a look-behind buffer. Keep short answers recognizable.
  prefixPaddingMs: 20,
  silenceDurationMs: 500,
});

function hasSpeech(pcm: Buffer) {
  const count = Math.floor(pcm.length / 2);
  if (!count) return false;
  let energy = 0;
  for (let i = 0; i < count; i += 1) {
    const sample = pcm.readInt16LE(i * 2) / 32768;
    energy += sample * sample;
  }
  return Math.sqrt(energy / count) >= 0.009;
}

function resamplePcm16kTo24k(input: Buffer) {
  const inputSamples = Math.floor(input.length / 2);
  const outputSamples = Math.floor(inputSamples * 1.5);
  const output = Buffer.allocUnsafe(outputSamples * 2);
  for (let i = 0; i < outputSamples; i += 1) {
    const position = i * 2 / 3;
    const left = Math.floor(position);
    const right = Math.min(left + 1, inputSamples - 1);
    const fraction = position - left;
    const value = Math.round(input.readInt16LE(left * 2) * (1 - fraction) + input.readInt16LE(right * 2) * fraction);
    output.writeInt16LE(Math.max(-32768, Math.min(32767, value)), i * 2);
  }
  return output;
}

function acceptsOutput(connection: BrainConnection) {
  if (!connection.outputLanguage) {
    connection.outputLanguage = connection.language;
    connection.openingSent = false;
    connection.outputCharacters = 0;
  }
  return connection.outputLanguage === connection.language;
}

async function refreshConversationActivity(connection: BrainConnection) {
  if (connection.closed) return;
  const now = Date.now();
  if (now - connection.lastActivityAt < 1000) return;
  connection.lastActivityAt = now;
  const activity = await liveAvatarService.activity(connection.owner, connection.sessionId);
  if (connection.closed) return;
  send(connection.socket, 'malvi:brain_activity', {
    sessionId: connection.sessionId, ...activity,
  });
  armIdleDeadline(connection, activity.idleDeadline, () => {
    send(connection.socket, 'malvi:brain_error', {
      sessionId: connection.sessionId, message: 'Malvi stopped after 60 seconds without conversation activity.',
    });
    void malviLiveBrainController.stopSession(connection.owner, connection.sessionId);
  });
}

const pendingInputActivity = new WeakSet<BrainConnection>();
function observeConversationActivity(connection: BrainConnection) {
  if (pendingInputActivity.has(connection)) return;
  pendingInputActivity.add(connection);
  void refreshConversationActivity(connection).catch(() => {
    if (connection.closed) return;
    send(connection.socket, 'malvi:brain_error', {
      sessionId: connection.sessionId, message: 'The live session could not confirm its activity. End it and start a new conversation.',
    });
    void malviLiveBrainController.stopSession(connection.owner, connection.sessionId);
  }).finally(() => { pendingInputActivity.delete(connection); });
}

// Gemini can deliver a long reply faster than it plays. Keep the idle deadline
// renewed until the projected playback ends so a listener is not cut off.
function keepOutputActive(connection: BrainConnection) {
  if (connection.outputActivityTimer || connection.closed) return;
  const wait = connection.playbackUntil - Date.now();
  if (wait <= 0) return;
  connection.outputActivityTimer = setTimeout(() => {
    connection.outputActivityTimer = null;
    // An interrupted reply resets playbackUntil; its canceled playback must not renew the deadline.
    if (connection.closed || !connection.playbackUntil) return;
    observeConversationActivity(connection);
    keepOutputActive(connection);
  }, Math.min(wait, 20_000));
}

function endTurn(socket: WebSocket, connection: BrainConnection) {
  const summary = malviTurnTimingSummary(connection.timing);
  if (summary.packets) console.info('[Malvi] Turn timing', {
    provider: connection.provider, speechProvider: connection.speechProvider, ...summary,
  });
  connection.timing = newMalviTurnTiming();
  send(socket, 'malvi:brain_turn_end', { sessionId: connection.sessionId, timing: summary });
}

async function flushAudio(socket: WebSocket, connection: BrainConnection, ended: boolean, boundary?: number) {
  if (connection.outputLanguage && connection.outputLanguage !== connection.language) {
    connection.transcript = '';
    if (ended) connection.outputLanguage = null;
    return;
  }
  const text = boundary ? connection.transcript.slice(0, boundary) : connection.transcript;
  const language = connection.language;
  const generation = connection.outputGeneration;
  connection.transcript = boundary ? connection.transcript.slice(boundary) : '';
  const previous = connection.lastSpeech;
  if (!text.trim()) {
    if (connection.outputLanguage && !connection.openingSent) throw new Error('Malvi’s brain did not provide the transcript required for her ElevenLabs voice.');
    if (ended) connection.outputLanguage = null;
    if (ended) {
      // Phrases may still be synthesizing; turn end must follow their audio.
      await previous;
      if (!connection.closed && generation === connection.outputGeneration) endTurn(socket, connection);
    }
    return;
  }
  if (ended) connection.outputLanguage = null;
  else connection.openingSent = true;
  let sent!: () => void;
  connection.lastSpeech = new Promise<void>(resolve => { sent = resolve; });
  try { await sendSpeech(socket, connection, text, language, generation, ended); }
  finally { sent(); }
}

async function sendSpeech(socket: WebSocket, connection: BrainConnection, text: string, language: string, generation: number, ended: boolean) {
  const requestedAt = Date.now();
  const audio = await connection.speech.speak(text, language);
  if (!audio || connection.closed || connection.language !== language || generation !== connection.outputGeneration) return;
  if (connection.isFirstTurn) console.info('[Malvi] First voice timing', {
    provider: connection.provider, sinceBrainStartMs: Date.now() - connection.startedAt,
    synthesisMs: Date.now() - requestedAt,
  });
  const pcm24k = audio.toString('base64');
  connection.playbackUntil = Math.max(Date.now(), connection.playbackUntil) + audio.length / 48;
  markMalviPacketSent(connection.timing, audio.length / 48);
  keepOutputActive(connection);
  send(socket, 'malvi:brain_audio', {
    sessionId: connection.sessionId,
    language,
    pcm24k,
    sampleRate: 24000,
    format: 'pcm_s16le',
    channels: 1,
    ended,
    greeting: connection.isFirstTurn,
    text,
    alignment: audio.alignment,
    durationMs: audio.length / 48,
    speechProvider: 'elevenlabs',
  });
  connection.isFirstTurn = false;
  if (ended) endTurn(socket, connection);
}

function flushNativeAudio(socket: WebSocket, connection: BrainConnection, ended = true) {
  if (connection.outputLanguage && connection.outputLanguage !== connection.language) {
    connection.nativeVoice.cancel();
    connection.transcript = '';
    if (ended) connection.outputLanguage = null;
    return;
  }
  const audio = connection.nativeVoice.finish(connection.transcript, ended);
  connection.transcript = '';
  if (ended) connection.outputLanguage = null;
  if (!audio) {
    if (ended) endTurn(socket, connection);
    return;
  }
  connection.playbackUntil = Math.max(Date.now(), connection.playbackUntil) + audio.durationMs;
  markMalviPacketSent(connection.timing, audio.durationMs);
  keepOutputActive(connection);
  send(socket, 'malvi:brain_audio', {
    ...audio, sessionId: connection.sessionId, language: connection.language,
    sampleRate: 24000, format: 'pcm_s16le', channels: 1, ended,
    greeting: connection.isFirstTurn, speechProvider: 'gemini', streaming: true,
  });
  connection.isFirstTurn = false;
  if (ended) endTurn(socket, connection);
}

/**
 * Voice each complete phrase as soon as it is transcribed instead of one opening
 * and then silence until the reply finishes. The speech queue keeps synthesis
 * in order; its depth stays bounded and the remainder flushes at turn end.
 */
function flushSentences(socket: WebSocket, connection: BrainConnection, failed: (message: string) => void) {
  while (connection.speech.queued < 2) {
    const boundary = malviOpeningBoundary(connection.transcript);
    if (!boundary) return;
    void flushAudio(socket, connection, false, boundary).catch(error =>
      failed(error instanceof Error ? error.message : 'Malvi’s voice could not complete.'));
  }
}

async function connectGemini(
  socket: WebSocket,
  connection: BrainConnection,
  onReady: () => void,
  onFailure: (message: string) => void,
) {
  const provider = getLiveBrainProviderConfig().providers.gemini;
  const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
  const handleReferences = createGeminiReferenceBridge(
    authorizedTools(connection), response => session.sendToolResponse(response),
    () => connection.closed, () => connection.interruptGeneration);
  const session: Session = await client.live.connect({
    model: provider.model,
    config: {
      responseModalities: [Modality.AUDIO],
      systemInstruction: buildMalviLiveInstructions(connection.language, connection.provider)
        + '\n\n' + connection.productKnowledge
        + conversationMemoryContext(connection.memory)
        + (connection.speechProvider === 'gemini' ? `\n\n${malviGeminiVoiceDirection(connection.language)}` : ''),
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: connection.speechProvider === 'gemini' ? MALVI_GEMINI_VOICE : 'Kore' } } },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      realtimeInputConfig: {
        automaticActivityDetection: MALVI_INPUT_ACTIVITY,
      },
      tools: [{ functionDeclarations: [{
        name: REFERENCE_TOOL_NAME, description: REFERENCE_TOOL_DESCRIPTION, parametersJsonSchema: REFERENCE_TOOL_PARAMETERS,
      }, MEMORY_TOOL, WEB_TOOL, MEDIA_TOOL, MAPS_TOOL, ...VOICE_COMMAND_TOOLS, createLanguageControlTool(malviVoiceSetup(process.env, connection.speechProvider).supportedLanguages)] }],
    },
    callbacks: {
      onmessage(message) {
        if (connection.closed || socket.readyState !== socket.OPEN) return;
        void handleReferences(message).catch(() => onFailure('The reference tool response could not reach the selected brain.'));
        const serverContent = message.serverContent;
        if (serverContent?.interrupted) {
          connection.interruptGeneration++;
          saveMemoryTurn(connection);
          connection.outputGeneration++;
          connection.speech.cancel(); connection.playbackUntil = 0;
          connection.nativeVoice.cancel();
          connection.transcript = '';
          connection.timing = newMalviTurnTiming();
          connection.modelGenerating = false;
          // The provider acknowledgement is the cancelled-generation boundary:
          // its old output precedes this event. A separate turnComplete is not
          // guaranteed here. Keep rejecting in-flight output until this ack,
          // then allow the next response instead of discarding a whole new turn.
          connection.outputLanguage = null;
          send(socket, 'malvi:brain_interrupted', { sessionId: connection.sessionId });
          return;
        }
        for (const part of serverContent?.modelTurn?.parts || []) {
          if (part.inlineData?.data && part.inlineData.mimeType?.startsWith('audio/pcm')) {
            // Native output is only retained after explicit voice selection.
            if (acceptsOutput(connection) && connection.speechProvider === 'gemini') {
              connection.modelGenerating = true;
              if (!connection.timing.firstModelAudioAt) connection.timing.firstModelAudioAt = Date.now();
              try { connection.nativeVoice.append(part.inlineData.data, part.inlineData.mimeType); }
              catch (error) { onFailure((error as Error).message); return; }
            }
          }
        }
        const inputText = serverContent?.inputTranscription?.text;
        if (inputText?.trim()) {
          connection.timing.userAt = Date.now();
          observeConversationActivity(connection);
          connection.memoryUser = (connection.memoryUser + inputText).slice(0,12000);
          connection.recentUserText = (connection.recentUserText + inputText).slice(-600);
          send(socket, 'malvi:brain_caption', { sessionId: connection.sessionId, text: inputText, role: 'user' });
        }
        const outputText = serverContent?.outputTranscription?.text;
        if (outputText && acceptsOutput(connection)) {
          connection.modelGenerating = true;
          if (!connection.timing.firstModelAudioAt && connection.speechProvider === 'elevenlabs') connection.timing.firstModelAudioAt = Date.now();
          connection.transcript += outputText;
          connection.memoryAssistant = (connection.memoryAssistant + outputText).slice(0,12000);
          connection.outputCharacters += outputText.length;
          if (connection.outputCharacters > MAX_SPEECH_TEXT) {
            onFailure('Malvi’s spoken response exceeded the text safety limit.');
            return;
          }
          send(socket, 'malvi:brain_caption', { sessionId: connection.sessionId, language: connection.outputLanguage, text: outputText, role: 'assistant' });
          if (!serverContent?.turnComplete && connection.speechProvider === 'elevenlabs') flushSentences(socket, connection, onFailure);
        }
        if (serverContent?.turnComplete) {
          connection.modelGenerating = false;
          saveMemoryTurn(connection);
        }
        if (serverContent?.turnComplete && connection.speechProvider === 'gemini') {
          try { flushNativeAudio(socket, connection); }
          catch (error) { onFailure((error as Error).message); }
          return;
        }
        if (connection.speechProvider === 'gemini' && connection.nativeVoice.ready(connection.transcript)) {
          try { flushNativeAudio(socket, connection, false); }
          catch (error) { onFailure((error as Error).message); }
        }
        if (serverContent?.turnComplete) void flushAudio(socket, connection, true).catch(error => {
          onFailure(error instanceof Error ? error.message : 'Malvi’s ElevenLabs voice could not complete the response.');
        });
      },
      onerror() { onFailure('The selected live voice provider reported an error.'); },
      onclose() { onFailure('The live brain connection closed.'); },
    },
  });
  connection.sendAudio = (base64) => {
    session.sendRealtimeInput({ audio: { data: base64, mimeType: 'audio/pcm;rate=16000' } });
  };
  connection.endAudio = () => session.sendRealtimeInput({ audioStreamEnd: true });
  // ClientContent interrupts current Gemini generation. Unlike a new completed
  // user turn, this does not request another response or fabricate microphone input.
  connection.cancelGeneration = () => session.sendClientContent({
    turns: [{ role: 'user', parts: [{ text: 'I interrupted this response. Stop speaking and wait for my next input.' }] }],
    turnComplete: false,
  });
  connection.sendVision = image => {
    connection.modelGenerating = true;
    session.sendRealtimeInput({ video: image });
    session.sendClientContent({ turns: [{ role: 'user', parts: [{ text: VISION_INSTRUCTION }] }], turnComplete: true });
  };
  connection.changeLanguage = code => {
    session.sendClientContent({
      turns: [{ role: 'user', parts: [{ text: `${malviLanguageInstruction(code, connection.provider)}\nInterpretation mode is off; continue normal conversation.${connection.isFirstTurn ? `\n${malviGreetingInstruction(code, connection.memory.hasPrevious)}` : ''}${connection.speechProvider === 'gemini' ? `\n${malviGeminiVoiceDirection(code)}` : ''}` }] }],
      turnComplete: false,
    });
  };
  connection.closeProvider = () => { void session.close(); };
  if (connection.closed) { connection.closeProvider(); return; }
  onReady();
  // The selected brain supplies the introduction in the selected language.
  // Do not play a separate English greeting through another provider.
  connection.modelGenerating = true;
  session.sendClientContent({
    turns: [{ role: 'user', parts: [{ text: malviGreetingInstruction(connection.language, connection.memory.hasPrevious) }] }],
    turnComplete: true,
  });
}

async function connectOpenAI(
  socket: WebSocket,
  connection: BrainConnection,
  onReady: () => void,
  onFailure: (message: string) => void,
) {
  const provider = getLiveBrainProviderConfig().providers.openai;
  const live = new LiveWS(new OpenAI({ apiKey: process.env.OPENAI_API_KEY!, maxRetries: 0 }));
  const handleReferences = createOpenAIReferenceBridge(
    authorizedTools(connection), event => live.send(event),
    () => connection.closed, () => connection.interruptGeneration);
  let started = false;
  let outputTimer: ReturnType<typeof setTimeout> | null = null;
  const scheduleSpeech = () => {
    if (outputTimer) clearTimeout(outputTimer);
    // GPT-Live transcripts have no done event. Use both audio and transcript
    // activity to delimit a quiet segment, including discarded interrupted text.
    outputTimer = setTimeout(() => {
      outputTimer = null;
      connection.modelGenerating = false;
      saveMemoryTurn(connection);
      void flushAudio(socket, connection, true).catch(error => {
        onFailure(error instanceof Error ? error.message : 'Malvi’s ElevenLabs voice could not complete the response.');
      });
    }, 700);
  };
  const timeout = setTimeout(() => onFailure('The selected live voice provider did not become ready.'), 12_000);
  live.on('event', (event: any) => {
    if (!event || connection.closed || socket.readyState !== socket.OPEN) return;
    void handleReferences(event).catch(() => onFailure('The reference tool response could not reach the selected brain.'));
    if (event.type === 'session.started') {
      if (!started) {
        started = true;
        connection.modelGenerating = true;
        clearTimeout(timeout);
        onReady();
      }
    } else if (event.type === 'session.output_audio.delta' && typeof event.delta === 'string') {
      if (acceptsOutput(connection)) connection.modelGenerating = true; // Never forward OpenAI's native voice.
      scheduleSpeech();
    } else if (event.type === 'session.output_transcript.delta' && typeof event.delta === 'string' && acceptsOutput(connection)) {
      connection.modelGenerating = true;
      connection.transcript += event.delta;
      connection.memoryAssistant = (connection.memoryAssistant + event.delta).slice(0,12000);
      connection.outputCharacters += event.delta.length;
      if (connection.outputCharacters > MAX_SPEECH_TEXT) {
        onFailure('Malvi’s spoken response exceeded the text safety limit.');
        return;
      }
      send(socket, 'malvi:brain_caption', { sessionId: connection.sessionId, language: connection.outputLanguage, text: event.delta, role: 'assistant' });
      flushSentences(socket, connection, onFailure);
      scheduleSpeech();
    } else if (event.type === 'session.input_transcript.delta' && typeof event.delta === 'string') {
      if (event.delta.trim()) observeConversationActivity(connection);
      connection.memoryUser = (connection.memoryUser + event.delta).slice(0,12000);
      connection.recentUserText = (connection.recentUserText + event.delta).slice(-600);
      send(socket, 'malvi:brain_caption', { sessionId: connection.sessionId, text: event.delta, role: 'user' });
    } else if (event.type === 'session.closed') {
      onFailure('The live brain session ended.');
    } else if (typeof event.type === 'string' && event.type.includes('error')) {
      onFailure('The selected live voice provider could not process the conversation.');
    }
  });
  live.on('error', () => onFailure('The selected live voice provider could not connect.'));
  live.socket.on('open', () => {
    live.send({
      type: 'session.start',
      session: {
        model: provider.model,
        instructions: `${buildMalviLiveInstructions(connection.language, connection.provider)}\n${connection.productKnowledge}${conversationMemoryContext(connection.memory)}\n${malviGreetingInstruction(connection.language, connection.memory.hasPrevious)}`,
        audio: { format: { type: 'audio/pcm', rate: 24000 }, output: { voice: process.env.MALVI_OPENAI_VOICE || 'marin' } },
        delegation: {
          type: 'responses',
          responses: {
            ...(process.env.MALVI_OPENAI_REASONING_MODEL ? { model: process.env.MALVI_OPENAI_REASONING_MODEL } : {}),
            instructions: buildMalviLiveInstructions(connection.language, connection.provider) + '\n' + connection.productKnowledge + conversationMemoryContext(connection.memory),
            tools: [{ type: 'function', name: REFERENCE_TOOL_NAME, description: REFERENCE_TOOL_DESCRIPTION, parameters: REFERENCE_TOOL_PARAMETERS, strict: true },
              ...[MEMORY_TOOL, WEB_TOOL, MEDIA_TOOL, MAPS_TOOL, ...VOICE_COMMAND_TOOLS, createLanguageControlTool(malviVoiceSetup(process.env, connection.speechProvider).supportedLanguages)].map(tool => ({ type: 'function', name: tool.name, description: tool.description, parameters: tool.parametersJsonSchema, strict: true }))],
            tool_choice: 'auto', parallel_tool_calls: false,
          },
        },
      },
    } as any);
  });
  live.socket.on('close', () => {
    clearTimeout(timeout);
    if (started) onFailure('The live brain connection closed.');
  });
  connection.sendAudio = (base64) => {
    const pcm16 = base64Buffer(base64);
    if (!pcm16) return;
    const pcm24k = resamplePcm16kTo24k(pcm16).toString('base64');
    live.send({ type: 'session.input_audio.append', audio: pcm24k } as any);
  };
  connection.endAudio = () => {};
  // This Live protocol has no documented response-cancel command. Fail closed
  // rather than leave billable generation running behind a locally muted UI.
  connection.cancelGeneration = () => onFailure('The conversation was interrupted and stopped. Start a new conversation when you are ready.');
  connection.changeLanguage = code => {
    live.send({
      type: 'session.instructions.append',
      content: `${malviLanguageInstruction(code, connection.provider)}\nInterpretation mode is off; continue normal conversation.${connection.isFirstTurn ? `\n${malviGreetingInstruction(code)}` : ''}`,
      delegation_id: null,
    });
  };
  connection.closeProvider = () => {
    clearTimeout(timeout);
    if (outputTimer) clearTimeout(outputTimer);
    live.close();
  };
}

function authorizedTools(connection: BrainConnection) {
  return async (name: string | undefined, args: unknown) => {
    const generation = connection.interruptGeneration;
    // Provider arguments never select an account. Reauthorize the server-owned
    // session before accessing memory or starting any external tool operation.
    await liveAvatarService.owned(connection.owner, connection.sessionId);
    if (connection.closed || generation !== connection.interruptGeneration) return { error: 'This request was cancelled.' };
    return connection.research(name, args);
  };
}

function createConnection(socket: WebSocket, userId: string, sessionId: string, language: string, voiceOnly = false, speechProvider: MalviVoiceProvider = malviVoiceSetup().provider,
  memory: MemoryState = { enabled: false, generation: 0, messages: [], hasPrevious: false }, productKnowledge = ''): BrainConnection {
  const connection: BrainConnection = {
    socket,
    owner: userId,
    sessionId,
    provider: 'gemini',
    language,
    interpreterPair: null,
    productKnowledge,
    ready: false,
    changeLanguage: () => {},
    sendAudio: () => {},
    endAudio: () => {},
    closed: false,
    closeProvider: () => {},
    cancelGeneration: () => {},
    close: () => {
      if (connection.closed) return;
      saveMemoryTurn(connection);
      connection.closed = true;
      connection.outputGeneration++;
      connection.speech.close();
      connection.nativeVoice.cancel();
      if (connection.idleTimer) clearTimeout(connection.idleTimer);
      if (connection.hardTimer) clearTimeout(connection.hardTimer);
      if (connection.outputActivityTimer) clearTimeout(connection.outputActivityTimer);
      connection.closeProvider();
      if (voiceOnly) void liveAvatarService.stop(userId, sessionId).catch(() => {});
    },
    lastActivityAt: 0,
    idleTimer: null,
    hardTimer: null,
    outputActivityTimer: null,
    frameWindowStartedAt: 0,
    framesInWindow: 0,
    speech: createMalviSpeechQueue(),
    speechProvider,
    nativeVoice: new GeminiNativeVoice(),
    playbackUntil: 0,
    outputLanguage: null,
    modelGenerating: false,
    recentUserText: '',
    transcript: '',
    openingSent: false,
    timing: newMalviTurnTiming(),
    outputCharacters: 0,
    outputGeneration: 0,
    interruptGeneration: 0,
    startedAt: Date.now(),
    isFirstTurn: true,
    memory, memoryUser: '', memoryAssistant: '', memoryTurn: 0, memoryWrites: Promise.resolve(), lastSpeech: Promise.resolve(),
    sendVision: () => { throw new AssistantError(409, 'VISION_NOT_READY', 'Start a connected Gemini conversation before sharing a view.'); },
    visionAt: 0,
    research: createConversationTools(userId,
      payload => send(socket, 'malvi:brain_sources', { sessionId, ...payload }),
      () => connection.closed,
      async args => {
        if (!connection.ready || connection.closed) throw new Error('Start a connected Malvi conversation before changing language.');
        const selection = parseLanguageControl(args, code => assertMalviVoiceLanguage(code, connection.speechProvider));
        const requested = selection.interpreterPair ?? [selection.language.code];
        const active = new Set([connection.language, ...(connection.interpreterPair ?? [])]);
        if (!requested.every(code => active.has(code) || languageMentioned(connection.recentUserText, code))) {
          throw new Error(`Not switched: the user did not name ${selection.language.name}. Keep replying in ${getMalviLanguage(connection.language).name}. Only switch after the user says the language name.`);
        }
        await liveAvatarService.owned(userId, sessionId);
        if (connection.closed) throw new Error('The conversation has ended.');
        applyConversationLanguage(connection, selection.language.code, selection.interpreterPair, 'voice');
        return { switched: true, language: selection.language.code, name: selection.language.name,
          interpreterPair: selection.interpreterPair,
          instruction: `${malviLanguageInstruction(selection.language.code, connection.provider)}\n${connection.speechProvider === 'gemini' ? malviGeminiVoiceDirection(selection.language.code) : ''}\n${selection.interpreterPair ? 'Interpret faithfully into the selected listener language; do not answer the translated content as a question to you.' : 'Interpretation mode is off. Continue normal conversation in the confirmed language.'}` };
      },
      () => Boolean(connection.interpreterPair),
      ({ languageA, languageB }) => {
        if (!connection.closed) {
          applyConversationLanguage(connection, languageA, [languageA, languageB], 'voice');
        }
      },
    ),
  };
  const providerConfig = getLiveBrainProviderConfig();
  assertMalviVoiceLanguage(language, speechProvider);
  const speechConfig = malviVoiceSetup(process.env, speechProvider);
  if (!speechConfig.configured) throw new Error(`Malvi’s voice setup requires ${speechConfig.missing.join(', ')}.`);
  if (!providerConfig.configured || !providerConfig.selectedProvider) {
    throw new Error(providerConfig.missing[0] ? `Live brain setup required: ${providerConfig.missing[0]}.` : 'Choose gemini or openai in MALVI_BRAIN_PROVIDER.');
  }
  connection.provider = providerConfig.selectedProvider;
  const fail = (message: string) => {
    if (connection.closed) return;
    send(socket, 'malvi:brain_error', { sessionId, message });
    connection.close();
    activeBySession.delete(sessionId);
    activeBySocket.get(socket)?.delete(sessionId);
  };
  const ready = () => {
    if (connection.closed) return;
    connection.ready = true;
    send(socket, 'malvi:brain_ready', { sessionId, provider: connection.provider, language: connection.language,
      speechProvider, coverage: malviLanguageCoverage(connection.language, connection.provider) });
  };
  if (connection.provider === 'gemini') void connectGemini(socket, connection, ready, fail).catch(() => fail('Gemini Live could not connect.'));
  else void connectOpenAI(socket, connection, ready, fail).catch(() => fail('OpenAI GPT-Live could not connect.'));
  return connection;
}

function armIdleDeadline(connection: BrainConnection, deadline: number, expired: () => void) {
  if (connection.idleTimer) clearTimeout(connection.idleTimer);
  connection.idleTimer = setTimeout(() => {
    // An explicit interrupt can extend the shared deadline through HTTP.
    // Re-read it rather than closing an active conversation using a stale timer.
    void liveAvatarService.owned(connection.owner, connection.sessionId).then(record => {
      if (connection.closed) return;
      if (record.deadline > Date.now()) armIdleDeadline(connection, record.deadline, expired);
      else expired();
    }).catch(() => { if (!connection.closed) expired(); });
  }, Math.max(1, deadline - Date.now() + 50));
}

function applyConversationLanguage(connection: BrainConnection, code: string, pair: [string, string] | null, source: 'voice' | 'selection') {
  if (pair || connection.interpreterPair) { connection.memoryUser = ''; connection.memoryAssistant = ''; }
  connection.outputGeneration++;
  connection.speech.cancel(); connection.nativeVoice.cancel();
  connection.playbackUntil = 0; connection.transcript = ''; connection.recentUserText = '';
  // A manual update can arrive mid-turn: retain its old language marker until
  // that turn ends, so late old-language audio is discarded rather than relabelled.
  // A voice tool result resumes the current turn in the confirmed new language.
  if (source === 'voice') connection.outputLanguage = null;
  send(connection.socket, 'malvi:brain_interrupted', { sessionId: connection.sessionId });
  if (source === 'selection') connection.changeLanguage(code);
  connection.language = code; connection.interpreterPair = pair;
  send(connection.socket, 'malvi:brain_language', { sessionId: connection.sessionId,
    language: code, source, interpreterPair: pair, provider: connection.provider,
    coverage: malviLanguageCoverage(code, connection.provider) });
}

export const malviLiveBrainController = {
  async revokeMemory(userId: string) {
    const sessions = [...activeBySession.values()].filter(c => c.owner === userId && c.memory.enabled);
    const stopped = await Promise.allSettled(sessions.map(async connection => {
      send(connection.socket, 'malvi:brain_error', { sessionId: connection.sessionId,
        message: 'Saved memory was disabled or deleted. Start a new conversation without the previous context.' });
      await this.stopSession(userId, connection.sessionId);
      await liveAvatarService.stop(userId, connection.sessionId);
    }));
    return stopped.every(result => result.status === 'fulfilled');
  },
  async start(socket: WebSocket, userId: string, sessionId: string, requestedLanguage?: unknown) {
    try {
      const session = await liveAvatarService.owned(userId, sessionId);
      const language = getMalviLanguage(requestedLanguage ?? session.language ?? 'en');
      const existing = activeBySocket.get(socket)?.get(sessionId);
      if (existing) return;
      const current = activeBySession.get(sessionId);
      if (current) throw new Error('This live session already has an active brain connection.');
      let memory: MemoryState | undefined;
      const knowledge = getNanivioAppKnowledge();
      try { await requireMalviCapability(userId, 'memory'); memory = await readConversationMemory(userId); }
      catch {
        send(socket, 'malvi:brain_memory', { sessionId, status: 'unavailable', message: 'Saved account memory is unavailable. This session can continue without it.' });
      }
      const productKnowledge = await knowledge;
      // Memory lookup is asynchronous: recheck after it to prevent duplicate starts.
      if (activeBySession.has(sessionId)) return;
      const fresh = await liveAvatarService.owned(userId, sessionId);
      if (socket.readyState !== socket.OPEN || activeBySession.has(sessionId)) return;
      const connection = createConnection(socket, userId, sessionId, language.code, fresh.mode === 'VOICE_TEST' || fresh.mode === 'VOICE_ONLY', fresh.speechProvider, memory, productKnowledge);
      if (!activeBySocket.has(socket)) activeBySocket.set(socket, new Map());
      activeBySocket.get(socket)!.set(sessionId, connection);
      activeBySession.set(sessionId, connection);
      connection.lastActivityAt = Date.now();
      armIdleDeadline(connection, fresh.deadline || Date.now() + IDLE_MS, () => {
        send(socket, 'malvi:brain_error', { sessionId, message: 'Malvi stopped after 60 seconds without conversation activity.' });
        void this.stopSession(userId, sessionId);
      });
      if (Number.isFinite(session.hardDeadline)) {
        connection.hardTimer = setTimeout(() => {
          send(socket, 'malvi:brain_error', { sessionId, message: 'Malvi reached the maximum session duration.' });
          void this.stopSession(userId, sessionId);
        }, Math.max(0, session.hardDeadline - Date.now()));
      }
    } catch (error) {
      send(socket, 'malvi:brain_error', {
        sessionId,
        message: error instanceof Error ? error.message : 'The live brain could not start.',
      });
    }
  },
  async shareVision(userId: string, sessionId: string, image: { data: string; mimeType: string }) {
    const connection = activeBySession.get(sessionId);
    if (!connection || connection.owner !== userId || connection.closed || !connection.ready) {
      throw new AssistantError(409, 'VISION_NOT_READY', 'Start a connected conversation before sharing a view.');
    }
    if (connection.provider !== 'gemini') throw new AssistantError(409, 'VISION_PROVIDER_UNSUPPORTED', 'Camera sharing currently requires the administrator-selected Gemini live brain.');
    if (Date.now() - connection.visionAt < 2000) throw new AssistantError(429, 'VISION_RATE_LIMIT', 'Wait two seconds before sharing another image.');
    connection.visionAt = Date.now();
    connection.memoryUser = (connection.memoryUser + '\nI explicitly shared one image for discussion. The image itself is not saved to conversation history.').slice(0,12000);
    connection.sendVision(image);
    await liveAvatarService.activity(userId, sessionId);
  },
  async language(socket: WebSocket, userId: string, sessionId: string, requestedLanguage: unknown) {
    try {
      const language = getMalviLanguage(requestedLanguage);
      const connection = activeBySocket.get(socket)?.get(sessionId);
      if (!connection || connection.owner !== userId || connection.closed || !connection.ready) {
        throw new Error('Start Malvi’s live conversation before changing its language.');
      }
      await liveAvatarService.owned(userId, sessionId);
      if (connection.closed) return;
      assertMalviVoiceLanguage(language.code, connection.speechProvider);
      // Updating a preference neither changes providers nor extends idle time.
      // Discard the old spoken turn before applying the new preference.
      applyConversationLanguage(connection, language.code, null, 'selection');
    } catch (error) {
      send(socket, 'malvi:brain_language_error', {
        sessionId,
        message: error instanceof Error ? error.message : 'The selected language could not be applied.',
      });
    }
  },
  inputReadiness(socket: WebSocket, userId: string, sessionId: string) {
    const connection = activeBySocket.get(socket)?.get(sessionId);
    if (!connection || connection.owner !== userId || connection.closed || !connection.ready) return null;
    return { provider: connection.provider, language: connection.language };
  },
  async audio(socket: WebSocket, userId: string, sessionId: string, encoded: unknown, current = () => true): Promise<boolean> {
    const connection = activeBySocket.get(socket)?.get(sessionId);
    if (!connection || connection.owner !== userId || connection.closed || !connection.ready || !current()) {
      send(socket, 'malvi:brain_error', { sessionId, message: 'The live brain session is not active for this account.' });
      return false;
    }
    if (typeof encoded !== 'string' || encoded.length > Math.ceil(MAX_INPUT_BYTES / 3) * 4 + 4) {
      send(socket, 'malvi:brain_error', { sessionId, message: 'The microphone audio frame exceeded the safe size limit.' });
      return false;
    }
    const now = Date.now();
    if (now - connection.frameWindowStartedAt >= 1000) {
      connection.frameWindowStartedAt = now;
      connection.framesInWindow = 0;
    }
    connection.framesInWindow += 1;
    if (connection.framesInWindow > 12) {
      send(socket, 'malvi:brain_error', { sessionId, message: 'The microphone is sending audio too quickly. Turn it off and try again.' });
      return false;
    }
    const pcm = base64Buffer(encoded);
    if (!pcm || pcm.length > MAX_INPUT_BYTES || pcm.length % 2 !== 0) {
      send(socket, 'malvi:brain_error', { sessionId, message: 'The microphone audio frame was invalid.' });
      return false;
    }
    // Do not cancel from a single RMS frame: noise and speaker echo can cross
    // that threshold. The provider's VAD and the echo-processed client's
    // sustained barge-in gate own interruption. Every frame still reaches ASR.
    if (connection.closed || !current() || socket.readyState !== socket.OPEN) return false;
    // The gateway delivers frames in order. A Redis/account round-trip here
    // stalls every following frame and can exhaust its bounded input queue.
    // Owned-session checks and local expiry still gate input; failed activity
    // confirmation closes the session asynchronously, without replaying audio.
    connection.sendAudio(pcm.toString('base64'));
    if (hasSpeech(pcm)) observeConversationActivity(connection);
    return true;
  },
  endAudio(socket: WebSocket, userId: string, sessionId: string) {
    const connection = activeBySocket.get(socket)?.get(sessionId);
    if (connection?.owner === userId) connection.endAudio();
  },
  interrupt(socket: WebSocket, userId: string, sessionId: string, reason: 'barge-in' | 'manual' = 'manual') {
    const connection = activeBySocket.get(socket)?.get(sessionId);
    if (!connection || connection.owner !== userId || connection.closed) return;
    if (connection.outputLanguage === 'interrupted') {
      // A duplicate client request must not inject another synthetic user turn
      // or cancel the user's new input while provider acknowledgement is pending.
      send(socket, 'malvi:brain_interrupted', { sessionId });
      return;
    }
    connection.outputGeneration++;
    connection.interruptGeneration++;
    connection.speech.cancel();
    connection.nativeVoice.cancel();
    connection.playbackUntil = 0;
    connection.transcript = '';
    if (reason === 'barge-in' && !connection.modelGenerating) {
      // The provider already finished generating (turnComplete fired) while the
      // avatar was still playing buffered audio. For voice barge-in, do NOT mark
      // outputLanguage as 'interrupted' or inject a synthetic text turn—doing so
      // would silently discard the user's entire next response because no
      // provider interrupted event will ever arrive for an already-completed turn.
      connection.outputLanguage = null;
      send(socket, 'malvi:brain_interrupted', { sessionId });
      return;
    }
    // Discard the remainder of the in-flight response until the provider ends
    // or interrupts it.
    connection.outputLanguage = 'interrupted';
    send(socket, 'malvi:brain_interrupted', { sessionId });
    // For Gemini speech barge-in, the user's live audio is already streaming to
    // Gemini's native VAD; avoid injecting a synthetic clientContent text turn.
    if (reason === 'barge-in' && connection.provider === 'gemini') return;
    try { connection.cancelGeneration(); }
    catch {
      send(socket, 'malvi:brain_error', { sessionId, message: 'The interrupted conversation could not be stopped safely. Start a new conversation.' });
      void this.stopSession(userId, sessionId);
    }
  },
  async stopSession(userId: string, sessionId: string) {
    const connection = activeBySession.get(sessionId);
    if (!connection || connection.owner !== userId) return;
    connection.close();
    activeBySession.delete(sessionId);
    activeBySocket.get(connection.socket)?.delete(sessionId);
  },
  closeSocket(socket: WebSocket) {
    const connections = activeBySocket.get(socket);
    if (!connections) return;
    for (const [sessionId, connection] of connections) {
      connection.close();
      activeBySession.delete(sessionId);
    }
    connections.clear();
    activeBySocket.delete(socket);
  },
};

export { getLiveBrainProviderConfig, hasSpeech, resamplePcm16kTo24k };
