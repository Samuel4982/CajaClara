import hashlib
import threading
import time
from collections import deque

from .validation import ClientError


RATE_LOCK = threading.Lock()
RATES = {}


def secret_hash(code, salt):
    return hashlib.scrypt(code.encode(), salt=bytes.fromhex(salt), n=16384, r=8, p=1).hex()


def check_rate(key, limit, window):
    moment = time.monotonic()
    with RATE_LOCK:
        if len(RATES) >= 20000:
            for inactive in [k for k, (last, _) in RATES.items() if moment - last > 900]:
                del RATES[inactive]
            if len(RATES) >= 20000 and key not in RATES:
                raise ClientError(429, "Muchas solicitudes. Intenta otra vez en un minuto.", {"Retry-After": "60"})
        _, events = RATES.setdefault(key, (moment, deque()))
        while events and moment - events[0] >= window:
            events.popleft()
        if len(events) >= limit:
            wait = max(1, int(window - (moment - events[0])) + 1)
            raise ClientError(429, "Muchas solicitudes. Espera antes de intentarlo de nuevo.", {"Retry-After": str(wait)})
        events.append(moment)
        RATES[key] = (moment, events)
