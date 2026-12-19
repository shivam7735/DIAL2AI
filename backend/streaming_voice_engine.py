
import asyncio
import logging
import time

import edge_tts

from contextlib import aclosing

from backend.audio_engine import stream_mp3_to_pcm
from backend.voice_engine import generate_speech, VOICE_TIMEOUT


logger = logging.getLogger(__name__)


# Streaming configuration
STREAM_TIMEOUT = 15


# Generate live MP3 chunks
async def stream_voice_mp3(text):

    is_hindi = any(
        "\u0900" <= char <= "\u097F"
        for char in text
    )

    voice = (
        "hi-IN-MadhurNeural"
        if is_hindi
        else "en-IN-NeerjaNeural"
    )

    communicate = edge_tts.Communicate(
        text=text,
        voice=voice,
        rate="+0%"
    )

    async for chunk in communicate.stream():

        if chunk["type"] == "audio":

            yield chunk["data"]


# Convert complete backup audio into chunks
async def stream_backup_mp3(text):

    audio = await generate_speech(text)

    chunk_size = 4096

    for offset in range(0, len(audio), chunk_size):

        yield audio[offset:offset + chunk_size]


# Main streaming voice engine
async def stream_speech(text, sample_rate=8000):

    start = time.perf_counter()
    audio_started = False

    try:

        async with aclosing(
            stream_mp3_to_pcm(
                stream_voice_mp3(text),
                sample_rate
            )
        ) as pcm_stream:

            while True:

                try:
                    async with asyncio.timeout(STREAM_TIMEOUT):
                        chunk = await anext(pcm_stream)

                except StopAsyncIteration:
                    break

                if not chunk:
                    continue

                if not audio_started:
                    audio_started = True

                    logger.info(
                        "First streaming PCM: %.3f seconds",
                        time.perf_counter() - start
                    )

                yield chunk

        if not audio_started:

            raise RuntimeError(
                "No streaming audio received."
            )

    except Exception as error:

        logger.warning(
            "Streaming voice failed: %s",
            type(error).__name__
        )

        # Do not repeat speech already transmitted
        if audio_started:
            raise

        logger.info(
            "Switching to standard voice fallback."
        )

        async with aclosing(
            stream_mp3_to_pcm(
                stream_backup_mp3(text),
                sample_rate
            )
        ) as backup_stream:

            async for chunk in backup_stream:
                yield chunk

    logger.info(
        "Streaming voice completed in %.3f seconds",
        time.perf_counter() - start
    )



# Browser-compatible MP3 streaming
async def stream_browser_mp3(text):

    start = time.perf_counter()
    audio_started = False
    total_bytes = 0

    try:

        async with aclosing(
            stream_voice_mp3(text)
        ) as source:

            while True:

                try:

                    async with asyncio.timeout(VOICE_TIMEOUT):

                        chunk = await anext(source)

                except StopAsyncIteration:

                    break

                if not chunk:
                    continue

                if not audio_started:

                    audio_started = True

                    logger.info(
                        "Browser first audio: %.3f seconds",
                        time.perf_counter() - start
                    )

                total_bytes += len(chunk)

                yield chunk

        if not audio_started:

            raise RuntimeError(
                "No browser streaming audio received."
            )

    except Exception as error:

        logger.warning(
            "Browser streaming failed: %s",
            type(error).__name__
        )

        # Never restart an already transmitted response
        if audio_started:
            raise

        logger.info(
            "Using standard browser audio fallback."
        )

        async with aclosing(
            stream_backup_mp3(text)
        ) as backup:

            async for chunk in backup:

                total_bytes += len(chunk)

                yield chunk

    logger.info(
        "Browser streaming completed: %.3f seconds",
        time.perf_counter() - start
    )

    logger.info(
        "Browser streaming bytes: %s",
        total_bytes
    )
