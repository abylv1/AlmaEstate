"""Short-lived loopback-only server for the Playwright test runner."""

import os
from pathlib import Path
from tempfile import TemporaryDirectory

import uvicorn
from app.core.config import config
from app.main import app

from tests.isolated import isolated_schema

if __name__ == "__main__":
    config.secure_cookie = False
    with TemporaryDirectory() as folder, isolated_schema(Path(folder), os.environ["E2E_PASSWORD"]):
        uvicorn.run(app, host="127.0.0.1", port=8125, log_level="warning")
