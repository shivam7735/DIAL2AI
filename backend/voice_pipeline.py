
import time

from contextlib import aclosing
from starlette.concurrency import run_in_threadpool

from backend.speech_engine import transcribe_audio
from backend.ai_engine import ask_ai
from backend.voice_engine import generate_speech
from backend.streaming_voice_engine import stream_speech


# Generate AI answer from caller audio
async def generate_voice_answer(audio_data, memory=None):

    print("Transcribing audio...")

    stt_start = time.perf_counter()

    question = await run_in_threadpool(
        transcribe_audio,
        audio_data
    )

    stt_time = time.perf_counter() - stt_start

    print(f"STT latency: {stt_time:.3f} seconds")

    if not question or not question.strip():

        return (
            "Sorry, I couldn't hear you clearly. "
            "Could you please repeat that?",
            stt_time,
            0.0
        )

    print("Caller speech transcribed.")
    print("Dial2AI is thinking...")

    ai_start = time.perf_counter()

    answer = await run_in_threadpool(
        ask_ai,
        question,
        memory
    )

    ai_time = time.perf_counter() - ai_start

    print(f"AI latency: {ai_time:.3f} seconds")

    return answer, stt_time, ai_time


# Existing buffered voice pipeline
async def process_voice(audio_data, memory=None):

    total_start = time.perf_counter()

    answer, stt_time, ai_time = await generate_voice_answer(
        audio_data,
        memory
    )

    print("Generating voice response...")

    tts_start = time.perf_counter()

    audio_response = await generate_speech(answer)

    tts_time = time.perf_counter() - tts_start

    total_time = time.perf_counter() - total_start

    print("\n========== LATENCY REPORT ==========")

    print(f"Speech-to-text : {stt_time:.3f} seconds")
    print(f"AI processing  : {ai_time:.3f} seconds")
    print(f"Text-to-speech : {tts_time:.3f} seconds")
    print(f"Total pipeline : {total_time:.3f} seconds")

    print("====================================\n")

    return audio_response


# New streaming voice pipeline
async def process_voice_stream(
    audio_data,
    memory=None,
    sample_rate=8000
):

    total_start = time.perf_counter()

    answer, stt_time, ai_time = await generate_voice_answer(
        audio_data,
        memory
    )

    print("Generating streaming voice response...")

    tts_start = time.perf_counter()

    first_audio_time = None
    chunk_count = 0
    total_bytes = 0

    async with aclosing(
        stream_speech(answer, sample_rate)
    ) as stream:

        async for chunk in stream:

            if first_audio_time is None:

                first_audio_time = (
                    time.perf_counter() - total_start
                )

                print(
                    f"First playable PCM: "
                    f"{first_audio_time:.3f} seconds"
                )

            chunk_count += 1
            total_bytes += len(chunk)

            yield chunk

    if first_audio_time is None:
        raise RuntimeError("No streaming audio generated.")

    tts_time = time.perf_counter() - tts_start
    total_time = time.perf_counter() - total_start

    print("\n======= STREAMING LATENCY REPORT =======")

    print(f"Speech-to-text : {stt_time:.3f} seconds")
    print(f"AI processing  : {ai_time:.3f} seconds")
    print(f"Streaming TTS  : {tts_time:.3f} seconds")
    print(f"First audio    : {first_audio_time:.3f} seconds")
    print(f"Total pipeline : {total_time:.3f} seconds")
    print(f"Audio chunks   : {chunk_count}")
    print(f"PCM bytes      : {total_bytes}")

    print("========================================\n")
