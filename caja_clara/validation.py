import re
import uuid
from datetime import datetime

from .config import PE


class ClientError(Exception):
    def __init__(self, status, message, headers=None, *, code=None):
        self.status, self.message, self.headers = status, message, headers or {}
        self.code = code


def capture_time(value, created):
    if value is None:
        return created
    if isinstance(value, str) and len(value) <= 40:
        try:
            timestamp = datetime.fromisoformat(value)
            if timestamp.utcoffset() is not None:
                return timestamp.astimezone(PE)
        except (ValueError, OverflowError):
            pass
    raise ClientError(400, "La hora de registro no es válida.")


def now():
    return datetime.now(PE).isoformat(timespec="seconds")


def text_field(data, key, size, required=True):
    value = data.get(key, "")
    if not isinstance(value, str) or len(value.strip()) > size or (required and not value.strip()):
        raise ClientError(400, "Revisa los datos del comprobante.")
    return value.strip()


def record_id(value):
    try:
        normalized = str(uuid.UUID(value))
        if normalized == value:
            return normalized
    except (ValueError, AttributeError, TypeError):
        pass
    raise ClientError(400, "Identificador inválido.")


def period(value):
    if not isinstance(value, str) or not re.fullmatch(r"20\d\d-(0[1-9]|1[0-2])", value):
        raise ClientError(400, "Selecciona un mes válido.")
    return value
