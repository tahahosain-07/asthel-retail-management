import os
from pathlib import Path

from dotenv import dotenv_values, load_dotenv

ENV_FILE = Path(__file__).resolve().parents[1] / ".env"
EXPLORER_KEYS = ("ORACLE_EXPLORER_USER", "ORACLE_EXPLORER_PASSWORD")
EXPLORER_PROCESS_ENV = {key: os.getenv(key) for key in EXPLORER_KEYS}
load_dotenv(ENV_FILE, encoding="utf-8-sig")


def explorer_credentials():
    # Read the local credentials on each connection so workers see .env edits.
    local = dotenv_values(ENV_FILE, encoding="utf-8-sig", interpolate=False)
    return {
        key: local[key] if key in local else EXPLORER_PROCESS_ENV[key]
        for key in EXPLORER_KEYS
    }


CORS_ORIGINS = [origin.strip() for origin in os.getenv(
    "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173,"
    "http://localhost:5174,http://127.0.0.1:5174"
).split(",") if origin.strip()]
