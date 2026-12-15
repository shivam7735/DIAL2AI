
import io
import wave
import subprocess
import base64
import asyncio


# Convert AI-generated MP3 into telephone PCM
def mp3_to_pcm(audio_data, sample_rate=8000):

    result = subprocess.run(
        [
            "ffmpeg",
            "-hide_banner",
            "-loglevel", "error",
            "-f", "mp3",
            "-i", "pipe:0",
            "-ac", "1",
            "-ar", str(sample_rate),
            "-acodec", "pcm_s16le",
            "-f", "s16le",
            "pipe:1"
        ],
        input=audio_data,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=True,
        timeout=30
    )

    return result.stdout


# Convert incoming telephone PCM into WAV
def pcm_to_wav(audio_data, sample_rate=8000):

    buffer = io.BytesIO()

    with wave.open(buffer, "wb") as audio_file:

        audio_file.setnchannels(1)
        audio_file.setsampwidth(2)
        audio_file.setframerate(sample_rate)
        audio_file.writeframes(audio_data)

    return buffer.getvalue()


# Encode audio for WebSocket transmission
def encode_audio(audio_data):

    return base64.b64encode(audio_data).decode("ascii")


# Decode incoming WebSocket audio
def decode_audio(payload):

    return base64.b64decode(payload, validate=True)


# Streaming MP3 to telephone-compatible PCM
async def stream_mp3_to_pcm(
    mp3_chunks,
    sample_rate=8000
):

    if sample_rate not in (8000, 16000, 24000):

        raise ValueError("Unsupported sample rate.")

    process = await asyncio.create_subprocess_exec(
        "ffmpeg",
        "-hide_banner",
        "-loglevel", "error",
        "-f", "mp3",
        "-probesize", "4096",
        "-analyzeduration", "0",
        "-i", "pipe:0",
        "-ac", "1",
        "-ar", str(sample_rate),
        "-acodec", "pcm_s16le",
        "-f", "s16le",
        "-flush_packets", "1",
        "pipe:1",
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE
    )

    async def feed_audio():

        try:

            async for chunk in mp3_chunks:

                if chunk:

                    process.stdin.write(chunk)

                    await process.stdin.drain()

        finally:

            process.stdin.close()

    writer_task = asyncio.create_task(feed_audio())

    stderr_task = asyncio.create_task(
        process.stderr.read()
    )

    chunk_size = sample_rate * 2 // 10

    audio_buffer = bytearray()

    try:

        while True:

            chunk = await process.stdout.read(
                chunk_size
            )

            if not chunk:
                break

            audio_buffer.extend(chunk)

            while len(audio_buffer) >= chunk_size:

                output = bytes(
                    audio_buffer[:chunk_size]
                )

                del audio_buffer[:chunk_size]

                yield output

        await writer_task

        return_code = await process.wait()

        errors = await stderr_task

        if return_code != 0:

            raise RuntimeError(
                errors.decode(
                    "utf-8",
                    errors="replace"
                )
            )

        if audio_buffer:

            yield bytes(audio_buffer)

    finally:

        if not writer_task.done():

            writer_task.cancel()

        if process.returncode is None:

            try:

                process.kill()

            except ProcessLookupError:

                pass

        await asyncio.gather(
            writer_task,
            stderr_task,
            return_exceptions=True
        )

        await process.wait()
