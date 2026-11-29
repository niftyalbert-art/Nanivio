# Nanivio Langpretation implementation plan

## Objective

Deliver a reliable, accessible, two-way live Langpretation experience inside existing Nanivio audio/video calls. Preserve the existing call path and provider capabilities, keep secrets server-side, and make every optional feature fail safely.

## Confirmed baseline from the current implementation review

- The realtime call server currently wires the Palabra live speech-to-speech gateway.
- The browser call experience has a separate live-call translation service using browser media APIs.
- Khaya and Sunbird provider routes exist for selected African-language capabilities.
- International text translation currently falls back to Gemini in the translation router; an Azure Translator route was not found in that active router.
- An authenticated Azure Speech token endpoint exists, but the frontend's current live speech path does not appear to consume that token.
- Azure environment variable names are present in the example configuration, but the actual secret values are not configured. No Azure live connectivity has been demonstrated.
- Production documentation and active code disagree about whether Azure or Palabra is the authoritative live-call provider. The implementation must resolve this explicitly and must not silently remove the currently active Palabra path.
- Browser media APIs do not establish Android native-call readiness. Android requires separate native implementation and two-device testing.

## Product behavior

1. Keep Agora audio/video call setup and ordinary calling unchanged when Langpretation is off.
2. When enabled, establish a participant-authorized language pair and two independent speech directions.
3. Route each direction through a provider that explicitly supports that source/target pair and required audio mode.
4. Deliver translated speech while keeping the original call media session active; avoid playing both original and translated audio to the receiver unintentionally.
5. Show a clear language-pair state, connection/reconnection/error status, and a compact transcript in the receiver's language. Status must not rely on color or animation alone.
6. Allow participants to turn Langpretation off and continue the ordinary call.
7. On hang-up, rejection, cancellation, authorization loss, or disconnect, stop streams, close provider sessions, release audio resources, and record lifecycle events.
8. Keep ordinary-call charges separate from Langpretation charges. Do not charge Langpretation fees when the feature is not active.
9. Preserve Malvi's Gemini-based assistant identity and existing Khaya/Sunbird capabilities.
10. Use an approved Persona Voice only when the speaker has explicitly consented and enabled its use for live Langpretation. Otherwise use the standard provider voice. Revocation must stop future use.

## Provider policy

- Palabra remains the existing live-call route and fallback until a replacement has passed capability, latency, lifecycle, and two-party tests.
- Azure Speech may be added as an optional live route only for language pairs and regions verified against current Azure capabilities. The existing short-lived token endpoint should be reused only after validating its authorization, expiry, region, and client audio protocol.
- Azure Translator must be implemented as a distinct text-translation provider only if configuration and tests establish a real benefit. Do not label Gemini text routing as Azure.
- Khaya and Sunbird remain available for the language pairs and modalities they actually support. A text capability must not be treated as proof of speech recognition or speech synthesis support.
- Gemini remains the existing text fallback where appropriate; it must not be represented as a low-latency streaming speech provider.
- Provider selection must use an explicit capability matrix (language pair, streaming input, streaming output, transcription, synthesis, region, and operational status), not broad provider-name assumptions.

## Security and authorization

- Never expose provider subscription keys in the browser or mobile app.
- Validate authenticated call membership and feature entitlement before issuing provider credentials or accepting stream events.
- Treat push notifications as wake-up hints, never as authority to join a call.
- Use short-lived scoped credentials where supported; validate origin, call ID, participant ID, expiry, and replay protection.
- Enforce per-call limits, rate limits, and safe cleanup on all failure paths.
- Do not log audio, provider keys, bearer tokens, or unnecessary transcript content.

## Accessibility and UX

- Provide accessible names and keyboard operation for all controls.
- Use text labels in addition to color/animation for active, connecting, paused, and failed states.
- Respect reduced-motion preferences; a blinking indicator must not be the only signal.
- Keep language selection and active language pair explicit.
- Provide visible focus states, sufficient contrast, screen-reader announcements for meaningful state changes, and clear recovery actions.
- Keep transcript presentation compact, avoid duplicate transcript streams, and distinguish speaker/source language from receiver-language output.

## Persona Voice audit and integration

Before wiring Persona Voice into live speech, verify the existing enrollment, consent, storage, access control, disable/revoke, and deletion paths in source. Confirm that a live call can actually consume the approved voice safely. Do not imply that Azure Personal Voice is available without Microsoft's required approval. Always provide a standard-voice fallback.

## Billing

- Keep ordinary call billing and Langpretation billing as separate ledger events/line items.
- Start Langpretation billing only after the feature is successfully active, not merely requested.
- Stop billing on disable, hang-up, provider failure that ends service, or authorization loss.
- Make retries and reconnects idempotent; never double-charge.
- Preserve existing payment and call billing behavior.

## Delivery sequence

### Phase 1 — Baseline and contracts
- Reconcile active code and production documentation.
- Map call lifecycle, provider interfaces, transcript events, audio format, billing hooks, and Persona Voice lifecycle.
- Add capability and configuration reporting that distinguishes configured, reachable, and tested.

### Phase 2 — Safe provider integration
- Add an isolated Azure Speech adapter behind the existing provider abstraction, initially disabled unless configuration and capability checks pass.
- Validate token issuance, supported region, language pair, PCM format, streaming events, backpressure, reconnect, and cleanup.
- Add Azure Translator only as a separate, tested text-provider adapter if needed.
- Preserve Palabra as the existing working route and fallback.

### Phase 3 — Call and user experience
- Integrate bidirectional stream state with the authenticated call lifecycle.
- Ensure no duplicate audio and no change to ordinary calling when Langpretation is off.
- Improve accessible status, controls, transcript, and error/recovery states.

### Phase 4 — Voice, billing, and hardening
- Complete Persona Voice consent audit and guarded integration.
- Verify separate billing, idempotency, authorization, rate limits, and privacy.
- Add provider, routing, lifecycle, consent, billing, and failure-path tests.

### Phase 5 — Validation and release
- Run repository tests and build checks in CI.
- Test browser calls with two real participants.
- Test Android separately on two physical devices, including background/incoming-call behavior and native audio routing.
- Open a draft pull request for review. Do not merge, change Render, configure production secrets, or deploy without explicit approval.

## Acceptance criteria

- Ordinary Agora calls behave exactly as before when Langpretation is off.
- Two participants can hear the other participant's speech in the selected target language in both directions, with no duplicate audio.
- Unsupported or unavailable providers fail safely and clearly; the ordinary call can continue.
- Hang-up, rejection, cancellation, disconnect, mute, reconnect, and disable paths clean up all streams and billing state.
- Provider secrets remain server-side.
- Persona Voice is used only with active, explicit consent; otherwise standard voice is used.
- Call and Langpretation charges are independent and idempotent.
- Accessible labels, focus, contrast, screen-reader state announcements, and reduced-motion behavior are verified.
- Automated tests pass, and browser/Android readiness claims match actual device testing.

## Safety boundary

All work stays on `feature/langpretation-azure-accessible`. The production branch, Render services, production secrets, and live deployments remain unchanged until the user explicitly approves a reviewed release.