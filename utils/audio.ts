// This is a simplified definition based on its expected usage in the Gemini API.
export interface Blob {
    data: string; // base64 encoded string
    mimeType: string;
}

export function encode(bytes: Uint8Array): string {
    let binary = '';
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
}

// Resamples the audio data from the input sample rate to the target sample rate.
// Simple nearest-neighbor resampling for performance.
function resample(audioData: Float32Array, inputSampleRate: number, targetSampleRate: number): Float32Array {
    if (inputSampleRate === targetSampleRate) {
        return audioData;
    }
    const ratio = inputSampleRate / targetSampleRate;
    const outputLength = Math.floor(audioData.length / ratio);
    const outputData = new Float32Array(outputLength);
    for (let i = 0; i < outputLength; i++) {
        outputData[i] = audioData[Math.floor(i * ratio)];
    }
    return outputData;
}

export function createBlob(data: Float32Array, inputSampleRate: number): Blob {
    const targetSampleRate = 16000;
    const resampledData = resample(data, inputSampleRate, targetSampleRate);
    
    const l = resampledData.length;
    const int16 = new Int16Array(l);
    for (let i = 0; i < l; i++) {
        // Clamp the values to be in [-1, 1] range before converting to 16-bit integer.
        const s = Math.max(-1, Math.min(1, resampledData[i]));
        int16[i] = s * 0x7FFF;
    }
    return {
        data: encode(new Uint8Array(int16.buffer)),
        // The supported audio MIME type is 'audio/pcm'. Do not use other types.
        mimeType: `audio/pcm;rate=${targetSampleRate}`,
    };
}

// --- Functions for creating a playable WAV file ---

function writeString(view: DataView, offset: number, string: string) {
    for (let i = 0; i < string.length; i++) {
      view.setUint8(offset + i, string.charCodeAt(i));
    }
}

function floatTo16BitPCM(output: DataView, offset: number, input: Float32Array) {
    for (let i = 0; i < input.length; i++, offset += 2) {
      const s = Math.max(-1, Math.min(1, input[i]));
      output.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
    }
}

export function createWavBlob(audioData: Float32Array, sampleRate: number): globalThis.Blob {
    const buffer = new ArrayBuffer(44 + audioData.length * 2);
    const view = new DataView(buffer);
  
    // RIFF chunk descriptor
    writeString(view, 0, 'RIFF');
    view.setUint32(4, 36 + audioData.length * 2, true);
    writeString(view, 8, 'WAVE');
    // "fmt " sub-chunk
    writeString(view, 12, 'fmt ');
    view.setUint32(16, 16, true); // 16 for PCM
    view.setUint16(20, 1, true); // Audio format 1 for PCM
    view.setUint16(22, 1, true); // Number of channels
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true); // Byte rate
    view.setUint16(32, 2, true); // Block align
    view.setUint16(34, 16, true); // Bits per sample
    // "data" sub-chunk
    writeString(view, 36, 'data');
    view.setUint32(40, audioData.length * 2, true);
  
    floatTo16BitPCM(view, 44, audioData);
  
    return new window.Blob([view], { type: 'audio/wav' });
}
