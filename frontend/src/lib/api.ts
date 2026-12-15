
// Dial2AI Frontend API Engine

export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  "http://127.0.0.1:8000";

const REQUEST_TIMEOUT = 60000;

export const MAX_MEMORY_TURNS = 10;


// Conversation memory types

export interface HistoryMessage {
  role: "user" | "assistant";
  content: string;
}


// Response types

export interface TranscriptionResponse {
  status: string;
  transcription: string;
}

export interface ChatResponse {
  question: string;
  answer: string;
  history: HistoryMessage[];
  memory_messages: number;
}

export interface VoiceConversation {
  question: string;
  answer: string;
  audio: Blob;
  interrupted?: boolean;

  history: HistoryMessage[];
  memoryMessages: number;

  latency: {
    stt: number;
    ai: number;
    tts: number;
    total: number;
  };
}

export class VoicePlaybackInterrupted extends Error {
  constructor() {
    super("Voice playback interrupted.");
    this.name = "VoicePlaybackInterrupted";
  }
}
// Limit conversation memory

export function limitHistory(
  history: HistoryMessage[]
): HistoryMessage[] {

  return history.slice(
    -(MAX_MEMORY_TURNS * 2)
  );

}


// Handle backend errors

async function validateResponse(
  response: Response
): Promise<void> {

  if (response.ok) {
    return;
  }

  let message =
    `Backend request failed (${response.status}).`;

  try {

    const data = await response.json();

    if (typeof data.detail === "string") {
      message = data.detail;
    }

  } catch {
    // Use default error message
  }

  throw new Error(message);

}


// 1. Backend health check

export async function checkBackend(): Promise<boolean> {

  try {

    const response = await fetch(
      `${API_URL}/health`,
      {
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      }
    );

    const data = await response.json();

    return (
      response.ok &&
      data.status === "healthy"
    );

  } catch {

    return false;

  }

}


// 2. Speech-to-text

export async function transcribeAudio(
  audio: Blob
): Promise<TranscriptionResponse> {

  if (!audio.size) {
    throw new Error("Audio recording is empty.");
  }

  const formData = new FormData();

  formData.append(
    "file",
    audio,
    "recording.wav"
  );

  const response = await fetch(
    `${API_URL}/transcribe`,
    {
      method: "POST",
      body: formData,
      signal: AbortSignal.timeout(
        REQUEST_TIMEOUT
      ),
    }
  );

  await validateResponse(response);

  return response.json();

}


// 3. Generate AI answer with memory

export async function askAI(

  question: string,

  history: HistoryMessage[] = [],

  sessionId?: string

): Promise<ChatResponse> {

  if (!question.trim()) {
    throw new Error("Question cannot be empty.");
  }

  const response = await fetch(
    `${API_URL}/chat`,
    {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
      },

      body: JSON.stringify({

  question: question.trim(),

  history: limitHistory(history),

  session_id: sessionId,

}),

      signal: AbortSignal.timeout(
        REQUEST_TIMEOUT
      ),
    }
  );

  await validateResponse(response);

  return response.json();

}


// 4. Generate natural AI voice

export async function generateSpeech(
  text: string
): Promise<Blob> {

  if (!text.trim()) {
    throw new Error("Speech text cannot be empty.");
  }

  const response = await fetch(
    `${API_URL}/speak`,
    {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
      },

      body: JSON.stringify({
        text: text.trim(),
      }),

      signal: AbortSignal.timeout(
        REQUEST_TIMEOUT
      ),
    }
  );

  await validateResponse(response);

  const audio = await response.blob();

  if (!audio.size) {
    throw new Error("AI returned empty audio.");
  }

  return audio;

}


// 4.1. Open real-time audio stream

export async function openSpeechStream(
  text: string,
  signal?: AbortSignal
): Promise<ReadableStream<Uint8Array>> {

  if (!text.trim()) {
    throw new Error("Speech text cannot be empty.");
  }

  const timeoutSignal =
    AbortSignal.timeout(REQUEST_TIMEOUT);

  const response = await fetch(
    `${API_URL}/speak/stream`,
    {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
        "Accept": "audio/mpeg",
      },

      body: JSON.stringify({
        text: text.trim(),
      }),

      signal: signal
        ? AbortSignal.any([signal, timeoutSignal])
        : timeoutSignal,
    }
  );

  await validateResponse(response);

  if (!response.body) {
    throw new Error("Audio stream is unavailable.");
  }

  const contentType =
    response.headers.get("content-type") || "";

  if (!contentType.startsWith("audio/mpeg")) {

    await response.body.cancel();

    throw new Error("Invalid streaming audio format.");
  }

  return response.body;

}


// 5. Complete voice conversation with memory

export async function processVoiceConversation(

  audio: Blob,

  onStage?: (
    stage: "transcribing" | "thinking" | "generating"
  ) => void,

  history: HistoryMessage[] = [],

    sessionId?: string,

  generateVoice: (text: string) => Promise<Blob> =
    generateSpeech

): Promise<VoiceConversation> {
  const totalStart = performance.now();


  // Stage 1: Speech recognition

  onStage?.("transcribing");

  const sttStart = performance.now();

  const transcription =
    await transcribeAudio(audio);

  const sttTime =
    (performance.now() - sttStart) / 1000;

  const question =
    transcription.transcription?.trim();

  if (!question) {

    throw new Error(
      "No speech detected. Please speak clearly and try again."
    );

  }


  // Stage 2: Context-aware AI intelligence

  onStage?.("thinking");

  const aiStart = performance.now();

  const chatResponse =
    await askAI(
      question,
      history,
      sessionId
    );

  const aiTime =
    (performance.now() - aiStart) / 1000;

    const answer =
    chatResponse.answer
      ?.replace(/\*\*([^\n*]+)\*\*/g, "$1")
      .trim();

  if (!answer) {

    throw new Error(
      "AI returned an empty response."
    );

  }


  // Validate returned conversation memory

  if (!Array.isArray(chatResponse.history)) {

    throw new Error(
      "Backend returned invalid conversation history."
    );

  }

  const updatedHistory =
    limitHistory(chatResponse.history);


  // Stage 3: Natural voice generation

  onStage?.("generating");

  const ttsStart = performance.now();

  let responseAudio: Blob;
let interrupted = false;

try {
  const spokenAnswer =
  answer.length > 2000
    ? answer.slice(0, 1900).replace(/\s+\S*$/, "").trim() + "..."
    : answer;

if (answer.length > 2000) {
  console.warn("Long answer shortened for voice playback.");
}

responseAudio = await generateVoice(spokenAnswer);
} catch (error) {
  if (!(error instanceof VoicePlaybackInterrupted)) {
    throw error;
  }

  interrupted = true;
  responseAudio = new Blob([], { type: "audio/mpeg" });

  console.log("Voice response interrupted by user.");
}

  const ttsTime =
    (performance.now() - ttsStart) / 1000;


  // Total processing time

  const totalTime =
    (performance.now() - totalStart) / 1000;


  // Performance and memory report

  console.log("Dial2AI Voice Performance", {

    stt: sttTime.toFixed(3),

    ai: aiTime.toFixed(3),

    tts: ttsTime.toFixed(3),

    total: totalTime.toFixed(3),

    memoryMessages: updatedHistory.length,

    memoryTurns: updatedHistory.length / 2,

  });


  return {

    question,

    answer,

    audio: responseAudio,
    interrupted,

    history: updatedHistory,

    memoryMessages: updatedHistory.length,

    latency: {

      stt: sttTime,

      ai: aiTime,

      tts: ttsTime,

      total: totalTime,

    },

  };

}
// 6. Start browser session

export async function startBrowserSession(): Promise<string> {

  const response = await fetch(
    `${API_URL}/session/start`,
    {
      method: "POST",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    }
  );

  await validateResponse(response);

  const data = await response.json();

  if (typeof data.session_id !== "string" || !data.session_id) {
    throw new Error("Backend returned an invalid session ID.");
  }

  return data.session_id;

}


// 7. End browser session

export async function endBrowserSession(
  sessionId: string
): Promise<void> {

  const response = await fetch(
    `${API_URL}/session/end`,
    {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
      },

      body: JSON.stringify({
        session_id: sessionId,
      }),

      signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    }
  );

  await validateResponse(response);

}

export async function sendSessionHeartbeat(
  sessionId: string
): Promise<boolean> {

  const response = await fetch(
    `${API_URL}/session/heartbeat`,
    {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
      },

      body: JSON.stringify({
        session_id: sessionId,
      }),

      signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    }
  );

  if (response.status === 409) {
    return false;
  }

  await validateResponse(response);

  return true;

}
