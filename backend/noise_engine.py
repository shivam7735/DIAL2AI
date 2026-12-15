
import webrtcvad
import audioop
import subprocess
import logging

logger = logging.getLogger(__name__)


class SpeechDetector:

    def __init__(self, mode=2):

        self.vad = webrtcvad.Vad(mode)
        self.frame_buffer = bytearray()
        self.resample_state = None

    def speech_ratio(self, audio, sample_rate=8000):
        if sample_rate == 24000:

                     audio, self.resample_state = audioop.ratecv(
                audio,
                2,
                1,
                24000,
                8000,
                self.resample_state
            )

        sample_rate = 8000

        # WebRTC VAD supported sample rates
        if sample_rate not in (
            8000, 16000, 32000, 48000
        ):
            raise ValueError("Unsupported VAD sample rate.")

        # 20 millisecond frames, 16-bit PCM
        frame_size = sample_rate * 20 // 1000 * 2
        self.frame_buffer.extend(audio)

        complete_size = (
            len(self.frame_buffer) // frame_size
        ) * frame_size

        audio = bytes(
            self.frame_buffer[:complete_size]
        )

        del self.frame_buffer[:complete_size]

        speech_frames = 0
        total_frames = 0

        for offset in range(
            0, len(audio), frame_size
        ):

            frame = audio[
                offset:offset + frame_size
            ]

            if len(frame) != frame_size:
                continue

            total_frames += 1

            if self.vad.is_speech(frame, sample_rate):

                speech_frames += 1

        if total_frames == 0:
            return 0.0

        return speech_frames / total_frames

    def contains_speech(self, audio, sample_rate=8000):

        ratio = self.speech_ratio(
            audio,
            sample_rate
        )

        return ratio >= 0.4


    
def suppress_noise(audio, sample_rate=8000):

    if not audio:
        return audio

    try:

        result = subprocess.run(
            [
                "ffmpeg",
                "-hide_banner",
                "-loglevel", "error",
                "-f", "s16le",
                "-ar", str(sample_rate),
                "-ac", "1",
                "-i", "pipe:0",
                "-af", "afftdn=nr=12:nf=-32",
                "-f", "s16le",
                "-acodec", "pcm_s16le",
                "-ar", str(sample_rate),
                "-ac", "1",
                "pipe:1"
            ],
            input=audio,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            check=True,
            timeout=10
        )

        if result.stdout:

            return result.stdout

    except (OSError, subprocess.SubprocessError):

        logger.warning(
            "Noise suppression failed. Using original audio."
        )

    return audio

