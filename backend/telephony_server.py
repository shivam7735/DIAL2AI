
from fastapi import FastAPI

from backend.exotel_engine import router


app = FastAPI(
    title="Dial2AI Telephony Server",
    version="1.0.0",
    docs_url=None,
    redoc_url=None,
    openapi_url=None
)


app.include_router(router)


@app.get("/health")
async def health():

    return {
        "status": "healthy",
        "service": "Dial2AI Telephony"
    }
