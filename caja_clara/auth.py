import hashlib
import hmac
import re
import secrets
import threading
import time
from http import cookies

from .config import BASE, SECURE, SESSION_AGE
from .security import check_rate, secret_hash
from .storage import db
from .validation import ClientError


LOGIN_SLOTS = threading.BoundedSemaphore(4)


def cookie(token, age):
    return f"caja_session={token}; Path={BASE}; Max-Age={age}; HttpOnly; SameSite=Strict" + ("; Secure" if SECURE else "")

def current_user(http):
    jar = cookies.SimpleCookie()
    try:
        jar.load(http.headers.get("Cookie", ""))
    except cookies.CookieError:
        pass
    if "caja_session" in jar and re.fullmatch(r"[\w-]{43}", jar["caja_session"].value):
        token = hashlib.sha256(jar["caja_session"].value.encode()).hexdigest()
        with db() as conn:
            row = conn.execute("SELECT u.id,u.name,u.role,u.business FROM users u JOIN sessions s "
                               "ON s.user=u.id WHERE s.token=? AND s.expires>?", (token, time.time())).fetchone()
        if row:
            return dict(row), token
    raise ClientError(401, "Ingresa para continuar.")

def login(http, data, ip):
    phone, code = data.get("phone"), data.get("code")
    if not isinstance(phone, str) or not re.fullmatch(r"9\d{8}", phone) or not isinstance(code, str) or not re.fullmatch(r"\d{10}", code):
        raise ClientError(400, "Escribe el celular de 9 dígitos y el código de acceso de 10 dígitos.")
    check_rate(("login-peer", ip, phone), 6, 900)
    check_rate(("login-account", phone), 20, 900)
    if not LOGIN_SLOTS.acquire(blocking=False):
        raise ClientError(429, "Hay varios accesos en curso. Intenta otra vez en unos segundos.", {"Retry-After": "5"})
    try:
        with db() as conn:
            row = conn.execute("SELECT * FROM users WHERE phone=?", (phone,)).fetchone()
        candidate = secret_hash(code, row["salt"] if row else "0" * 32)
        if not row or not hmac.compare_digest(candidate, row["secret"]):
            raise ClientError(401, "Revisa el número de celular y el código de acceso.")
        token = secrets.token_urlsafe(32)
        with db() as conn:
            conn.execute("DELETE FROM sessions WHERE expires<?", (time.time(),))
            registered = conn.execute("INSERT INTO sessions SELECT ?,id,? FROM users WHERE id=? AND phone=? AND secret=?",
                                      (hashlib.sha256(token.encode()).hexdigest(), int(time.time()) + SESSION_AGE,
                                       row["id"], row["phone"], row["secret"])).rowcount
            if not registered:
                raise ClientError(401, "Las credenciales cambiaron. Ingresa el número y el código vigentes.")
    finally:
        LOGIN_SLOTS.release()
    data = {key: row[key] for key in ("id", "name", "role", "business")}
    http.json(200, {"user": data}, {"Set-Cookie": cookie(token, SESSION_AGE)})
