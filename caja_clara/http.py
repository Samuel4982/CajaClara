import ipaddress
import json
import logging
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlsplit

from .admin import admin_request
from .auth import current_user, login
from .config import BASE, BODY_LIMIT, ORIGIN, SECURE
from .receipts import fetch_data, mutate
from .security import check_rate
from .storage import db
from .validation import ClientError
from .web_assets import STATIC, static_response


log = logging.getLogger("caja-clara")


class Handler(BaseHTTPRequestHandler):
    server_version = "CajaClara"
    sys_version = ""

    def log_message(self, *_):
        pass

    def do_GET(self):
        self.handle_request("GET")

    def do_HEAD(self):
        self.handle_request("HEAD")

    def do_POST(self):
        self.handle_request("POST")

    def do_PATCH(self):
        self.handle_request("PATCH")

    def do_DELETE(self):
        self.handle_request("DELETE")

    def handle_request(self, method):
        try:
            self.connection.settimeout(15)
            url = urlsplit(self.path)
            path = url.path
            if not path.startswith(BASE):
                raise ClientError(404, "Página no encontrada.")
            route = path[len(BASE):]
            if method in ("GET", "HEAD") and route in STATIC:
                self.reply(200, *static_response(route))
                return
            if not route.startswith("api/"):
                raise ClientError(404, "Página no encontrada.")
            ip = self.client_address[0]
            if ip == "127.0.0.1" and SECURE:
                try:
                    ip = str(ipaddress.ip_address(self.headers.get("X-Caja-IP", ip)))
                except ValueError:
                    pass
            check_rate(("api", ip), 180, 60)
            if route.startswith("api/admin/"):
                return admin_request(self, method, route[len("api/admin/"):], url.query, ip)
            if method not in ("GET", "HEAD", "POST"):
                raise ClientError(405, "Método no permitido.")
            if method == "POST":
                if self.headers.get("Origin") != ORIGIN or self.headers.get("X-Caja-Request") != "1":
                    raise ClientError(403, "Solicitud no autorizada.")
                if self.headers.get_content_type() != "application/json":
                    raise ClientError(415, "Formato no admitido.")
            if method == "HEAD":
                raise ClientError(405, "Método no permitido.")
            if route == "api/login" and method == "POST":
                check_rate(("login", ip), 12, 900)
                return login(self, self.body(), ip)
            if route == "api/health" and method == "GET":
                with db() as conn:
                    conn.execute("SELECT 1 FROM users LIMIT 1").fetchone()
                return self.json(200, {"ok": True})
            user, token = current_user(self)
            if route != "api/session" and (method == "POST" or route == "api/dashboard"):
                if self.headers.get("X-Caja-User") != str(user["id"]):
                    raise ClientError(401, "La cuenta cambió. Vuelve a ingresar para continuar.")
            if method == "POST":
                check_rate(("write", user["id"]), 60, 60)
                return mutate(self, route, user, token)
            return fetch_data(self, route, user)
        except ClientError as exc:
            body = {"error": exc.message}
            if exc.code:
                body["code"] = exc.code
            self.json(exc.status, body, exc.headers)
        except (ConnectionError, TimeoutError):
            return
        except Exception:
            log.exception("Error durante la solicitud")
            self.json(500, {"error": "Caja Clara no pudo completar la solicitud. Intenta de nuevo."})

    def reply(self, status, body, mime, headers=None):
        headers = headers or {}
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; "
                         "img-src 'self' blob: data:; media-src 'self' blob:; manifest-src 'self'; "
                         "worker-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Permissions-Policy", "camera=(self), microphone=(), geolocation=()")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", headers.pop("Cache-Control", "private, no-store"))
        for name, value in headers.items():
            self.send_header(name, value)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def json(self, status, obj, headers=None):
        self.reply(status, json.dumps(obj, ensure_ascii=False).encode(), "application/json; charset=utf-8", headers)

    def body(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= BODY_LIMIT:
                raise ClientError(413, "La solicitud supera el tamaño permitido.")
            value = json.loads(self.rfile.read(length))
            if isinstance(value, dict):
                return value
        except (ValueError, RecursionError):
            pass
        raise ClientError(400, "La solicitud tiene datos inválidos.")
