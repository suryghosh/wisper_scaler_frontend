const TARGET_SAMPLE_RATE = 16_000;
const MAX_DURATION_SECONDS = 30;
const MAX_SAMPLES = TARGET_SAMPLE_RATE * MAX_DURATION_SECONDS;

function mixToMono(buffer: AudioBuffer): Float32Array {
  const { numberOfChannels, length } = buffer;
  if (numberOfChannels === 1) {
    return buffer.getChannelData(0);
  }
  const mono = new Float32Array(length);
  for (let ch = 0; ch < numberOfChannels; ch++) {
    const channel = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      mono[i] = (mono[i] ?? 0) + (channel[i] ?? 0) / numberOfChannels;
    }
  }
  return mono;
}

function resampleLinear(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate) {
    return input.length > MAX_SAMPLES ? input.subarray(0, MAX_SAMPLES) : input;
  }
  const ratio = fromRate / toRate;
  const outputLength = Math.min(MAX_SAMPLES, Math.max(1, Math.round(input.length / ratio)));
  const output = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i++) {
    const srcPos = i * ratio;
    const left = Math.floor(srcPos);
    const right = Math.min(left + 1, input.length - 1);
    const frac = srcPos - left;
    const leftVal = input[left] ?? 0;
    const rightVal = input[right] ?? leftVal;
    output[i] = leftVal + (rightVal - leftVal) * frac;
  }
  return output;
}

export function encodeWav16kBuffer(samples: Float32Array): ArrayBuffer {
  const sampleCount = Math.min(samples.length, MAX_SAMPLES);
  const dataBytes = sampleCount * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeString = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, TARGET_SAMPLE_RATE, true);
  view.setUint32(28, TARGET_SAMPLE_RATE * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeString(36, "data");
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < sampleCount; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i] ?? 0));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return buffer;
}

export function encodeWav16k(samples: Float32Array): Blob {
  return new Blob([encodeWav16kBuffer(samples)], { type: "audio/wav" });
}

export async function blobToWav16k(blob: Blob): Promise<Blob> {
  if (blob.type === "audio/wav") {
    return blob;
  }
  const AudioCtx = window.AudioContext;
  if (!AudioCtx) {
    throw new Error("AudioContext is unavailable in this browser.");
  }
  const ctx = new AudioCtx();
  try {
    const arrayBuffer = await blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    const mono = mixToMono(decoded);
    const resampled = resampleLinear(mono, decoded.sampleRate, TARGET_SAMPLE_RATE);
    return encodeWav16k(resampled);
  } finally {
    void ctx.close();
  }
}
