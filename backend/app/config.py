"""Environment access. Values are set by Nabil in backend/.env and never logged."""
import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")


def get(name: str, default: str = "") -> str:
    return os.getenv(name, default)


def require(name: str) -> str:
    value = os.getenv(name, "")
    if not value:
        raise RuntimeError(f"Missing required environment variable: {name}")
    return value
