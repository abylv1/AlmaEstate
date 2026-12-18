"""Create a local Docker Compose configuration once, with independent random secrets."""

import os
import secrets
from pathlib import Path

root = Path(__file__).resolve().parent
template = (root / ".env.example").read_text(encoding="utf8")
for name in ("POSTGRES_ADMIN_PASSWORD", "POSTGRES_PASSWORD", "JWT_SECRET"):
    template = template.replace(name + "=\n", name + "=" + secrets.token_hex(32) + "\n")
try:
    with (root / ".env").open("x", encoding="utf8") as f:
        if os.name != "nt":
            os.chmod(f.name, 0o600)
        f.write(template)
    print("Created .env")
except FileExistsError:
    print("Existing .env left unchanged.")
