
import logging
import numpy as np
import os
import base64
import secrets
import asyncio
import time

from contextlib import aclosing, suppress
from dotenv import load_dotenv

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from starlette.concurrency import run_in_threadpool

from backend.audio_engine import (
    mp3_to_pcm,
    pcm_to_wav,
    encode_audio,
    decode_audio
)

from backend.voice_engine import generate_speech
from backend.streaming_voice_engine import stream_speech

from backend.voice_pipeline import (
    process_voice,
    process_voice_stream
)

from backend.memory_engine import ConversationMemory

from backend.noise_engine import (
    SpeechDetector,
    suppress_noise
)

from backend.database_engine import (
    initialize_database,
    start_session,
    increment_question_count,
    end_session
)


router = APIRouter()
initialize_database()

logger = logging.getLogger("uvicorn.error")

load_dotenv()

WS_USERNAME = os.getenv("EXOTEL_WS_USERNAME")
WS_PASSWORD = os.getenv("EXOTEL_WS_PASSWORD")


# WebSocket authentication
def is_authenticated(websocket):

    if not WS_USERNAME or not WS_PASSWORD:
        return False

    credentials = f"{WS_USERNAME}:{WS_PASSWORD}"

    encoded = base64.b64encode(
        credentials.encode("utf-8")
    ).decode("ascii")

    expected = f"Basic {encoded}"

    received = websocket.headers.get(
        "authorization", ""
    )

    return secrets.compare_digest(
        received.encode("utf-8"),
        expected.encode("utf-8")
    )


# Audio configuration
SILENCE_THRESHOLD = 350

BARGE_IN_DURATION = 0.3
BARGE_IN_THRESHOLD = SILENCE_THRESHOLD * 1.5

SILENCE_DURATION = 0.9
MIN_SPEECH_DURATION = 0.4
MAX_SPEECH_DURATION = 15

ENABLE_NOISE_SUPPRESSION = True
ENABLE_STREAMING = True


# Calculate audio volume
def calculate_volume(audio):

    samples = np.frombuffer(
        audio,
        dtype="<i2"
    ).astype(np.float32)

    if len(samples) == 0:
        return 0

    return float(
        np.sqrt(np.mean(samples ** 2))
    )


# Create isolated memory for a response task
def copy_memory(memory):

    new_memory = ConversationMemory(max_turns=10)

    for message in memory.get_history():

        if message["role"] == "user":

            new_memory.add_user_message(
                message["content"]
            )

        elif message["role"] == "assistant":

            new_memory.add_assistant_message(
                message["content"]
            )

    return new_memory


# Convert complete MP3 into PCM chunks
async def buffered_audio_stream(
    mp3_audio,
    sample_rate
):

    pcm_audio = await run_in_threadpool(
        mp3_to_pcm,
        mp3_audio,
        sample_rate
    )

    chunk_size = sample_rate * 2 // 10

    for offset in range(
        0,
        len(pcm_audio),
        chunk_size
    ):

        yield pcm_audio[
            offset:offset + chunk_size
        ]


# Send streaming PCM audio
async def send_pcm_stream(
    websocket,
    stream_sid,
    audio_stream,
    sample_rate
):

    start = time.perf_counter()

    first_audio_time = None
    total_bytes = 0
    chunk_count = 0

    buffer = bytearray()

    # 100 milliseconds of telephone audio
    chunk_size = sample_rate * 2 // 10

    async def send_chunk(chunk):

        nonlocal first_audio_time
        nonlocal total_bytes
        nonlocal chunk_count

        await websocket.send_json({
            "event": "media",
            "stream_sid": stream_sid,
            "media": {
                "payload": encode_audio(chunk)
            }
        })

        if first_audio_time is None:

            first_audio_time = (
                time.perf_counter() - start
            )

            logger.info(
                "First telephone PCM sent: %.3f seconds",
                first_audio_time
            )

        total_bytes += len(chunk)
        chunk_count += 1

        # Allow incoming events to be processed
        await asyncio.sleep(0)

    async with aclosing(audio_stream) as stream:

        async for pcm_chunk in stream:

            buffer.extend(pcm_chunk)

            while len(buffer) >= chunk_size:

                chunk = bytes(
                    buffer[:chunk_size]
                )

                del buffer[:chunk_size]

                await send_chunk(chunk)

        if buffer:

            if len(buffer) % 2 != 0:

                raise RuntimeError(
                    "Invalid PCM audio length."
                )

            await send_chunk(bytes(buffer))

    if total_bytes == 0:

        raise RuntimeError(
            "No telephone audio generated."
        )

    logger.info(
        "Telephone audio transmission completed."
    )

    logger.info(
        "Audio chunks: %s",
        chunk_count
    )

    logger.info(
        "PCM bytes sent: %s",
        total_bytes
    )

    logger.info(
        "Transmission duration: %.3f seconds",
        time.perf_counter() - start
    )


# Send playback completion marker
async def send_mark(
    websocket,
    stream_sid,
    mark_name
):

    await websocket.send_json({
        "event": "mark",
        "stream_sid": stream_sid,
        "mark": {
            "name": mark_name
        }
    })


# Main Exotel WebSocket
@router.websocket("/ws/exotel")
async def exotel_websocket(websocket: WebSocket):

    if not is_authenticated(websocket):

        logger.warning(
            "Unauthorized WebSocket connection rejected."
        )

        await websocket.close(code=1008)
        return

    await websocket.accept()

    logger.info("Exotel WebSocket connected.")

    stream_sid = None
    sample_rate = 8000

    audio_buffer = bytearray()

    speech_started = False
    silence_time = 0.0
    speech_time = 0.0

    response_number = 0
    pending_mark = None
    mark_sent = False

    response_task = None

    memory = ConversationMemory(max_turns=10)

    session_id = None

    barge_in_time = 0.0
    barge_in_buffer = bytearray()

    speech_detector = SpeechDetector(mode=2)


    # Cancel active response safely
    async def cancel_response():

        nonlocal response_task

        if response_task is not None:

            if not response_task.done():

                response_task.cancel()

            with suppress(asyncio.CancelledError):

                await response_task

            response_task = None


        # Handle response generation failures
    async def handle_response_error():

        nonlocal pending_mark
        nonlocal mark_sent
        nonlocal barge_in_time

        logger.exception(
            "Voice response task failed."
        )

        mark_sent = False
        pending_mark = f"{pending_mark}_recovery"

        barge_in_time = 0.0
        barge_in_buffer.clear()

        try:

            async with asyncio.timeout(12):

                # Clear unfinished playback
                await websocket.send_json({
                    "event": "clear",
                    "stream_sid": stream_sid
                })

                fallback_text = (
                    "Sorry, I encountered a temporary issue. "
                    "Could you please repeat your question?"
                )

                fallback_audio = await generate_speech(
                    fallback_text
                )

                await send_pcm_stream(
                    websocket,
                    stream_sid,
                    buffered_audio_stream(
                        fallback_audio,
                        sample_rate
                    ),
                    sample_rate
                )

                mark_sent = True

                await send_mark(
                    websocket,
                    stream_sid,
                    pending_mark
                )

            logger.info(
                "Recovery message sent successfully."
            )

        except asyncio.CancelledError:

            raise

        except Exception:

            logger.exception(
                "Recovery audio failed."
            )

            mark_sent = False

            with suppress(Exception):

                async with asyncio.timeout(2):

                    await websocket.send_json({
                        "event": "clear",
                        "stream_sid": stream_sid
                    })

            pending_mark = None
            barge_in_time = 0.0
            barge_in_buffer.clear()

            logger.info(
                "Returning to listening mode."
            )

    # Generate and stream welcome message
    async def stream_greeting(mark_name):

        nonlocal mark_sent

        text = (
            "Hello! Welcome to Dial 2 AI. "
            "How can I help you today?"
        )

        try:

            if ENABLE_STREAMING:

                audio_stream = stream_speech(
                    text,
                    sample_rate
                )

            else:

                mp3_audio = await generate_speech(
                    text
                )

                audio_stream = buffered_audio_stream(
                    mp3_audio,
                    sample_rate
                )

            await send_pcm_stream(
                websocket,
                stream_sid,
                audio_stream,
                sample_rate
            )

            mark_sent = True

            await send_mark(
                websocket,
                stream_sid,
                mark_name
            )

            logger.info("Welcome audio sent.")

        except asyncio.CancelledError:

            logger.info(
                "Greeting generation cancelled."
            )

            raise

        except Exception:

            await handle_response_error()


    # Generate and stream an AI response
    async def stream_response(
        captured_audio,
        mark_name
    ):

        nonlocal memory
        nonlocal mark_sent

        response_start = time.perf_counter()

        # Keep cancelled requests from modifying
        # the active conversation memory.
        response_memory = copy_memory(memory)

        try:

            if ENABLE_NOISE_SUPPRESSION:

                captured_audio = await run_in_threadpool(
                    suppress_noise,
                    captured_audio,
                    sample_rate
                )

                logger.info(
                    "Noise suppression stage completed."
                )

            wav_audio = pcm_to_wav(
                captured_audio,
                sample_rate
            )

            if ENABLE_STREAMING:

                logger.info(
                    "Starting streaming AI response..."
                )

                audio_stream = process_voice_stream(
                    wav_audio,
                    response_memory,
                    sample_rate
                )

            else:

                response_audio = await process_voice(
                    wav_audio,
                    response_memory
                )

                audio_stream = buffered_audio_stream(
                    response_audio,
                    sample_rate
                )

            await send_pcm_stream(
                websocket,
                stream_sid,
                audio_stream,
                sample_rate
            )

            # Update session analytics after audio delivery
            if session_id is not None:

                await asyncio.to_thread(
                    increment_question_count,
                    session_id
                )

            # Commit successfully generated conversation
            memory = response_memory

            mark_sent = True

            await send_mark(
                websocket,
                stream_sid,
                mark_name
            )

            logger.info("AI response sent.")

            logger.info(
                "Complete response duration: %.3f seconds",
                time.perf_counter() - response_start
            )

        except asyncio.CancelledError:

            logger.info(
                "Active AI response cancelled."
            )

            raise

        except Exception:

            await handle_response_error()


    try:

        while True:

            data = await websocket.receive_json()

            event = data.get("event")

            if event == "connected":

                logger.info(
                    "Connection established."
                )

            elif event == "start":

                # Reject duplicate start events
                if stream_sid is not None:

                    continue

                start = data.get("start", {})

                stream_sid = (
                    start.get("stream_sid")
                    or data.get("stream_sid")
                )

                media_format = start.get(
                    "media_format", {}
                )

                sample_rate = int(
                    media_format.get(
                        "sample_rate",
                        8000
                    )
                )

                if not stream_sid or sample_rate not in (
                    8000, 16000, 24000
                ):

                    await websocket.close(
                        code=1008
                    )

                    return

                if session_id is None:

                    session_id = await asyncio.to_thread(
                        start_session,
                        "telephone"
                    )

                logger.info("Call started.")

                logger.info(
                    "Sample rate: %s",
                    sample_rate
                )

                logger.info(
                    "Streaming enabled: %s",
                    ENABLE_STREAMING
                )

                pending_mark = "greeting_complete"
                mark_sent = False

                response_task = asyncio.create_task(
                    stream_greeting(
                        pending_mark
                    )
                )


            elif event == "media":

                if not stream_sid:
                    continue

                payload = data.get(
                    "media", {}
                ).get("payload")

                if not payload:
                    continue

                audio = decode_audio(payload)

                if not audio or len(audio) % 2 != 0:
                    continue

                volume = calculate_volume(audio)

                is_speech = (
                    speech_detector.contains_speech(
                        audio,
                        sample_rate
                    )
                )

                duration = len(audio) / (
                    sample_rate * 2
                )


                # Detect caller interruption
                if pending_mark is not None:

                    if (
                        volume > BARGE_IN_THRESHOLD
                        and is_speech
                    ):

                        barge_in_time += duration

                        barge_in_buffer.extend(audio)

                    else:

                        barge_in_time = 0.0
                        barge_in_buffer.clear()

                    if barge_in_time >= BARGE_IN_DURATION:

                        # Stop further outgoing audio
                        await cancel_response()

                        # Clear previously queued audio
                        await websocket.send_json({
                            "event": "clear",
                            "stream_sid": stream_sid
                        })

                        pending_mark = None
                        mark_sent = False

                        audio_buffer.clear()

                        audio_buffer.extend(
                            barge_in_buffer
                        )

                        speech_started = True
                        speech_time = barge_in_time
                        silence_time = 0.0

                        barge_in_time = 0.0

                        barge_in_buffer.clear()

                        logger.info(
                            "Barge-in detected!"
                        )

                    continue


                # Normal speech detection
                if (
                    volume > SILENCE_THRESHOLD
                    and is_speech
                ):

                    if not speech_started:

                        speech_started = True

                        logger.info(
                            "Caller started speaking."
                        )

                    speech_time += duration
                    silence_time = 0.0

                elif speech_started:

                    silence_time += duration

                if speech_started:

                    audio_buffer.extend(audio)

                total_duration = len(audio_buffer) / (
                    sample_rate * 2
                )


                # Detect completion of caller speech
                if speech_started and (
                    silence_time >= SILENCE_DURATION
                    or total_duration >= MAX_SPEECH_DURATION
                ):

                    captured_audio = bytes(
                        audio_buffer
                    )

                    captured_speech_time = speech_time

                    audio_buffer.clear()

                    speech_started = False

                    silence_time = 0.0
                    speech_time = 0.0

                    if (
                        captured_speech_time
                        < MIN_SPEECH_DURATION
                    ):

                        continue

                    logger.info(
                        "Processing caller question..."
                    )

                    await cancel_response()

                    response_number += 1

                    pending_mark = (
                        f"response_{response_number}"
                    )

                    mark_sent = False

                    # Start response in a separate task
                    response_task = asyncio.create_task(
                        stream_response(
                            captured_audio,
                            pending_mark
                        )
                    )


            elif event == "mark":

                mark_name = data.get(
                    "mark", {}
                ).get("name")

                if (
                    pending_mark is not None
                    and mark_sent
                    and mark_name == pending_mark
                ):

                    pending_mark = None
                    mark_sent = False

                    barge_in_time = 0.0

                    barge_in_buffer.clear()

                    logger.info(
                        "Playback complete. Listening..."
                    )


            elif event == "stop":

                logger.info("Call ended.")

                break


    except WebSocketDisconnect:

        logger.info("Exotel disconnected.")


    except Exception:

        logger.exception(
            "Exotel connection error."
        )

        await cancel_response()

        with suppress(Exception):

            await websocket.close(
                code=1011
            )


    finally:

        await cancel_response()

        memory.clear()

        if session_id is not None:

            await asyncio.to_thread(
                end_session,
                session_id
            )

        logger.info(
            "Call session memory cleared."
        )

        logger.info(
            "Call session finished."
        )
