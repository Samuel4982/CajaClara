import base64
import binascii
import os
import re
import subprocess
import tempfile
import threading

from .config import FILE_LIMIT
from .validation import ClientError


OCR_SLOTS = threading.BoundedSemaphore(2)


def image_data(data):
    encoded = data.get("photo")
    if not isinstance(encoded, str) or len(encoded) > 2_000_000:
        raise ClientError(413, "La foto supera el tamaño permitido.")
    try:
        value = base64.b64decode(encoded, validate=True)
    except (ValueError, binascii.Error):
        raise ClientError(400, "La foto es inválida.") from None
    if len(value) > FILE_LIMIT or not value.startswith(b"\xff\xd8\xff") or not value.endswith(b"\xff\xd9"):
        raise ClientError(400, "Toma otra foto o selecciona una imagen compatible.")
    return value


def read_photo(photo):
    if not OCR_SLOTS.acquire(blocking=False):
        raise ClientError(429, "Hay otras fotos en lectura. Puedes completar los datos manualmente.", {"Retry-After": "10"})
    try:
        with tempfile.NamedTemporaryFile(suffix=".jpg") as f:
            f.write(photo)
            f.flush()
            result = subprocess.run(["tesseract", f.name, "stdout", "-l", "spa+eng", "--psm", "6"],
                                    capture_output=True, timeout=7, check=False,
                                    env={**os.environ, "OMP_THREAD_LIMIT": "1"})
    except (OSError, subprocess.TimeoutExpired):
        return {}
    finally:
        OCR_SLOTS.release()
    if result.returncode:
        return {}
    lines = [line.strip() for line in result.stdout.decode("utf-8", errors="replace").splitlines() if line.strip()]
    total = ""
    for line in reversed(lines):
        match = re.search(r"(?i)\btotal\b[^0-9]*(\d[\d., ]*[,.]\d{2})\b", line)
        if match and not re.search(r"(?i)\bsub[ -]?total\b", line):
            total = match.group(1).replace(" ", "")
            total = re.sub(r"[.,]", "", total[:-3]) + "." + total[-2:]
            break
    provider = next((line for line in lines[:7] if re.search(r"[A-Za-zÁÉÍÓÚÑáéíóúñ]{3}", line)
                     and not re.search(r"(?i)factura|boleta|RUC|electrónica|ticket|bienvenido", line)), "")
    number = re.search(r"\b([FB][A-Z0-9]{3}\s*-\s*\d{1,9})\b", "\n".join(lines), flags=re.I)
    return {"provider": provider[:100], "total": total, "number": re.sub(r"\s", "", number[1]) if number else ""}
