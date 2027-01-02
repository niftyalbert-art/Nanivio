import { AssistantError, getAssistantStore } from './redisStore.ts';
import { DEFAULT_MALVI_VOICE_PROVIDER, parseMalviVoiceProvider, type MalviVoiceProvider } from './malviVoiceConfig.ts';

/** Shared admin policy, not a browser preference. Existing sessions keep their saved provider. */
export async function getManagedMalviVoice(store = getAssistantStore, env: NodeJS.ProcessEnv = process.env): Promise<MalviVoiceProvider> {
  let saved: string | null = null;
  if (env.REDIS_URL) {
    try { saved = await (await store()).getVoiceProvider(); }
    catch {
      // Never substitute a different voice or start an unmetered session when
      // the shared policy store cannot be reached.
      throw new AssistantError(503, 'REDIS_UNAVAILABLE', 'Malvi Live could not verify its shared voice settings. Check the server’s Redis connection. No session was started.');
    }
  }
  try {
    return parseMalviVoiceProvider(saved ?? env.MALVI_VOICE_PROVIDER ?? DEFAULT_MALVI_VOICE_PROVIDER);
  } catch {
    throw new AssistantError(503, 'VOICE_POLICY_INVALID', 'An administrator must configure a valid Malvi voice provider.');
  }
}

export async function saveManagedMalviVoice(provider: MalviVoiceProvider) {
  await (await getAssistantStore()).setVoiceProvider(provider);
}
