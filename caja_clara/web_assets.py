import hashlib
import mimetypes

from .config import PUBLIC


STATIC = {"": "index.html", "app.js": "app.js", "app.css": "app.css",
          "sw.js": "sw.js", "manifest.webmanifest": "manifest.webmanifest"}
IMAGES = {name: f"assets/{name}" for name in
          ("icon.webp", "icon-192.png", "icon-512.png", "login-mascot.webp")}
MODULES = {f"js/{path.name}": f"js/{path.name}" for path in sorted((PUBLIC / "js").glob("*.js"))}
VERSIONED = ("app.js", "app.css", *IMAGES, *MODULES)
STATIC.update(IMAGES)
STATIC.update(MODULES)
PUBLIC_ASSETS = {asset: (PUBLIC / asset).read_bytes() for asset in STATIC.values()}
shell_digest = hashlib.sha256()
for name, contents in PUBLIC_ASSETS.items():
    shell_digest.update(name.encode())
    shell_digest.update(hashlib.sha256(contents).digest())
RELEASE = shell_digest.hexdigest()[:16]
STATIC.update({f"assets/{RELEASE}/{asset}": STATIC[asset] for asset in VERSIONED})
STATIC[f"sw-{RELEASE}.js"] = "sw.js"


def static_response(route):
    filename = STATIC[route]
    extension = filename.rsplit(".", 1)[-1]
    mime = {"js": "text/javascript", "webmanifest": "application/manifest+json", "webp": "image/webp"}.get(
        extension) or mimetypes.guess_type(filename)[0]
    body = PUBLIC_ASSETS[filename]
    if filename in ("index.html", "sw.js", "manifest.webmanifest"):
        body = body.replace(b"{{release}}", RELEASE.encode())
    if filename == "sw.js":
        body = body.replace(b"{{versioned_assets}}", " ".join(VERSIONED).encode())
    if route.startswith("assets/"):
        headers = {"Cache-Control": "public, max-age=31536000, immutable"}
    else:
        headers = {"Cache-Control": "private, no-store", "Cloudflare-CDN-Cache-Control": "no-store"}
    return body, mime, headers
