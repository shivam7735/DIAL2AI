
import os
import logging
import time
import unicodedata

from dotenv import load_dotenv
from groq import Groq, APIError


load_dotenv()

client = Groq(
    api_key=os.getenv("GROQ_API_KEY")
)

logger = logging.getLogger("uvicorn.error")


# Multilingual speech recognition model
SPEECH_MODEL = "whisper-large-v3"
# Multilingual transcription context

TRANSCRIPTION_PROMPT = (
    "Indian English, हिंदी, Hinglish. "
    "Hindi in Devanagari, English in English script. "
    "Natural Hindi-English code-switching. "
    "AI, Python, computer, students, education, "
    "weather, technology, daily life, help."
)


# Detect Arabic-script letters
def contains_arabic_script(text):

    return any(
        char.isalpha()
        and "ARABIC" in unicodedata.name(char, "")
        for char in text
    )


# Detect Devanagari letters
def contains_devanagari(text):

    return any(
        char.isalpha()
        and "\u0900" <= char <= "\u097F"
        for char in text
    )


# Main speech recognition engine
def transcribe_audio(audio_data):

    if not audio_data:
        raise ValueError("Audio data is empty.")

    start_time = time.perf_counter()

    # First attempt: automatic language detection
    transcription = client.audio.transcriptions.create(
        file=("recording.wav", audio_data),
        model=SPEECH_MODEL,
        prompt=TRANSCRIPTION_PROMPT,
        response_format="verbose_json",
        temperature=0.0
    )

    text = transcription.text.strip()

    detected_language = str(
        getattr(transcription, "language", "unknown")
    ).lower()

    logger.info(
        "Initial detected language: %s",
        detected_language
    )

    # Retry suspected Hindi-Urdu misclassification
    if text and (
        detected_language in ("urdu", "ur")
        or contains_arabic_script(text)
    ):

        logger.info(
            "Possible Hindi-Urdu mismatch detected."
        )

        try:

            corrected = client.audio.transcriptions.create(
                file=("recording.wav", audio_data),
                model=SPEECH_MODEL,
                language="hi",
                prompt=TRANSCRIPTION_PROMPT,
                response_format="verbose_json",
                temperature=0.0
            )

            corrected_text = corrected.text.strip()

            if (
                corrected_text
                and contains_devanagari(corrected_text)
                and not contains_arabic_script(corrected_text)
            ):

                text = corrected_text

                detected_language = "hindi"

                logger.info(
                    "Hindi transcription correction successful."
                )

            else:

                logger.warning(
                    "Hindi correction unavailable. "
                    "Preserving original transcription."
                )

        except APIError as error:

            logger.warning(
                "Hindi correction failed: %s",
                type(error).__name__
            )

    latency = time.perf_counter() - start_time

    logger.info(
        "Speech recognition model: %s",
        SPEECH_MODEL
    )

    logger.info(
        "Final transcription language: %s",
        detected_language
    )

    logger.info(
        "Transcription latency: %.3f seconds",
        latency
    )

    if not text:
        logger.warning("No speech recognized.")

    return text
