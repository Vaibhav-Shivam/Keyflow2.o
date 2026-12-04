"""Vercel Python Serverless Entrypoint for KEYFLOW API routes."""

import os
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

os.environ.setdefault("VERCEL", "1")

from server import KeyflowHandler, ensure_db_initialized  # noqa: E402

ensure_db_initialized()


class handler(KeyflowHandler):
    """Vercel @vercel/python BaseHTTPRequestHandler entrypoint."""
    pass
