
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from starlette.concurrency import run_in_threadpool

from backend.ai_engine import ask_ai
from backend.memory_engine import ConversationMemory
from backend.database_engine import (
    initialize_database,
    start_session,
    increment_question_count,
    end_session
)

router = APIRouter()
initialize_database()

@router.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):

    await websocket.accept()

    # Create separate memory for each connection
    memory = ConversationMemory(max_turns=10)
    session_id = await run_in_threadpool(
        start_session,
        "websocket"
    )

    print("WebSocket client connected.")

    try:

        await websocket.send_text(
                  
            "Welcome to Dial2AI! How can I help you?"
        )

        while True:

            question = (
                await websocket.receive_text()
            ).strip()

            if not question:
                continue

            # End conversation
            if question.lower() in (
                "exit", "quit", "stop"
            ):

                await websocket.send_text(
                    "Goodbye! Thank you for using Dial2AI."
                )

                await websocket.close()
                break

            # Clear conversation memory
            if question.lower() == "/reset":

                memory.clear()

                await websocket.send_text(
                    "Conversation memory cleared."
                )

                continue

            try:

                answer = await run_in_threadpool(
                    ask_ai,
                    question,
                    memory
                )

                await websocket.send_text(answer)
                await websocket.send_text(answer)

                await run_in_threadpool(
                    increment_question_count,
                    session_id
                )

                print(
                    "Stored messages:",
                    memory.message_count()
                )

            except Exception as error:

                print("AI error:", error)

                await websocket.send_text(
                    "Sorry, something went wrong. "
                    "Please try again."
                )

    except WebSocketDisconnect:

        print("WebSocket client disconnected.")

    finally:

        memory.clear()

        await run_in_threadpool(
            end_session,
            session_id
        )

        print("Session memory cleared.")