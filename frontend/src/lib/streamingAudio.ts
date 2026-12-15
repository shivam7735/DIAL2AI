
import { openSpeechStream } from "./api";

const AUDIO_MIME = "audio/mpeg";

const STREAM_TIMEOUT = 60000;


// Check browser streaming compatibility

export function supportsProgressiveAudio(): boolean {

  return (
    typeof MediaSource !== "undefined" &&
    MediaSource.isTypeSupported(AUDIO_MIME)
  );

}


// Wait for a media event safely

function waitForMediaEvent(
  target: EventTarget,
  eventName: string,
  signal: AbortSignal,
  start?: () => void
): Promise<void> {

  return new Promise((resolve, reject) => {

    function cleanup() {

      target.removeEventListener(eventName, onSuccess);
      target.removeEventListener("error", onFailure);
      target.removeEventListener("abort", onFailure);
      target.removeEventListener("sourceclose", onFailure);
      signal.removeEventListener("abort", onAbort);

    }

    function onSuccess() {

      cleanup();
      resolve();

    }

    function onFailure() {

      cleanup();
      reject(new Error("Streaming audio operation failed."));

    }

    function onAbort() {

      cleanup();

      reject(
        new DOMException(
          "Audio streaming cancelled.",
          "AbortError"
        )
      );

    }

    if (signal.aborted) {
      onAbort();
      return;
    }

    target.addEventListener(eventName, onSuccess);
    target.addEventListener("error", onFailure);
    target.addEventListener("abort", onFailure);
    target.addEventListener("sourceclose", onFailure);
    signal.addEventListener("abort", onAbort, {
      once: true,
    });

    try {

      start?.();

    } catch (error) {

      cleanup();
      reject(error);

    }

  });

}


// Progressive MP3 audio generation

export async function streamSpeechToMediaSource(

  text: string,

  mediaSource: MediaSource,

  signal: AbortSignal

): Promise<Blob> {

  const startedAt = performance.now();

  const combinedSignal = AbortSignal.any([
    signal,
    AbortSignal.timeout(STREAM_TIMEOUT),
  ]);

  combinedSignal.throwIfAborted();

  if (mediaSource.readyState !== "open") {

    await waitForMediaEvent(
      mediaSource,
      "sourceopen",
      combinedSignal
    );

  }

  const sourceBuffer =
    mediaSource.addSourceBuffer(AUDIO_MIME);

  sourceBuffer.mode = "sequence";

  const stream = await openSpeechStream(
    text,
    combinedSignal
  );

  const reader = stream.getReader();

  const chunks: ArrayBuffer[] = [];

  let firstChunkTime: number | null = null;
  let completed = false;

  try {

    while (true) {

      combinedSignal.throwIfAborted();

      const { done, value } = await reader.read();

      if (done) break;

      if (!value?.byteLength) continue;

      if (firstChunkTime === null) {

        firstChunkTime =
          (performance.now() - startedAt) / 1000;

        console.log(
          "Streaming first audio:",
          firstChunkTime.toFixed(3),
          "seconds"
        );

      }

      // Copy incoming audio into a safe buffer

      const chunk = new Uint8Array(value);

      chunks.push(chunk.buffer);

      await waitForMediaEvent(
        sourceBuffer,
        "updateend",
        combinedSignal,
        () => sourceBuffer.appendBuffer(chunk)
      );

    }

    if (chunks.length === 0) {

      throw new Error("Empty audio stream received.");

    }

    combinedSignal.throwIfAborted();

    if (mediaSource.readyState !== "open") {

      throw new Error("Audio stream closed unexpectedly.");

    }

    mediaSource.endOfStream();

    completed = true;

    const totalTime =
      (performance.now() - startedAt) / 1000;

    console.log("Streaming audio completed", {
      firstAudio: firstChunkTime,
      total: totalTime,
      chunks: chunks.length,
    });

    // Preserve complete audio for normal replay

    return new Blob(chunks, {
      type: AUDIO_MIME,
    });

  } finally {

    if (!completed) {

      await reader.cancel().catch(() => {});

    }

    reader.releaseLock();

  }

}
