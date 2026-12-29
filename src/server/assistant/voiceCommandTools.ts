import { requireLanguage } from '../../lib/translator-engine/languagePlan.ts';

export const PREPARE_CALL_TOOL = {
  name: 'prepare_call_command',
  description:
    'Prepare a Nanivio audio or video call to a named contact or NV-ID explicitly requested by the user. Does not place the call silently; returns a confirmation action card for the user to tap and start the call. Pass empty string "" for nvId or targetLanguage when not provided.',
  parametersJsonSchema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      recipient: { type: 'string', minLength: 1, maxLength: 120 },
      nvId: { type: 'string', maxLength: 32 },
      callType: { type: 'string', enum: ['audio', 'video'] },
      enableLangpretation: { type: 'boolean' },
      targetLanguage: { type: 'string', maxLength: 16 },
    },
    required: ['recipient', 'nvId', 'callType', 'enableLangpretation', 'targetLanguage'],
  },
};

export const PREPARE_CHAT_TOOL = {
  name: 'prepare_chat_command',
  description:
    'Prepare a Nanivio chat message to a named contact or NV-ID explicitly requested by the user. Does not send the message silently; returns a confirmation action card for the user to review and tap Send. Pass empty string "" for nvId or targetLanguage when not provided.',
  parametersJsonSchema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      recipient: { type: 'string', minLength: 1, maxLength: 120 },
      nvId: { type: 'string', maxLength: 32 },
      message: { type: 'string', minLength: 1, maxLength: 1000 },
      targetLanguage: { type: 'string', maxLength: 16 },
    },
    required: ['recipient', 'nvId', 'message', 'targetLanguage'],
  },
};

export const START_CALL_MEDIATION_TOOL = {
  name: 'start_call_mediation',
  description:
    'Start live shared-microphone / speakerphone two-user interpretation between two distinct supported Nanivio languages. Both speakers must be audible to this device microphone; this does not join a remote Agora call channel automatically. Private account memory is disabled during shared interpretation. Pass empty string "" for participantA or participantB when unnamed.',
  parametersJsonSchema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      languageA: { type: 'string', minLength: 2, maxLength: 16 },
      languageB: { type: 'string', minLength: 2, maxLength: 16 },
      participantA: { type: 'string', maxLength: 80 },
      participantB: { type: 'string', maxLength: 80 },
    },
    required: ['languageA', 'languageB', 'participantA', 'participantB'],
  },
};

export const VOICE_COMMAND_TOOLS = [
  PREPARE_CALL_TOOL,
  PREPARE_CHAT_TOOL,
  START_CALL_MEDIATION_TOOL,
] as const;

export const VOICE_COMMAND_TOOL_NAMES = new Set<string>(
  VOICE_COMMAND_TOOLS.map((t) => t.name),
);

function cleanShort(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, max);
}

function cleanNvId(value: unknown): string | undefined {
  const digits = cleanShort(value, 32).replace(/\D/g, '');
  return digits.length >= 4 && digits.length <= 16 ? digits : undefined;
}

export function prepareCallCommand(args: unknown) {
  const a = (args && typeof args === 'object' ? args : {}) as Record<string, unknown>;
  const recipient = cleanShort(a.recipient, 120);
  const nvId = cleanNvId(a.nvId);
  if (!recipient && !nvId) {
    throw new Error('Specify who you want to call (contact name or NV-ID).');
  }
  const callType = a.callType === 'video' ? 'video' : a.callType === 'audio' ? 'audio' : null;
  if (!callType) throw new Error('Choose an audio or video call.');
  const enableLangpretation = Boolean(a.enableLangpretation);
  let targetLanguage: string | undefined;
  if (typeof a.targetLanguage === 'string' && a.targetLanguage.trim()) {
    const code = a.targetLanguage.trim().toLowerCase();
    requireLanguage(code);
    targetLanguage = code;
  }
  return {
    voiceAction: {
      kind: 'call' as const,
      recipient: recipient || `NV ${nvId}`,
      nvId,
      callType,
      enableLangpretation,
      targetLanguage,
    },
    confirmationRequired: true,
    note: 'Ask the user to confirm and tap Start Call on the action card.',
  };
}

export function prepareChatCommand(args: unknown) {
  const a = (args && typeof args === 'object' ? args : {}) as Record<string, unknown>;
  const recipient = cleanShort(a.recipient, 120);
  const nvId = cleanNvId(a.nvId);
  if (!recipient && !nvId) {
    throw new Error('Specify who should receive the chat message.');
  }
  const message = cleanShort(a.message, 1000);
  if (!message) throw new Error('Provide the message text to send.');
  let targetLanguage: string | undefined;
  if (typeof a.targetLanguage === 'string' && a.targetLanguage.trim()) {
    const code = a.targetLanguage.trim().toLowerCase();
    requireLanguage(code);
    targetLanguage = code;
  }
  return {
    voiceAction: {
      kind: 'chat' as const,
      recipient: recipient || `NV ${nvId}`,
      nvId,
      message,
      targetLanguage,
    },
    confirmationRequired: true,
    note: 'Read back the recipient and message briefly and ask the user to tap Send.',
  };
}

export function prepareCallMediation(args: unknown) {
  const a = (args && typeof args === 'object' ? args : {}) as Record<string, unknown>;
  const languageA = cleanShort(a.languageA, 16).toLowerCase();
  const languageB = cleanShort(a.languageB, 16).toLowerCase();
  requireLanguage(languageA);
  requireLanguage(languageB);
  if (languageA === languageB) {
    throw new Error('Choose two different languages for two-user call mediation.');
  }
  const participantA = cleanShort(a.participantA, 80) || 'Speaker A';
  const participantB = cleanShort(a.participantB, 80) || 'Speaker B';
  return {
    voiceAction: {
      kind: 'mediate_call' as const,
      languageA,
      languageB,
      participantA,
      participantB,
    },
    mediationActive: true,
    note: `Shared-microphone / speakerphone two-user interpretation active between ${languageA} and ${languageB}. Keep both speakers audible to this microphone (remote call-channel audio is not joined automatically). Translate each turn faithfully into the other participant's language only; private account memory is paused.`,
  };
}
