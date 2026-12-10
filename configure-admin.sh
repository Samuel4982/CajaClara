#!/bin/bash
set -euo pipefail
umask 077

install -d -m 0700 /etc/caja-clara
install -d -m 0755 /etc/systemd/system/caja-clara.service.d

python3 - <<'PY'
import hashlib
import re
import secrets
from pathlib import Path

directory = Path("/etc/caja-clara")
token_path = directory / "admin-token"
try:
    with token_path.open("x", encoding="ascii") as token_file:
        token_file.write(secrets.token_hex(32) + "\n")
except FileExistsError:
    pass
token_path.chmod(0o600)
token = token_path.read_text(encoding="ascii").strip()
if not re.fullmatch(r"[0-9a-f]{64}", token):
    raise SystemExit("La credencial administrativa existente no tiene un formato válido.")

pending = directory / "admin-token.sha256.next"
pending.write_text(hashlib.sha256(token.encode("ascii")).hexdigest() + "\n", encoding="ascii")
pending.chmod(0o600)
pending.replace(directory / "admin-token.sha256")
PY

cat > /etc/systemd/system/caja-clara.service.d/admin-credential.conf <<'EOF'
[Service]
LoadCredential=admin-token.sha256:/etc/caja-clara/admin-token.sha256
EOF
