/** International languages handled natively by Gemini for Langpretation & Business Meetings. */
export const INTERNATIONAL_LANGUAGES = ['en', 'fr', 'es', 'ar', 'de', 'it', 'pt', 'zh', 'ja', 'ko'] as const;

export function supportsInternationalPair(source: string, target: string): boolean {
  return source !== target
    && INTERNATIONAL_LANGUAGES.some(code => code === source)
    && INTERNATIONAL_LANGUAGES.some(code => code === target);
}
