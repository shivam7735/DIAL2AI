
from typing import Literal
import asyncio
import logging

from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.responses import Response, StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from groq import (
    RateLimitError,
    APITimeoutError,
    APIConnectionError,
    InternalServerError
)

from backend.ai_engine import ask_ai
from backend.speech_engine import transcribe_audio
from backend.voice_engine import generate_speech
from backend.streaming_voice_engine import stream_browser_mp3
from backend.voice_pipeline import process_voice
from backend.database_engine import (
    get_analytics,
    start_session,
    increment_question_count,
    end_session,
    get_connection,
    update_session_activity,
    expire_stale_browser_sessions,
    initialize_database
)
from backend.weather_engine import get_weather
from backend.memory_engine import ConversationMemory


# Automatic browser session cleanup

SESSION_TIMEOUT_SECONDS = 120

SESSION_CLEANUP_INTERVAL = 30

logger = logging.getLogger("uvicorn.error")


async def session_cleanup_loop():

    while True:

        try:

            expired_count = await asyncio.to_thread(
                expire_stale_browser_sessions,
                SESSION_TIMEOUT_SECONDS
            )

            if expired_count > 0:

                logger.info(
                    "Dial2AI: Expired %s stale browser session(s).",
                    expired_count
                )

        except Exception:

            logger.exception(
                "Dial2AI session cleanup failed."
            )

        await asyncio.sleep(
            SESSION_CLEANUP_INTERVAL
        )


# FastAPI application lifecycle

@asynccontextmanager
async def lifespan(app: FastAPI):

    await asyncio.to_thread(
        initialize_database
    )

    cleanup_task = asyncio.create_task(
        session_cleanup_loop()
    )

    logger.info(
        "Dial2AI session cleanup scheduler started."
    )

    try:

        yield

    finally:

        cleanup_task.cancel()

        with suppress(asyncio.CancelledError):

            await cleanup_task

        logger.info(
            "Dial2AI session cleanup scheduler stopped."
        )



app = FastAPI(
    title="Dial2AI",
    description="AI accessible through ordinary phone calls.",
    version="0.8.0",
    lifespan=lifespan
)


# Allow local frontend communication

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000"
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"]
)


MAX_AUDIO_SIZE = 10 * 1024 * 1024

MAX_MEMORY_TURNS = 10


AUDIO_RESPONSES = {
    200: {
        "content": {
            "audio/mpeg": {
                "schema": {
                    "type": "string",
                    "format": "binary"
                }
            }
        }
    }
}



# Conversation memory message

class HistoryMessage(BaseModel):

    role: Literal["user", "assistant"]

    content: str = Field(
        min_length=1,
        max_length=2000
    )


# AI chat request

class ChatRequest(BaseModel):

    question: str = Field(
        min_length=1,
        max_length=2000
    )

    history: list[HistoryMessage] = Field(
        default_factory=list,
        max_length=MAX_MEMORY_TURNS * 2
    )

    session_id: str | None = Field(
        default=None,
        max_length=36
    )




class SpeechRequest(BaseModel):

    text: str = Field(
        min_length=1,
        max_length=2000
    )


# Validate uploaded audio

def validate_audio(file):

    if not file.filename or not file.filename.lower().endswith(".wav"):

        raise HTTPException(
            status_code=400,
            detail="Please upload a WAV audio file."
        )

    audio_data = file.file.read(
        MAX_AUDIO_SIZE + 1
    )

    if not audio_data:

        raise HTTPException(
            status_code=400,
            detail="Audio file is empty."
        )

    if len(audio_data) > MAX_AUDIO_SIZE:

        raise HTTPException(
            status_code=413,
            detail="Audio file is too large."
        )

    return audio_data


# Restore browser conversation memory

def restore_memory(history):

    memory = ConversationMemory(
        max_turns=MAX_MEMORY_TURNS
    )

    if len(history) % 2 != 0:

        raise HTTPException(
            status_code=400,
            detail="Conversation history must contain complete turns."
        )

    for index, message in enumerate(history):

        content = message.content.strip()

        expected_role = (
            "user"
            if index % 2 == 0
            else "assistant"
        )

        if message.role != expected_role or not content:

            raise HTTPException(
                status_code=400,
                detail="Invalid conversation history."
            )

        if message.role == "user":

            memory.add_user_message(content)

        else:

            memory.add_assistant_message(content)

    return memory


@app.get("/")
def home():

    return {
        "project": "Dial2AI",
        "status": "Running",
        "version": "0.8.0",
        "message": "No Internet. No Smartphone. No App. Just a Phone Call."
    }


@app.get("/health")
def health_check():

    return {
        "status": "healthy"
    }


# 1. AI intelligence with conversational memory


@app.post("/chat")
def chat(request: ChatRequest):

    question = request.question.strip()

    if not question:

        raise HTTPException(
            status_code=400,
            detail="Question cannot be empty."
        )

    # Validate optional browser session

    if request.session_id:

        session_status = validate_browser_session(
            request.session_id
        )

        if session_status != "active":

            raise HTTPException(
                status_code=409,
                detail="Browser session is no longer active."
            )

    # Restore conversation context

    memory = restore_memory(
        request.history
    )

    
    try:

        answer = ask_ai(
            question,
            memory
        )

    except RateLimitError as error:

        retry_after = error.response.headers.get(
            "retry-after"
        )

        headers = {}

        if retry_after and retry_after.isdigit():

            headers["Retry-After"] = retry_after

        raise HTTPException(
            status_code=429,
            detail=(
                "Dial2AI has temporarily reached its AI "
                "usage limit. Please try again later."
            ),
            headers=headers
        )

    
    except APITimeoutError:

        logger.warning("AI request timed out.")

        raise HTTPException(
            status_code=504,
            detail=(
                "The AI is taking longer than expected. "
                "Please try again."
            )
        )

    except APIConnectionError:

        logger.warning("AI connection failed.")

        raise HTTPException(
            status_code=503,
            detail=(
                "Unable to connect to the AI service. "
                "Please check your internet connection "
                "and try again."
            )
        )

    except InternalServerError:

        logger.warning("AI provider temporarily unavailable.")

        raise HTTPException(
            status_code=503,
            detail=(
                "The AI service is temporarily busy "
                "or unavailable. Please try again shortly."
            )
        )

    except Exception as error:

        logger.error(
            "AI processing failed: %s",
            type(error).__name__
        )

        raise HTTPException(
            status_code=502,
            detail="AI service unavailable. Please try again."
        )



    # Count successfully answered questions

    if request.session_id and answer and answer.strip():

        increment_question_count(
            request.session_id
        )

    return {
        "question": question,
        "answer": answer,
        "history": memory.get_history(),
        "memory_messages": memory.message_count()
    }



# 2. Speech recognition

@app.post("/transcribe")
def transcribe(file: UploadFile = File(...)):

    audio_data = validate_audio(file)

    try:

        text = transcribe_audio(
            audio_data
        )

        return {
            "status": "success",
            "transcription": text
        }

    
    except RateLimitError as error:

        retry_after = error.response.headers.get(
            "retry-after"
        )

        headers = {}

        if retry_after and retry_after.isdigit():

            headers["Retry-After"] = retry_after

        raise HTTPException(
            status_code=429,
            detail=(
                "Speech recognition usage limit reached. "
                "Please try again later."
            ),
            headers=headers
        )

    except APITimeoutError:

        logger.warning("Speech recognition timed out.")

        raise HTTPException(
            status_code=504,
            detail=(
                "Speech recognition is taking too long. "
                "Please try again."
            )
        )

    except APIConnectionError:

        logger.warning("Speech recognition connection failed.")

        raise HTTPException(
            status_code=503,
            detail=(
                "Unable to connect to speech recognition. "
                "Please check your internet connection."
            )
        )

    except InternalServerError:

        logger.warning("Speech recognition provider unavailable.")

        raise HTTPException(
            status_code=503,
            detail=(
                "Speech recognition is temporarily unavailable. "
                "Please try again shortly."
            )
        )

    except Exception as error:

        logger.error(
            "Speech recognition failed: %s",
            type(error).__name__
        )

        raise HTTPException(
            status_code=502,
            detail="Speech recognition failed. Please try again."
        )



# 3. Natural voice generation

@app.post(
    "/speak",
    response_class=Response,
    responses=AUDIO_RESPONSES
)
async def speak(request: SpeechRequest):

    text = request.text.strip()

    if not text:

        raise HTTPException(
            status_code=400,
            detail="Text cannot be empty."
        )

    try:

        audio = await generate_speech(text)

        return Response(
            content=audio,
            media_type="audio/mpeg",
            headers={
                "Content-Disposition":
                    'attachment; filename="dial2ai.mp3"'
            }
        )

    except Exception:

        raise HTTPException(
            status_code=502,
            detail="Voice generation failed."
        )


# 4. Complete voice conversation

@app.post(
    "/voice",
    response_class=Response,
    responses=AUDIO_RESPONSES
)
def voice(file: UploadFile = File(...)):

    import asyncio

    audio_data = validate_audio(file)

    try:

        audio_response = asyncio.run(
            process_voice(audio_data)
        )

        return Response(
            content=audio_response,
            media_type="audio/mpeg",
            headers={
                "Content-Disposition":
                    'attachment; filename="dial2ai_answer.mp3"'
            }
        )

    except ValueError as error:

        raise HTTPException(
            status_code=400,
            detail=str(error)
        )

    except Exception:

        raise HTTPException(
            status_code=502,
            detail="Voice processing failed."
        )


# WebSocket integration

from backend.websocket_engine import router

app.include_router(router)


# Exotel telephone integration

from backend.exotel_engine import router as exotel_router

app.include_router(exotel_router)


# Analytics dashboard API

@app.get("/analytics")
def analytics():

    return get_analytics()


# Weather information API

@app.get("/weather/{city}")
def weather(city: str):

    return get_weather(city)

# Browser session tracking

class SessionRequest(BaseModel):

    session_id: str = Field(
        min_length=36,
        max_length=36
    )


# Validate browser session

def validate_browser_session(session_id):

    connection = get_connection()

    try:

        session = connection.execute("""
            SELECT session_id, status
            FROM sessions
            WHERE session_id = ?
            AND source = 'browser'
        """, (session_id,)).fetchone()

        if session is None:

            raise HTTPException(
                status_code=404,
                detail="Browser session not found."
            )

        return session["status"]

    finally:

        connection.close()


# Start browser session

@app.post("/session/start")
def create_browser_session():

    session_id = start_session(
        source="browser"
    )

    return {
        "status": "success",
        "session_id": session_id,
        "source": "browser"
    }


# End browser session

@app.post("/session/end")
def close_browser_session(request: SessionRequest):

    validate_browser_session(
        request.session_id
    )

    end_session(
        request.session_id
    )

    return {
        "status": "completed",
        "session_id": request.session_id
    }


@app.post("/session/heartbeat")
def browser_session_heartbeat(request: SessionRequest):

    updated = update_session_activity(
        request.session_id
    )

    if not updated:

        raise HTTPException(
            status_code=409,
            detail="Browser session is invalid or no longer active."
        )

    return {
        "status": "active",
        "session_id": request.session_id
    }



# Browser real-time voice streaming

@app.post(
    "/speak/stream",
    response_class=StreamingResponse,
    responses=AUDIO_RESPONSES
)
async def speak_stream(request: SpeechRequest):

    text = request.text.strip()

    if not text:

        raise HTTPException(
            status_code=400,
            detail="Text cannot be empty."
        )

    source = stream_browser_mp3(text)

    # Verify that audio generation has started
    try:

        first_chunk = await anext(source)

    except Exception:

        await source.aclose()

        raise HTTPException(
            status_code=502,
            detail="Streaming voice generation failed."
        )

    async def audio_chunks():

        try:

            yield first_chunk

            async for chunk in source:

                yield chunk

        finally:

            await source.aclose()

    return StreamingResponse(
        audio_chunks(),
        media_type="audio/mpeg",
        headers={
            "Cache-Control": "no-store",
            "X-Accel-Buffering": "no"
        }
    )


