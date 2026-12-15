
import edge_tts
import asyncio
import logging
import subprocess
import tempfile
import time

from pathlib import Path
import os
import hashlib
import threading

from collections import OrderedDict


logger = logging.getLogger(__name__)


# Voice generation configuration
VOICE_TIMEOUT = 6
MAX_ATTEMPTS = 1
RETRY_DELAY = 0.25

# Audio cache configuration
AUDIO_CACHE_TTL = 300
AUDIO_CACHE_MAX_SIZE = 32
MAX_CACHED_AUDIO_BYTES = 256 * 1024

AUDIO_CACHE_ENABLED = (
    os.getenv("DIAL2AI_TTS_CACHE", "0") == "1"
)

audio_cache = OrderedDict()
audio_cache_lock = threading.Lock()


def get_cached_audio(key):

    with audio_cache_lock:

        entry = audio_cache.get(key)

        if entry is None:
            return None

        expires_at, audio = entry

        if time.monotonic() >= expires_at:

            del audio_cache[key]

            return None

        audio_cache.move_to_end(key)

        return audio


def set_cached_audio(key, audio):

    if len(audio) > MAX_CACHED_AUDIO_BYTES:
        return

    with audio_cache_lock:

        audio_cache[key] = (
            time.monotonic() + AUDIO_CACHE_TTL,
            audio
        )

        audio_cache.move_to_end(key)

        while len(audio_cache) > AUDIO_CACHE_MAX_SIZE:

            audio_cache.popitem(last=False)



# Offline backup voice
def generate_offline_speech(text, is_hindi):

    voice = "Lekha" if is_hindi else "Tara"

    with tempfile.TemporaryDirectory() as folder:

        audio_path = Path(folder) / "speech.aiff"
        mp3_path = Path(folder) / "speech.mp3"

        subprocess.run(
            [
                "say",
                "-v", voice,
                "-o", str(audio_path),
                "--", text
            ],
            check=True,
            timeout=30
        )

        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-loglevel", "error",
                "-i", str(audio_path),
                str(mp3_path)
            ],
            check=True,
            timeout=15
        )

        return mp3_path.read_bytes()


# Main voice generation engine
async def generate_speech(text):

    total_start = time.perf_counter()

    is_hindi = any(
        "\u0900" <= char <= "\u097F"
        for char in text
    )

    # Select appropriate language voices
    if is_hindi:

        voices = [
            "hi-IN-MadhurNeural",
            "hi-IN-SwaraNeural"
        ]

    else:

        voices = [
            "en-IN-NeerjaNeural",
            "en-IN-PrabhatNeural"
        ]

    # Check for previously generated audio
    cache_key = hashlib.sha256(
        f"{voices[0]}\0+0%\0{text}".encode("utf-8")
    ).digest()

    if AUDIO_CACHE_ENABLED:

        cached_audio = get_cached_audio(cache_key)

        if cached_audio is not None:

            print("\n------- VOICE PERFORMANCE -------")
            print("Audio cache: HIT")
            print(
                f"Total TTS: "
                f"{time.perf_counter() - total_start:.6f} seconds"
            )
            print(f"Audio bytes: {len(cached_audio)}")
            print("---------------------------------\n")

            return cached_audio

    # Try primary and secondary online voices
    for voice in voices:

        for attempt in range(MAX_ATTEMPTS):

            attempt_start = time.perf_counter()

            try:

                communicate = edge_tts.Communicate(
                    text=text,
                    voice=voice,
                    rate="+0%"
                )

                audio_data = bytearray()
                first_audio_time = None

                async with asyncio.timeout(VOICE_TIMEOUT):

                    async for chunk in communicate.stream():

                        if chunk["type"] == "audio":

                            if first_audio_time is None:

                                first_audio_time = (
                                    time.perf_counter()
                                    - attempt_start
                                )

                            audio_data.extend(chunk["data"])

                if not audio_data:

                    raise ValueError("No audio generated.")

                total_time = (
                    time.perf_counter() - total_start
                )

                logger.info("Voice successful: %s", voice)

                print("\n------- VOICE PERFORMANCE -------")
                print(f"Voice: {voice}")
                print(f"Attempt: {attempt + 1}")
                print(f"Text length: {len(text)} characters")
                print(f"First audio: {first_audio_time:.3f} seconds")
                print(f"Total TTS: {total_time:.3f} seconds")
                print(f"Audio bytes: {len(audio_data)}")
                print("---------------------------------\n")

                
                final_audio = bytes(audio_data)

                if AUDIO_CACHE_ENABLED and voice == voices[0]:

                    set_cached_audio(
                        cache_key,
                        final_audio
                    )

                    print("Audio cache: STORED")

                return final_audio


            except Exception as error:

                elapsed = (
                    time.perf_counter() - attempt_start
                )

                logger.warning(
                    "Voice %s failed after %.3f seconds: %s",
                    voice,
                    elapsed,
                    type(error).__name__
                )

                if attempt < MAX_ATTEMPTS - 1:

                    await asyncio.sleep(RETRY_DELAY)

    # Use offline voice if all online attempts fail
    logger.warning("Using offline backup voice.")

    audio_data = await asyncio.to_thread(
        generate_offline_speech,
        text,
        is_hindi
    )

    total_time = time.perf_counter() - total_start

    print(
        f"Offline voice generation: "
        f"{total_time:.3f} seconds including retries"
    )

    return audio_data
