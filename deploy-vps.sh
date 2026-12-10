#!/bin/bash
set -euo pipefail
cd -- "$(dirname -- "$0")"

service=caja-clara
site=$(readlink -f /etc/nginx/sites-enabled/notiseguros-domain)
service_dir=/opt/caja-clara
data_dir=/var/lib/caja-clara
snippet=/etc/nginx/snippets/caja-clara.conf
zones=/etc/nginx/conf.d/caja-clara-limits.conf
origin=https://www.notiseguros.com
base=/proyecto/uni/

if ! getent passwd "$service" >/dev/null; then
    useradd --system --user-group --home-dir "$data_dir" --shell /usr/sbin/nologin "$service"
fi
install -d -m 0755 "$service_dir" "$service_dir/caja_clara" "$service_dir/public" "$service_dir/public/js" "$service_dir/public/assets"
install -d -m 0700 -o "$service" -g "$service" "$data_dir"
install -m 0644 server.py "$service_dir/server.py"
install -m 0644 caja_clara/*.py "$service_dir/caja_clara/"
install -m 0644 public/*.html public/*.css public/*.js public/*.webmanifest "$service_dir/public/"
install -m 0644 public/js/*.js "$service_dir/public/js/"
install -m 0644 public/assets/*.png public/assets/*.webp "$service_dir/public/assets/"

cat > /etc/systemd/system/caja-clara.service <<'EOF'
[Unit]
Description=Caja Clara PWA
After=network.target

[Service]
Type=simple
User=caja-clara
Group=caja-clara
WorkingDirectory=/opt/caja-clara
Environment=CAJA_DATA=/var/lib/caja-clara
Environment=CAJA_ORIGIN=https://www.notiseguros.com
Environment=CAJA_BASE=/proyecto/uni/
Environment=CAJA_PORT=3174
Environment=PYTHONDONTWRITEBYTECODE=1
ExecStart=/usr/bin/python3 /opt/caja-clara/server.py
Restart=on-failure
RestartSec=2
UMask=0077
NoNewPrivileges=true
PrivateTmp=true
PrivateDevices=true
ProtectSystem=strict
ProtectHome=true
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
ReadWritePaths=/var/lib/caja-clara
RestrictAddressFamilies=AF_INET AF_UNIX
TasksMax=48
MemoryMax=256M

[Install]
WantedBy=multi-user.target
EOF

runuser -u "$service" -- env CAJA_DATA="$data_dir" python3 "$service_dir/server.py" provision
bash ./configure-admin.sh
systemctl daemon-reload
systemctl enable "$service"
systemctl restart "$service"
curl -fsS --retry 8 --retry-all-errors --retry-delay 1 "http://127.0.0.1:3174${base}api/health"

scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
# Solo los proxies de Cloudflare pueden indicar la IP del visitante.
curl -fsS --max-time 20 https://www.cloudflare.com/ips-v4 -o "$scratch/v4"
curl -fsS --max-time 20 https://www.cloudflare.com/ips-v6 -o "$scratch/v6"
python3 - "$scratch" <<'PY' > "$scratch/networks"
import ipaddress, pathlib, sys
directory = pathlib.Path(sys.argv[1])
for version in (4, 6):
    networks = [ipaddress.ip_network(line) for line in (directory / f"v{version}").read_text().splitlines() if line.strip()]
    if len(networks) < 5 or any(network.version != version or not network.is_global for network in networks):
        raise SystemExit("Lista inválida de redes del proxy")
    for network in networks:
        print(f"    set_real_ip_from {network};")
PY

cat > "$scratch/zones" <<'EOF'
limit_req_zone $binary_remote_addr zone=caja_clara_ip:10m rate=12r/s;
limit_conn_zone $binary_remote_addr zone=caja_clara_conn:5m;
limit_conn_zone $server_name zone=caja_clara_service:1m;
EOF
{
    printf 'location = %s { return 308 %s; }\n' "${base%/}" "$base"
    printf 'location ^~ %s {\n' "$base"
    cat "$scratch/networks"
    cat <<'EOF'
    real_ip_header CF-Connecting-IP;
    limit_req zone=caja_clara_ip burst=36 nodelay;
    limit_req_status 429;
    limit_conn caja_clara_conn 12;
    limit_conn caja_clara_service 28;
    limit_conn_status 429;
    client_max_body_size 2010000;
    client_body_timeout 15s;
    proxy_read_timeout 23s;
    proxy_set_header Host $host;
    proxy_set_header X-Caja-IP $remote_addr;
    proxy_set_header X-Forwarded-Proto https;
    proxy_pass http://127.0.0.1:3174;
}
EOF
} > "$scratch/snippet"

cp -a -- "$site" "$scratch/site"
for config in "$snippet" "$zones"; do
    if [[ -e "$config" ]]; then cp -a -- "$config" "$scratch/$(basename "$config").previous"; fi
done
rollback() {
    cp -a -- "$scratch/site" "$site"
    for config in "$snippet" "$zones"; do
        local old="$scratch/$(basename "$config").previous"
        if [[ -e "$old" ]]; then cp -a -- "$old" "$config"; else rm -f -- "$config"; fi
    done
}
trap 'rollback' ERR
install -m 0644 "$scratch/zones" "$zones"
install -m 0644 "$scratch/snippet" "$snippet"
python3 - "$site" "$snippet" <<'PY'
import pathlib, sys
path, snippet = pathlib.Path(sys.argv[1]), sys.argv[2]
config = path.read_text()
include = f"    include {snippet};\n"
if include not in config:
    marker = "    root /var/www/notiseguros;\n"
    if config.count(marker) != 1:
        raise SystemExit("No se encontró un único bloque para www.notiseguros.com")
    path.write_text(config.replace(marker, marker + include, 1))
PY
nginx -t
systemctl reload nginx
trap - ERR
curl -fsS --retry 6 --retry-all-errors --retry-delay 1 --resolve www.notiseguros.com:443:127.0.0.1 "$origin${base}api/health"
printf '\n'
