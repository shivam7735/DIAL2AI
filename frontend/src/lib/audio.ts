
// Dial2AI Browser Audio Engine

export const TARGET_SAMPLE_RATE = 16000;


// Convert browser-recorded audio into WAV format
export async function convertToWav(
  audioBlob: Blob
): Promise<Blob> {

  if (audioBlob.size === 0) {
    throw new Error("Recorded audio is empty.");
  }

  const audioContext = new AudioContext();

  try {

    const arrayBuffer = await audioBlob.arrayBuffer();

    // Decode browser audio
    const decodedAudio =
      await audioContext.decodeAudioData(arrayBuffer);

    // Calculate output audio length
    const targetLength = Math.max(
      1,
      Math.ceil(
        decodedAudio.duration * TARGET_SAMPLE_RATE
      )
    );

    // Convert audio to mono and 16 kHz
    const offlineContext = new OfflineAudioContext(
      1,
      targetLength,
      TARGET_SAMPLE_RATE
    );

    const source =
      offlineContext.createBufferSource();

    source.buffer = decodedAudio;

    source.connect(offlineContext.destination);

    source.start(0);

    const renderedAudio =
      await offlineContext.startRendering();

    const samples =
      renderedAudio.getChannelData(0);

    return encodeWav(
      samples,
      TARGET_SAMPLE_RATE
    );

  } finally {

    await audioContext.close();

  }
}


// Encode floating-point audio into 16-bit PCM WAV
export function encodeWav(
  samples: Float32Array,
  sampleRate: number = TARGET_SAMPLE_RATE
): Blob {

  const bytesPerSample = 2;

  const numberOfChannels = 1;

  const dataSize =
    samples.length * bytesPerSample;

  const buffer = new ArrayBuffer(
    44 + dataSize
  );

  const view = new DataView(buffer);


  // Write text into WAV header
  function writeString(
    offset: number,
    value: string
  ) {

    for (let i = 0; i < value.length; i++) {

      view.setUint8(
        offset + i,
        value.charCodeAt(i)
      );

    }
  }


  // RIFF header
  writeString(0, "RIFF");

  view.setUint32(
    4,
    36 + dataSize,
    true
  );

  writeString(8, "WAVE");


  // Format chunk
  writeString(12, "fmt ");

  view.setUint32(16, 16, true);

  // PCM encoding
  view.setUint16(20, 1, true);

  view.setUint16(
    22,
    numberOfChannels,
    true
  );

  view.setUint32(
    24,
    sampleRate,
    true
  );

  view.setUint32(
    28,
    sampleRate *
      numberOfChannels *
      bytesPerSample,
    true
  );

  view.setUint16(
    32,
    numberOfChannels * bytesPerSample,
    true
  );

  view.setUint16(34, 16, true);


  // Audio data chunk
  writeString(36, "data");

  view.setUint32(
    40,
    dataSize,
    true
  );


  // Convert Float32 samples into Int16
  let offset = 44;

  for (let i = 0; i < samples.length; i++) {

    const sample = Math.max(
      -1,
      Math.min(1, samples[i])
    );

    view.setInt16(
      offset,
      sample < 0
        ? sample * 0x8000
        : sample * 0x7fff,
      true
    );

    offset += 2;

  }


  return new Blob(
    [buffer],
    { type: "audio/wav" }
  );

}


// Select a recording format supported by the browser
export function getSupportedMimeType(): string {

  if (typeof MediaRecorder === "undefined") {
    return "";
  }

  const formats = [
    "audio/webm;codecs=opus",
    "audio/mp4",
    "audio/webm",
    "audio/ogg;codecs=opus",
  ];

  for (const format of formats) {

    if (MediaRecorder.isTypeSupported(format)) {
      return format;
    }

  }

  // Let the browser choose its default format
  return "";

}
