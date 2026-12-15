
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import {
  PhoneCall,
  Mic,
  Brain,
  Volume2,
  ArrowLeft,
  AudioLines,
  Wifi,
  WifiOff,
  Clock,
  Languages,
  MessageSquare,
  Square,
  AlertCircle,
  CheckCircle,
  Loader2,
  Trash2,
} from "lucide-react";

import {
  convertToWav,
  getSupportedMimeType,
} from "@/lib/audio";

import {
    API_URL,
  checkBackend,
  processVoiceConversation,
  startBrowserSession,
  endBrowserSession,
  sendSessionHeartbeat,
} from "@/lib/api";

import type {
  VoiceConversation,
  HistoryMessage,
} from "@/lib/api";

import { MAX_MEMORY_TURNS } from "@/lib/api";
import {
  generateSpeech,
  VoicePlaybackInterrupted,
} from "@/lib/api";

import {
  supportsProgressiveAudio,
  streamSpeechToMediaSource,
} from "@/lib/streamingAudio";

const MAX_RECORDING_SECONDS = 30;

type Status =
  | "idle"
  | "requesting"
  | "recording"
  | "converting"
  | "transcribing"
  | "thinking"
  | "generating"
  | "speaking"
  | "completed";

type Conversation = {
  id: number;
  question: string;
  answer: string;
  latency: VoiceConversation["latency"];
};

const STATUS_TEXT: Record<Status, string> = {
  idle: "Tap to Speak",
  requesting: "Requesting Microphone Access...",
  recording: "Listening...",
  converting: "Processing Recording...",
  transcribing: "Understanding Your Voice...",
  thinking: "Dial2AI is Thinking...",
  generating: "Generating Voice Response...",
  speaking: "Dial2AI is Speaking...",
  completed: "Ready for Your Next Question",
};

const STATUS_DESCRIPTION: Record<Status, string> = {
  idle: "Click the microphone to start a conversation.",
  requesting: "Please allow microphone access.",
  recording: "Speak naturally. Click again to stop.",
  converting: "Converting your recording into WAV audio.",
  transcribing: "Converting your speech into text.",
  thinking: "Preparing an intelligent answer.",
  generating: "Creating a natural voice response.",
  speaking: "Listen to your AI assistant.",
  completed: "Click the microphone to ask another question.",
};

export default function VoiceStudio() {
    const router = useRouter();

  const [backendOnline, setBackendOnline] =
    useState<boolean | null>(null);

  const [status, setStatus] =
    useState<Status>("idle");

  const [recordingTime, setRecordingTime] =
    useState(0);

  const [error, setError] = useState("");

  const [audioUrl, setAudioUrl] =
    useState<string | null>(null);

  const [recordingUrl, setRecordingUrl] =
    useState<string | null>(null);

  const [conversations, setConversations] =
    useState<Conversation[]>([]);

  const [latency, setLatency] =
    useState<VoiceConversation["latency"] | null>(null);

  const recorderRef =
    useRef<MediaRecorder | null>(null);

  const streamRef =
    useRef<MediaStream | null>(null);

  const chunksRef = useRef<Blob[]>([]);

  const audioRef =
    useRef<HTMLAudioElement | null>(null);

  const responseUrlRef =
    useRef<string | null>(null);

  const recordingUrlRef =
    useRef<string | null>(null);

  const timerRef =
    useRef<ReturnType<typeof setInterval> | null>(null);

  const timeoutRef =
    useRef<ReturnType<typeof setTimeout> | null>(null);

  const mountedRef = useRef(true);

  const busyRef = useRef(false);
  const autoRecordAfterInterruptRef = useRef(false);
  const playbackStartRef = useRef<number | null>(null);
  const [playbackLatency, setPlaybackLatency] =
  useState<number | null>(null);
    const streamingAbortRef =
    useRef<AbortController | null>(null);
    const interruptedControllersRef =
  useRef(new WeakSet<AbortController>());

  const [isStreaming, setIsStreaming] =
    useState(false);
  const sessionIdRef = useRef<string | null>(null);

  const conversationId = useRef(0);
  const memoryRef = useRef<HistoryMessage[]>([]);

const [memoryMessages, setMemoryMessages] =
  useState(0);


  // Backend connectivity

  useEffect(() => {

    let active = true;

    async function refreshHealth() {

      const online = await checkBackend();

      if (active) {
        setBackendOnline(online);
      }

    }

    refreshHealth();

    const interval = setInterval(
      refreshHealth,
      10000
    );

    return () => {

      active = false;
      clearInterval(interval);

    };

  }, []);


  // Resource cleanup

  useEffect(() => {

    mountedRef.current = true;

    return () => {

      mountedRef.current = false;
            streamingAbortRef.current?.abort();
      streamingAbortRef.current = null;
      const sessionId = sessionIdRef.current;

sessionIdRef.current = null;

if (sessionId) {

  void endBrowserSession(sessionId).catch(
    console.error
  );

}

      if (timerRef.current) {
        clearInterval(timerRef.current);
      }

      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }

      const recorder = recorderRef.current;

      if (recorder) {

        recorder.ondataavailable = null;
        recorder.onstop = null;
        recorder.onerror = null;

        if (recorder.state !== "inactive") {
          recorder.stop();
        }

      }

      streamRef.current?.getTracks().forEach(
        (track) => track.stop()
      );

      audioRef.current?.pause();

      if (responseUrlRef.current) {
        URL.revokeObjectURL(responseUrlRef.current);
      }

      if (recordingUrlRef.current) {
        URL.revokeObjectURL(recordingUrlRef.current);
      }

    };

  }, []);


// Browser tab closure and refresh handling

useEffect(() => {

  function handlePageHide(event: PageTransitionEvent) {

    if (event.persisted) return;

    const sessionId = sessionIdRef.current;

    if (!sessionId) return;

    const payload = JSON.stringify({
      session_id: sessionId,
    });

    void fetch(
      `${API_URL}/session/end`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: payload,
        keepalive: true,
      }
    ).catch(console.error);

  }

  window.addEventListener(
    "pagehide",
    handlePageHide
  );

  return () => {

    window.removeEventListener(
      "pagehide",
      handlePageHide
    );

  };

}, []);

// Automatic browser session heartbeat

useEffect(() => {

  let heartbeatRunning = false;

  async function heartbeat() {

    const sessionId = sessionIdRef.current;

    if (!sessionId || heartbeatRunning) return;

    heartbeatRunning = true;

    try {

      const active = await sendSessionHeartbeat(
        sessionId
      );

      if (
        !active &&
        mountedRef.current &&
        sessionIdRef.current === sessionId
      ) {

        sessionIdRef.current = null;

        console.warn("Browser session expired.");

      }

    } catch (err) {

      console.warn("Session heartbeat failed:", err);

    } finally {

      heartbeatRunning = false;

    }

  }

  const interval = setInterval(
    heartbeat,
    30000
  );

  return () => {
    clearInterval(interval);
  };

}, []);




async function handleGoHome() {

  if (busyRef.current) {

    setError(
      "Please finish your current voice interaction before leaving."
    );

    return;

  }

  busyRef.current = true;

  const sessionId = sessionIdRef.current;

  try {

    if (sessionId) {

      await endBrowserSession(sessionId);

      sessionIdRef.current = null;

    }

    router.push("/");

  } catch (err) {

    console.error(err);

    setError(
      "Unable to close the session. Please try again."
    );

  } finally {

    busyRef.current = false;

  }

}
  function clearTimers() {

    if (timerRef.current) {

      clearInterval(timerRef.current);
      timerRef.current = null;

    }

    if (timeoutRef.current) {

      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;

    }

  }


  function releaseMicrophone() {

    clearTimers();

    streamRef.current?.getTracks().forEach(
      (track) => track.stop()
    );

    streamRef.current = null;

  }


  function clearAudio() {
    playbackStartRef.current = null;
    setPlaybackLatency(null);
        streamingAbortRef.current?.abort();
    streamingAbortRef.current = null;

    audioRef.current?.pause();

    if (responseUrlRef.current) {

      URL.revokeObjectURL(responseUrlRef.current);
      responseUrlRef.current = null;

    }

    if (recordingUrlRef.current) {

      URL.revokeObjectURL(recordingUrlRef.current);
      recordingUrlRef.current = null;

    }

    setAudioUrl(null);
    setRecordingUrl(null);

  }

function interruptPlayback() {

  const controller = streamingAbortRef.current;

  audioRef.current?.pause();

  if (controller && !controller.signal.aborted) {

    interruptedControllersRef.current.add(controller);

    controller.abort();

    console.log("Barge-in: Active audio stream cancelled.");

  } else {

    setStatus("completed");

  }

}

  // Generate progressive browser audio

  async function generateStreamingSpeech(
    text: string
  ): Promise<Blob> {

    if (!mountedRef.current) {
      throw new Error("Voice Studio is closed.");
    }

    if (!supportsProgressiveAudio()) {

      console.log("Using standard audio playback.");

      return generateSpeech(text);

    }

    const controller = new AbortController();

    streamingAbortRef.current = controller;

    const mediaSource = new MediaSource();

    const url = URL.createObjectURL(mediaSource);

    responseUrlRef.current = url;

    playbackStartRef.current = performance.now();

setIsStreaming(true);
setAudioUrl(url);
    try {

      const audio = await streamSpeechToMediaSource(
        text,
        mediaSource,
        controller.signal
      );

      return audio;

    } catch (error) {

      if (responseUrlRef.current === url) {

        audioRef.current?.pause();

        URL.revokeObjectURL(url);

        responseUrlRef.current = null;

        if (mountedRef.current) {
          setAudioUrl(null);
        }

      }

            if (interruptedControllersRef.current.has(controller)) {
        throw new VoicePlaybackInterrupted();
      }

      throw error;

    } finally {

      streamingAbortRef.current = null;

      if (mountedRef.current) {
        setIsStreaming(false);
      }

    }

  }

  // Complete AI voice processing

  async function processRecording(wav: Blob) {

    if (!sessionIdRef.current) {

      const sessionId = await startBrowserSession();

      if (!mountedRef.current) {

        await endBrowserSession(sessionId).catch(
          console.error
        );

        return;

      }

      sessionIdRef.current = sessionId;

    }

    const result = await processVoiceConversation(

      wav,

      (stage) => {

        if (mountedRef.current) {
          setStatus(stage);
        }

      },

      memoryRef.current,

      sessionIdRef.current,
      generateStreamingSpeech
);

    if (!mountedRef.current) return;
    memoryRef.current = result.history;

setMemoryMessages(result.memoryMessages);

    conversationId.current += 1;

    setConversations((previous) => [
      ...previous,
      {
        id: conversationId.current,
        question: result.question,
        answer: result.answer,
        latency: result.latency,
      },
    ]);
if (result.interrupted) {

  setLatency(null);
  setPlaybackLatency(null);
  setStatus("completed");

  return;

}
    setLatency(result.latency);

        // Preserve the existing progressive audio player

    if (responseUrlRef.current) {

      const player = audioRef.current;

      setStatus(
        player && !player.paused && !player.ended
          ? "speaking"
          : "completed"
      );

    } else {

      const url = URL.createObjectURL(result.audio);

      responseUrlRef.current = url;

      setAudioUrl(url);
      setStatus("completed");

    }
  }

// AI-powered barge-in using Silero VAD

useEffect(() => {

  if (status !== "speaking") return;

  let disposed = false;
  let triggered = false;

  let vad: import("@ricky0123/vad-web").MicVAD | null = null;

  let stream: MediaStream | null = null;

  async function initializeVAD() {

    try {

      const { MicVAD } = await import(
        "@ricky0123/vad-web"
      );

      if (disposed) return;

      vad = await MicVAD.new({

        model: "v5",

        baseAssetPath: "/vad/",

        onnxWASMBasePath: "/vad/",

        positiveSpeechThreshold: 0.80,

        negativeSpeechThreshold: 0.35,

        minSpeechMs: 300,

        redemptionMs: 400,

        preSpeechPadMs: 100,

        startOnLoad: false,

        getStream: async () => {

          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              channelCount: 1,
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });

          if (disposed) {

            stream.getTracks().forEach(
              (track) => track.stop()
            );

            throw new Error("VAD monitoring closed.");

          }

          return stream;

        },

        onSpeechRealStart: () => {

          if (
            disposed ||
            triggered ||
            !audioRef.current ||
            audioRef.current.paused
          ) return;

          triggered = true;

          console.log(
            "Silero VAD: Human speech detected."
          );

          autoRecordAfterInterruptRef.current = true;

          interruptPlayback();

          if (!busyRef.current) {

            autoRecordAfterInterruptRef.current = false;

            void startRecording(true);

          }

        },

      });

      if (disposed) {

        await vad.destroy();
        return;

      }

      await vad.start();

      if (disposed) {

        await vad.destroy();
        return;

      }

      console.log("Silero VAD: Monitoring active.");

    } catch (error) {

      stream?.getTracks().forEach(
        (track) => track.stop()
      );

      if (!disposed) {

        console.error(
          "Silero VAD initialization failed:",
          error
        );

      }

    }

  }

  void initializeVAD();

  return () => {

    disposed = true;

    stream?.getTracks().forEach(
      (track) => track.stop()
    );

    if (vad) {

      void vad.destroy().catch(console.warn);

    }

  };

}, [status]);
  // Play the generated AI response

  useEffect(() => {

    if (!audioUrl || !audioRef.current) return;

    const player = audioRef.current;

    player.play().catch(() => {

      if (mountedRef.current) {
        setStatus("completed");
      }

    });

  }, [audioUrl]);


  function stopRecording() {

    const recorder = recorderRef.current;

    if (recorder?.state === "recording") {

      clearTimers();

      setStatus("converting");

      recorder.stop();

    }

  }

// Automatic silence detection during recording

useEffect(() => {

  if (status !== "recording") return;

  const stream = streamRef.current;

  if (!stream) return;

  const context = new AudioContext();

  const source =
    context.createMediaStreamSource(stream);

  const analyser = context.createAnalyser();

  analyser.fftSize = 1024;

  source.connect(analyser);

  const samples = new Float32Array(
    analyser.fftSize
  );

  let frameId = 0;
  let hasSpoken = false;
  let speechStarted = 0;
  let lastSpeechTime = 0;
  let disposed = false;

  function detectSilence() {

    if (
      disposed ||
      recorderRef.current?.state !== "recording"
    ) return;

    analyser.getFloatTimeDomainData(samples);

    let energy = 0;

    for (const sample of samples) {
      energy += sample * sample;
    }

    const rms = Math.sqrt(
      energy / samples.length
    );

    const now = performance.now();

    if (rms > 0.025) {

      if (!speechStarted) {
        speechStarted = now;
      }

      if (now - speechStarted > 120) {
        hasSpoken = true;
      }

      lastSpeechTime = now;

    } else {

      speechStarted = 0;

      if (
        hasSpoken &&
        now - lastSpeechTime > 1400
      ) {

        console.log(
          "Silence detected: Finishing recording."
        );

        stopRecording();

        return;

      }

    }

    frameId =
      requestAnimationFrame(detectSilence);

  }

  void context.resume().then(() => {

    if (!disposed) {
      detectSilence();
    }

  }).catch(console.warn);

  return () => {

    disposed = true;

    cancelAnimationFrame(frameId);

    source.disconnect();
    analyser.disconnect();

    if (context.state !== "closed") {
      void context.close().catch(() => {});
    }

  };

}, [status]);
  // Start microphone recording

  async function startRecording(afterInterrupt = false) {

    if (busyRef.current) return;

    busyRef.current = true;

    setError("");
    setLatency(null);
    setRecordingTime(0);

    clearAudio();

    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {

      setError("Microphone recording is not supported.");

      busyRef.current = false;

      return;

    }

    setStatus("requesting");

    try {if (afterInterrupt) {

  console.log("Barge-in: Waiting for interruption to finish.");

  await new Promise<void>(
    (resolve) => setTimeout(resolve, 900)
  );

  if (!mountedRef.current) {
    busyRef.current = false;
    return;
  }

}

      const stream =
        await navigator.mediaDevices.getUserMedia({

          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },

        });

      if (!mountedRef.current) {

        stream.getTracks().forEach(
          (track) => track.stop()
        );

        return;

      }

      streamRef.current = stream;

      const mimeType = getSupportedMimeType();

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorderRef.current = recorder;

      chunksRef.current = [];

      recorder.ondataavailable = (event) => {

        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }

      };


      recorder.onstop = async () => {

        releaseMicrophone();

        if (!mountedRef.current) return;

        try {

          setStatus("converting");

          const recordedBlob = new Blob(

            chunksRef.current,

            {
              type:
                recorder.mimeType ||
                chunksRef.current[0]?.type ||
                "",
            }

          );

          chunksRef.current = [];

          const wav = await convertToWav(recordedBlob);

          if (!mountedRef.current) return;

          const url = URL.createObjectURL(wav);

          recordingUrlRef.current = url;

          setRecordingUrl(url);

          await processRecording(wav);

        } catch (err) {

          console.error(err);

          if (mountedRef.current) {

            setError(
              err instanceof Error
                ? err.message
                : "Voice processing failed."
            );

            setStatus("idle");

          }

        } finally {

  busyRef.current = false;

  if (
    autoRecordAfterInterruptRef.current &&
    mountedRef.current
  ) {

    autoRecordAfterInterruptRef.current = false;

    void startRecording(true);

  }

}

      };


      recorder.onerror = () => {

        recorder.onstop = null;
        recorder.ondataavailable = null;

        releaseMicrophone();

        busyRef.current = false;

        if (mountedRef.current) {

          setError("Microphone recording failed.");
          setStatus("idle");

        }

      };


      recorder.start();

      setStatus("recording");

      timerRef.current = setInterval(() => {

        setRecordingTime(
          (previous) => previous + 1
        );

      }, 1000);

      timeoutRef.current = setTimeout(

        stopRecording,

        MAX_RECORDING_SECONDS * 1000

      );

    } catch (err) {

      releaseMicrophone();

      busyRef.current = false;

      if (!mountedRef.current) return;

      setError(

        err instanceof DOMException &&
        err.name === "NotAllowedError"

          ? "Microphone permission denied. Please allow access."

          : "Unable to access the microphone."

      );

      setStatus("idle");

    }

  }


  function handleMicrophone() {

    if (status === "recording") {

      stopRecording();

    } else if (

      status === "idle" ||
      status === "completed" ||
      status === "speaking"

    ) {

      startRecording();

    }

  }


  const isRecording = status === "recording";

  const isSpeaking = status === "speaking";

  const isProcessing = [
    "requesting",
    "converting",
    "transcribing",
    "thinking",
    "generating",
  ].includes(status);


  function formatTime(seconds: number) {

    return (
      String(Math.floor(seconds / 60)).padStart(2, "0") +
      ":" +
      String(seconds % 60).padStart(2, "0")
    );

  }


  return (

    <main className="min-h-screen bg-[#070b14] text-white">

      {/* Navigation */}

      <header className="border-b border-white/10 bg-[#0a0f19]">

        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-5">

          <Link
  href="/"
  onClick={(event) => {
    event.preventDefault();
    void handleGoHome();
  }}
  className="flex items-center gap-3"
>

            <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-3">

              <PhoneCall className="h-6 w-6 text-cyan-400" />

            </div>

            <span className="text-2xl font-bold">

              Dial<span className="text-cyan-400">2AI</span>

            </span>

          </Link>

          <div className="flex items-center gap-5">

            <div className={`flex items-center gap-2 rounded-full border px-4 py-2 text-sm ${
              backendOnline === null
                ? "border-slate-500/30 text-slate-400"
                : backendOnline
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                  : "border-red-500/30 bg-red-500/10 text-red-400"
            }`}>

              {backendOnline === null ? (
                <Clock className="h-4 w-4" />
              ) : backendOnline ? (
                <Wifi className="h-4 w-4" />
              ) : (
                <WifiOff className="h-4 w-4" />
              )}

              {backendOnline === null
                ? "Checking backend..."
                : backendOnline
                  ? "Backend Online"
                  : "Backend Offline"}

            </div>

            <Link
              href="/"
              onClick={(event) => {
  event.preventDefault();
  void handleGoHome();
}}
              className="flex items-center gap-2 text-sm text-slate-400 hover:text-cyan-400"
            >

              <ArrowLeft className="h-4 w-4" />

              Home

            </Link>

          </div>

        </div>

      </header>


      <section className="mx-auto max-w-6xl px-6 py-16">

        <div className="mb-12 text-center">

          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-5 py-2 text-sm text-cyan-400">

            <AudioLines className="h-4 w-4" />

            Interactive Voice Experience

          </div>

          <h1 className="text-4xl font-bold md:text-6xl">

            Dial2AI{" "}

            <span className="bg-linear-to-r from-cyan-300 to-blue-500 bg-clip-text text-transparent">

              Voice Studio

            </span>

          </h1>

          <p className="mt-5 text-lg text-slate-400">

            Your voice. Unlimited possibilities.

          </p>

        </div>


        {/* Main microphone panel */}

        <div className="rounded-3xl border border-cyan-500/20 bg-[#101827] p-8 text-center md:p-12">

          <div className="mb-8 flex items-center justify-center gap-2 text-slate-400">

            <Languages className="h-5 w-5 text-cyan-400" />

            English · हिंदी · Hinglish

          </div>

          <div className="relative mx-auto flex h-64 w-64 items-center justify-center">

            <div className={`absolute h-64 w-64 rounded-full ${
              isRecording
                ? "animate-pulse bg-red-500/10"
                : "animate-pulse bg-cyan-500/5"
            }`} />

            <div className="absolute h-52 w-52 rounded-full border border-cyan-500/15 bg-cyan-500/5" />

            <div className="absolute h-40 w-40 rounded-full border border-cyan-500/30 bg-cyan-500/10" />

            <button
              type="button"
              onClick={handleMicrophone}
              disabled={
                isProcessing ||
                isProcessing ||
                (!backendOnline && !isRecording)
              }
              aria-label={
                isRecording
                  ? "Stop recording"
                  : "Start recording"
              }
              className={`relative z-10 flex h-28 w-28 cursor-pointer items-center justify-center rounded-full text-white transition-all hover:scale-105 disabled:cursor-not-allowed disabled:opacity-60 ${
                isRecording
                  ? "bg-red-500 shadow-[0_0_45px_rgba(239,68,68,0.4)]"
                  : "bg-linear-to-br from-cyan-400 to-blue-500 shadow-[0_0_45px_rgba(6,182,212,0.35)]"
              }`}
            >

              {isRecording ? (

                <Square className="h-10 w-10 fill-white" />

              ) : isProcessing ? (

                <Loader2 className="h-12 w-12 animate-spin" />

              ) : isSpeaking ? (

                <Volume2 className="h-12 w-12 animate-pulse" />

              ) : (

                <Mic className="h-12 w-12" />

              )}

            </button>

          </div>


          <h2 className="mt-6 text-2xl font-semibold" aria-live="polite">

            {STATUS_TEXT[status]}

          </h2>

          <p className="mt-3 text-slate-400">

            {STATUS_DESCRIPTION[status]}

          </p>


          {isRecording && (

            <div className="mt-5 inline-flex items-center gap-3 rounded-full border border-red-500/30 bg-red-500/10 px-5 py-2 text-red-400">

              <span className="h-3 w-3 animate-pulse rounded-full bg-red-500" />

              {formatTime(recordingTime)} / 00:30

            </div>

          )}


          {error && (

            <div role="alert" className="mx-auto mt-6 flex max-w-xl items-center gap-3 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-left text-red-400">

              <AlertCircle className="h-5 w-5 shrink-0" />

              <p>{error}</p>

            </div>

          )}


          {/* AI-generated audio */}

          {audioUrl && (

            <div className="mx-auto mt-8 max-w-xl rounded-2xl border border-cyan-500/30 bg-[#070b14] p-6">

              <div className="mb-4 flex items-center gap-3 text-cyan-400">

                <Volume2 className="h-6 w-6" />

                <h3 className="font-semibold">

                  Dial2AI Voice Response

                </h3>

              </div>

              <audio
                ref={audioRef}
                src={audioUrl}
                controls
                className="w-full"
                
onPlaying={() => {

  setStatus("speaking");

  if (playbackStartRef.current !== null) {

    const elapsed =
      (performance.now() - playbackStartRef.current) / 1000;

    setPlaybackLatency(elapsed);

    console.log(
      "Actual playback start:",
      elapsed.toFixed(3),
      "seconds"
    );

    playbackStartRef.current = null;

  }

}}

                onPause={() =>
  setStatus((previous) =>
    previous === "speaking" ? "completed" : previous
  )
}
                onEnded={() => setStatus("completed")}
                onError={() => {
                  setError("Unable to play AI audio.");
                  setStatus("completed");
                }}
              />

              <p className="mt-3 text-xs text-slate-500">

                If audio does not autoplay, press Play.

              </p>{isSpeaking && (
  <button
    type="button"
    onClick={interruptPlayback}
    className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-5 py-2 text-sm font-semibold text-red-400 hover:bg-red-500/20"
  >
    Stop Speaking
  </button>
)}

            </div>

          )}


          {/* Original recording */}

          {recordingUrl && !isProcessing && (

            <details className="mx-auto mt-4 max-w-xl rounded-xl border border-white/10 p-4 text-left">

              <summary className="cursor-pointer text-sm text-slate-400">

                Listen to your original recording

              </summary>

              <audio
                controls
                src={recordingUrl}
                className="mt-4 w-full"
              />

            </details>

          )}


          {/* Status cards */}

          <div className="mt-10 grid gap-4 sm:grid-cols-3">

            {[
              {
                icon: Mic,
                title: "Microphone",
                subtitle: isRecording
                  ? "Recording active"
                  : "Ready",
              },
              {
                icon: Brain,
                title: "AI Engine",
                subtitle: isProcessing
                  ? STATUS_TEXT[status]
                  : backendOnline
                    ? "Backend reachable"
                    : "Backend offline",
              },
              {
                icon: Volume2,
                title: "Voice Output",
                subtitle: isSpeaking
                  ? "Playing response"
                  : audioUrl
                    ? "Response ready"
                    : "Standby",
              },
            ].map((item) => (

              <div
                key={item.title}
                className="rounded-2xl border border-white/10 bg-[#070b14] p-5"
              >

                <item.icon className="mx-auto mb-3 h-7 w-7 text-cyan-400" />

                <h3 className="font-semibold">

                  {item.title}

                </h3>

                <p className="mt-2 text-sm text-slate-400">

                  {item.subtitle}

                </p>

              </div>

            ))}

          </div>

        </div>


        {/* Actual latency statistics */}

        {latency && (

          <div className="mt-8 rounded-3xl border border-white/10 bg-[#101827] p-8">

            <div className="mb-6 flex items-center gap-3">

              <Clock className="h-6 w-6 text-cyan-400" />

              <h2 className="text-xl font-semibold">

                Response Performance

              </h2>

            </div>

            <div className="grid grid-cols-2 gap-4 md:grid-cols-3">

              {[
  ["Speech-to-text", latency.stt],
  ["AI Processing", latency.ai],
  ["Complete TTS", latency.tts],
  ["Total Processing", latency.total],

  ...(playbackLatency !== null
    ? [
        ["TTS Playback Start", playbackLatency],
        [
          "Est. Time to Speaking",
          latency.stt + latency.ai + playbackLatency,
        ],
      ]
    : []),

].map(([label, value]) => (

                <div
                  key={label}
                  className="rounded-xl border border-white/10 bg-[#070b14] p-5 text-center"
                >

                  <p className="text-2xl font-bold text-cyan-400">

                    {Number(value).toFixed(2)}s

                  </p>

                  <p className="mt-2 text-sm text-slate-400">

                    {label}

                  </p>

                </div>

              ))}

            </div>

          </div>

        )}


{/* Conversational memory statistics */}

<div className="mt-8 rounded-3xl border border-white/10 bg-[#101827] p-8">

  <div className="mb-6 flex flex-wrap items-center justify-between gap-4">

    <div className="flex items-center gap-3">

      <Brain className="h-6 w-6 text-cyan-400" />

      <h2 className="text-xl font-semibold">
        Conversational Memory
      </h2>

    </div>

    <div className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-sm text-emerald-400">

      Memory Enabled

    </div>

  </div>


  <div className="grid gap-4 sm:grid-cols-3">

    <div className="rounded-xl border border-white/10 bg-[#070b14] p-5 text-center">

      <Brain className="mx-auto mb-3 h-7 w-7 text-cyan-400" />

      <p className="text-2xl font-bold text-cyan-400">

        {memoryMessages > 0 ? "Active" : "Ready"}

      </p>

      <p className="mt-2 text-sm text-slate-400">
        AI Memory
      </p>

    </div>


    <div className="rounded-xl border border-white/10 bg-[#070b14] p-5 text-center">

      <MessageSquare className="mx-auto mb-3 h-7 w-7 text-cyan-400" />

      <p className="text-2xl font-bold text-cyan-400">

        {memoryMessages} / {MAX_MEMORY_TURNS * 2}

      </p>

      <p className="mt-2 text-sm text-slate-400">
        Stored Messages
      </p>

    </div>


    <div className="rounded-xl border border-white/10 bg-[#070b14] p-5 text-center">

      <Clock className="mx-auto mb-3 h-7 w-7 text-cyan-400" />

      <p className="text-2xl font-bold text-cyan-400">

        {Math.floor(memoryMessages / 2)} / {MAX_MEMORY_TURNS}

      </p>

      <p className="mt-2 text-sm text-slate-400">
        Conversation Turns
      </p>

    </div>

  </div>


  <div className="mt-6">

    <div className="mb-3 flex items-center justify-between text-sm">

      <span className="text-slate-400">
        Memory Capacity
      </span>

      <span className="font-semibold text-cyan-400">

        {Math.round(
          (memoryMessages / (MAX_MEMORY_TURNS * 2)) * 100
        )}%

      </span>

    </div>


    <div className="h-2 overflow-hidden rounded-full bg-white/10">

      <div
        className="h-full rounded-full bg-linear-to-r from-cyan-400 to-blue-500 transition-all duration-500"
        style={{
          width: `${Math.min(
            100,
            (memoryMessages / (MAX_MEMORY_TURNS * 2)) * 100
          )}%`,
        }}
      />

    </div>

  </div>


  <p className="mt-5 text-center text-xs leading-relaxed text-slate-500">

    Dial2AI remembers your latest {MAX_MEMORY_TURNS} conversation
    turns. Memory resets when you clear history or refresh
    this page.

  </p>

</div>

        {/* Conversation history */}

        <div className="mt-8 rounded-3xl border border-white/10 bg-[#101827] p-8">

          <div className="flex flex-wrap items-center justify-between gap-4">

            <div className="flex items-center gap-3">

              <MessageSquare className="h-6 w-6 text-cyan-400" />

              <h2 className="text-xl font-semibold">

                Conversation History

              </h2>

            </div>

            {conversations.length > 0 && (

              <button
                type="button"
                disabled={isStreaming || isProcessing || isRecording}
                onClick={() => {

                  clearAudio();
                  setConversations([]);

memoryRef.current = [];

setMemoryMessages(0);

conversationId.current = 0;
                  setLatency(null);
                  setStatus("idle");

                }}
                className="flex items-center gap-2 rounded-lg border border-white/10 px-4 py-2 text-sm text-slate-400 hover:text-red-400 disabled:opacity-50"
              >

                <Trash2 className="h-4 w-4" />

                Clear History

              </button>

            )}

          </div>


          {conversations.length === 0 ? (

            <div className="mt-6 rounded-2xl border border-dashed border-white/10 py-12 text-center">

              <MessageSquare className="mx-auto mb-4 h-10 w-10 text-slate-600" />

              <p className="text-slate-400">

                No conversations yet.

              </p>

              <p className="mt-2 text-sm text-slate-500">

                Your conversation with Dial2AI will appear here.

              </p>

            </div>

          ) : (

            <div className="mt-6 space-y-6">

              {conversations.map((conversation) => (

                <div key={conversation.id} className="space-y-3">

                  <div className="ml-auto max-w-[85%] rounded-2xl border border-blue-500/20 bg-blue-500/10 p-5">

                    <p className="mb-2 text-xs font-bold text-blue-400">

                      YOU

                    </p>

                    <p className="leading-relaxed text-slate-200">

                      {conversation.question}

                    </p>

                  </div>

                  <div className="mr-auto max-w-[85%] rounded-2xl border border-cyan-500/20 bg-cyan-500/5 p-5">

                    <p className="mb-2 flex items-center gap-2 text-xs font-bold text-cyan-400">

                      <CheckCircle className="h-4 w-4" />

                      DIAL2AI

                    </p>

                    <p className="leading-relaxed text-slate-200">

                      {conversation.answer}

                    </p>

                    <p className="mt-3 text-xs text-slate-500">

                      Response generated in{" "}

                      {conversation.latency.total.toFixed(2)} seconds

                    </p>

                  </div>

                </div>

              ))}

            </div>

          )}

        </div>

      </section>


      <footer className="border-t border-white/10 py-6 text-center text-sm text-slate-500">

        Dial2AI — Intelligence Without Barriers

      </footer>

    </main>

  );

}
