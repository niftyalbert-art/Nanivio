import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PREPARE_CALL_TOOL,
  PREPARE_CHAT_TOOL,
  START_CALL_MEDIATION_TOOL,
  VOICE_COMMAND_TOOLS,
  prepareCallCommand,
  prepareChatCommand,
  prepareCallMediation,
} from '../src/server/assistant/voiceCommandTools.ts';
import { createConversationTools } from '../src/server/assistant/conversationTools.ts';
import { MEMORY_TOOL_NAME } from '../src/server/assistant/conversationMemory.ts';

test('all voice command tool schemas list every property in required for OpenAI strict mode', () => {
  for (const tool of VOICE_COMMAND_TOOLS) {
    const props = Object.keys(tool.parametersJsonSchema.properties);
    const req = new Set<string>(tool.parametersJsonSchema.required);
    assert.equal(tool.parametersJsonSchema.additionalProperties, false);
    for (const p of props) {
      assert.ok(req.has(p), `${tool.name} is missing "${p}" in required`);
    }
  }
});

test('prepareCallCommand validates recipient, callType, and optional targetLanguage', () => {
  const res = prepareCallCommand({
    recipient: 'Ama Mensah',
    nvId: 'NV 482-190',
    callType: 'video',
    enableLangpretation: true,
    targetLanguage: 'fr',
  });
  assert.equal(res.voiceAction.kind, 'call');
  assert.equal(res.voiceAction.nvId, '482190');
  assert.equal(res.voiceAction.callType, 'video');
  assert.equal(res.voiceAction.targetLanguage, 'fr');
  assert.equal(res.confirmationRequired, true);

  assert.throws(() => prepareCallCommand({ recipient: '', callType: 'audio' }));
  assert.throws(() => prepareCallCommand({ recipient: 'Ama', callType: 'invalid' }));
});

test('prepareChatCommand validates recipient and message text', () => {
  const res = prepareChatCommand({
    recipient: 'Kwame',
    message: 'I will arrive in 10 minutes.',
    targetLanguage: 'ak',
  });
  assert.equal(res.voiceAction.kind, 'chat');
  assert.equal(res.voiceAction.message, 'I will arrive in 10 minutes.');
  assert.equal(res.voiceAction.targetLanguage, 'ak');
  assert.equal(res.confirmationRequired, true);

  assert.throws(() => prepareChatCommand({ recipient: 'Kwame', message: '   ' }));
});

test('createConversationTools dispatches voice commands and pauses private memory during call mediation', async () => {
  const notifications: Record<string, unknown>[] = [];
  let mediating = false;
  const run = createConversationTools(
    'user-1',
    (payload) => notifications.push(payload),
    () => false,
    undefined,
    () => mediating,
    () => { mediating = true; },
  );

  const callRes: any = await run(PREPARE_CALL_TOOL.name, { recipient: 'Ama', callType: 'audio' });
  assert.equal(callRes.voiceAction.kind, 'call');

  const chatRes: any = await run(PREPARE_CHAT_TOOL.name, { recipient: 'Ama', message: 'Hello!' });
  assert.equal(chatRes.voiceAction.kind, 'chat');

  const medRes: any = await run(START_CALL_MEDIATION_TOOL.name, { languageA: 'en', languageB: 'fr' });
  assert.equal(medRes.mediationActive, true);
  assert.equal(mediating, true);
  assert.equal(notifications.length, 3);

  const memBlocked: any = await run(MEMORY_TOOL_NAME, { query: 'my secret' });
  assert.match(memBlocked.error, /unavailable during shared interpretation/i);
  assert.throws(() => prepareCallMediation({ languageA: 'en', languageB: 'en' }));
});
