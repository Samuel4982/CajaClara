import os
import re
from datetime import timedelta, timezone
from pathlib import Path


PUBLIC = Path(__file__).resolve().parent.parent / "public"
DATA = Path(os.environ.get("CAJA_DATA", str(Path.home() / ".caja-clara"))).resolve()
BASE = os.environ.get("CAJA_BASE", "/proyecto/uni/")
ORIGIN = os.environ.get("CAJA_ORIGIN", "http://localhost:3174")
SECURE = ORIGIN.startswith("https://")
FILE_LIMIT = 1_500_000
BODY_LIMIT = 2_010_000
SESSION_AGE = 7 * 24 * 60 * 60
PE = timezone(timedelta(hours=-5))


DEMO_RECEIPT_PRESETS = {
    "B001-000101": (1, "owner", "Abarrotes Central", 1850),
    "B001-000201": (2, "owner", "Distribuidora Norte", 2490),
    "B001-000202": (2, "owner", "Abarrotes Central", 1510),
    "B001-000301": (3, "owner", "Distribuidora Norte", 2500),
    "B001-000401": (1, "helper", "Distribuidora Norte", 1150),
}


def load_admin_digest():
    path = os.environ.get("CAJA_ADMIN_DIGEST_FILE")
    directory = os.environ.get("CREDENTIALS_DIRECTORY")
    if not path and directory:
        path = Path(directory) / "admin-token.sha256"
    if not path:
        return None
    digest = Path(path).read_text(encoding="ascii").strip()
    if not re.fullmatch(r"[0-9a-f]{64}", digest):
        raise RuntimeError("La credencial administrativa de Caja Clara no es válida.")
    return digest


ADMIN_DIGEST = load_admin_digest()
