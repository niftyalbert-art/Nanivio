export class SpeechValidationError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Validate recorded PCM16 mono WAV, 16–48kHz, bounded duration. */
export function parsePcmWav(audio: Buffer, maximumSeconds: 9 | 60 = 9) {
  if (audio.length < 44 || audio.length > (maximumSeconds === 9 ? 900_000 : 5_800_000) || audio.toString('ascii', 0, 4) !== 'RIFF'
    || audio.toString('ascii', 8, 12) !== 'WAVE' || audio.readUInt32LE(4) + 8 !== audio.length)
    throw new SpeechValidationError(400, 'A short PCM WAV recording is required.');
  let rate = 0, pcm: Buffer | undefined;
  for (let offset = 12; offset + 8 <= audio.length;) {
    const size = audio.readUInt32LE(offset + 4), end = offset + 8 + size;
    if (end > audio.length) throw new SpeechValidationError(400, 'Invalid recording length.');
    const type = audio.toString('ascii', offset, offset + 4);
    if (type === 'fmt ') {
      if (rate || size < 16 || audio.readUInt16LE(offset + 8) !== 1 || audio.readUInt16LE(offset + 10) !== 1
        || audio.readUInt16LE(offset + 22) !== 16 || audio.readUInt16LE(offset + 20) !== 2)
        throw new SpeechValidationError(400, 'Mono PCM16 audio is required.');
      rate = audio.readUInt32LE(offset + 12);
      if (rate < 16000 || rate > 48000 || audio.readUInt32LE(offset + 16) !== rate * 2)
        throw new SpeechValidationError(400, 'Unsupported recording sample rate.');
    }
    if (type === 'data') {
      if (pcm) throw new SpeechValidationError(400, 'A single audio recording is required.');
      pcm = audio.subarray(offset + 8, end);
    }
    offset = end + size % 2;
    if (offset > audio.length) throw new SpeechValidationError(400, 'Invalid WAV padding.');
  }
  const seconds = rate && pcm ? pcm.length / (rate * 2) : 0;
  if (!pcm?.length || pcm.length % 2 || seconds < 0.25 || seconds > maximumSeconds)
    throw new SpeechValidationError(400, `Record between a quarter-second and ${maximumSeconds} seconds.`);
  return { pcm, rate, seconds };
}
