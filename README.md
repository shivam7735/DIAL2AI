
# Dial2AI

### No Internet. No Smartphone. No App. Just a Phone Call.

Built by Team Git Push Pray.

## Overview

Dial2AI is a multilingual AI voice assistant designed
to make artificial intelligence accessible through
ordinary telephone calls, including basic keypad phones.

The goal is to bridge the digital divide and provide
accessible information to people without smartphones,
internet access or advanced digital literacy.

The caller does not require internet access.
The Dial2AI backend uses internet-connected AI services.

## Key Features

- English, Hindi and Hinglish conversations
- Natural AI-generated voice responses
- Progressive audio streaming
- Conversational memory
- Live weather and forecast information
- Live web search
- Background noise suppression
- Silence detection
- Real Exotel phone-call integration
- Live telephone barge-in
- Telephone engine simulation
- WebSocket communication
- Browser-based Voice Studio
- Live analytics dashboard
- API failure handling and recovery

## Technology Stack

| Component | Technology |
|---|---|
| Backend | Python, FastAPI, Uvicorn |
| AI Intelligence | Groq, GPT-OSS-20B |
| Speech Recognition | Groq Whisper |
| Voice Generation | Edge TTS |
| Offline TTS Fallback | macOS Speech |
| Telephony | Exotel |
| Communication | WebSockets |
| Database | SQLite |
| Frontend | Next.js, TypeScript |
| Styling | Tailwind CSS |
| Analytics | Recharts |
| Weather | Open-Meteo |
| Audio Processing | FFmpeg |
| Tunnelling | Ngrok |

## System Architecture

```mermaid
flowchart TD
    A[Ordinary Phone] --> B[Exotel - Live Phone Calls]
    B --> C[Telephone and WebSocket Engine]
    D[Browser Voice Studio] --> E[FastAPI Backend]
    C --> E
    E --> F[Speech Recognition]
    F --> G[AI Intelligence]
    G --> H[Weather and Web Search]
    H --> G
    G --> I[Voice Generation]
    I --> J[Progressive Audio Streaming]
    J --> K[Voice Response]
    E --> L[SQLite Analytics]
    L --> M[Analytics Dashboard]
```

## Local Installation

Requirements:

- Python 3.12
- Node.js compatible with Next.js
- FFmpeg
- PortAudio for microphone-based local tests
- Groq API key

### Backend

From the project root:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

For a fresh installation, copy `.env.example`
to `.env` and configure your own credentials.

```bash
python -m uvicorn backend.main:app \
  --host 127.0.0.1 --port 8000 --reload
```

### Frontend

```bash
cd frontend
npm ci
npm run dev
```

## Local Application URLs

- Home: http://localhost:3000
- Voice Studio: http://localhost:3000/voice
- Analytics: http://localhost:3000/analytics
- API Documentation: http://localhost:8000/docs

## Performance

Development benchmarks demonstrated:

- Sub-second AI processing in several general queries.
- Sub-second speech recognition in several tests.
- Approximately 71.1% lower average first-audio
  latency in a two-round streaming comparison.
- Progressive playback before full audio delivery.

Performance varies with network conditions,
provider availability and response length.

## Current Project Status

The browser-based AI voice assistant, conversation
memory, streaming audio, weather, web search,
analytics and live Exotel telephone integration are functional.

Real incoming Exotel telephone calls have been successfully tested.
Live telephone barge-in has also been tested, allowing callers to interrupt AI speech.

Analytics may include simulated sessions and development tests.
Test data should be distinguished from real-call evidence.

The prototype has been tested primarily on macOS.

## Project Screenshots

Explore the Dial2AI frontend interfaces.

### Voice Studio

Multilingual AI voice conversations with microphone controls,
conversational memory, and live backend connectivity.

<details>
<summary>View Voice Studio Screenshot</summary>

![Dial2AI Voice Studio](docs/screenshots/voice-studio.png)

</details>

### Analytics Dashboard

Session statistics, questions processed, session distribution,
and activity monitoring.

<details>
<summary>View Analytics Dashboard Screenshot</summary>

![Dial2AI Analytics Dashboard](docs/screenshots/analytics-dashboard.png)

</details>

Dashboard statistics may include development and simulated
sessions, not only real telephone calls.

---

## Reliability Validation

- Real Exotel telephone calls successfully tested.
- Live telephone barge-in tested.
- WebSocket greeting and audio playback verified.
- Simulated TTS failure successfully triggered spoken recovery.
- Recovery audio received and playback acknowledged.
- A follow-up spoken question was processed successfully
  on the same WebSocket connection.
- The assistant generated a correct spoken answer.
- WebSocket connection remained active during recovery.

These recovery tests were performed locally using a
simulated telephone client, separately from the live
Exotel calling and barge-in tests.

## Security and Privacy

API credentials, local databases, private audio
recordings and installed dependencies are excluded
from the Git repository.

## Future Development

- Further improve live-call reliability and audio quality
- Cloud deployment
- Additional regional languages
- Improved live search latency
- Scalable concurrent call handling
- Further security and reliability testing

## Team

Git Push Pray

Building intelligence without barriers.

## Intelligent Browser Barge-in

Dial2AI Voice Studio supports:

- AI-powered speech detection using Silero V5 VAD.
- Automatic interruption during AI voice playback.
- Automatic microphone reactivation after interruption.
- Automatic recording completion after 1.4 seconds of silence.
- English, Hindi and Hinglish voice interruption.
- Improved environmental noise rejection.
- Conversation memory preservation during interruption.
- Manual Stop Speaking control.

### VAD Configuration

| Parameter | Value |
|---|---|
| Speech probability threshold | 0.80 |
| Minimum speech duration | 300 ms |
| Microphone restart delay | 900 ms |
| End-of-question silence | 1400 ms |

### Automatic VAD Asset Setup

VAD model and ONNX runtime assets are generated locally
through the frontend setup script.

They are automatically prepared when running:

- npm run dev
- npm run build

Manual regeneration:

    npm run vad:setup

Generated assets are excluded from Git version control.

### Testing Status

Browser barge-in has been tested locally.
Telephone cancellation logic has passed controlled simulation.
Real telephone barge-in has been tested on live Exotel calls.
Occasional false speech detection may occur in noisy environments.
