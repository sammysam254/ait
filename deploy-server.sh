#!/usr/bin/env bash
set -e

echo "============================================================"
echo "  VERTEX SAAS - ONE-STEP SERVER SETUP & AUTO-CLUSTER"
echo "============================================================"

# 1. Install Git, Curl, Python3 & Docker if missing
if ! command -v git >/dev/null 2>&1 || ! command -v python3 >/dev/null 2>&1; then
  echo "[*] Installing git, curl, python3..."
  sudo apt-get update -y && sudo apt-get install -y git curl python3
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "[*] Installing Docker Engine + Compose plugin..."
  curl -fsSL https://get.docker.com | sudo sh
  sudo systemctl enable --now docker || true
fi

# 2. Clone or update repository
if [ -d "$HOME/ait/.git" ]; then
  echo "[*] Updating existing ~/ait repository..."
  cd "$HOME/ait" && git pull origin main
else
  echo "[*] Cloning repository into ~/ait..."
  git clone https://github.com/sammysam254/ait.git "$HOME/ait"
  cd "$HOME/ait"
fi

# 3. Ensure backend/.env exists
cd "$HOME/ait/backend"
mkdir -p data
if [ ! -f .env ]; then
  cat > .env <<EOF
PORT=5000
NODE_ENV=production
BACKEND_URL=${BACKEND_URL:-https://api.vertext.online}
FRONTEND_URL=${FRONTEND_URL:-https://vertext.online}
CLOUDFLARE_API_TOKEN=${CLOUDFLARE_API_TOKEN:-}
CLOUDFLARE_ACCOUNT_ID=${CLOUDFLARE_ACCOUNT_ID:-213c27cb095ce0e114e3d5f3d3782b5d}
CLOUDFLARE_ZONE_ID=${CLOUDFLARE_ZONE_ID:-5d3a39b1eb5a0d3acab00c279777a63e}
CLOUDFLARE_DOMAIN=${CLOUDFLARE_DOMAIN:-vertext.online}
EOF
  echo "[*] Created backend/.env"
elif [ -n "$CLOUDFLARE_API_TOKEN" ] && ! grep -q "^CLOUDFLARE_API_TOKEN=" .env; then
  echo "CLOUDFLARE_API_TOKEN=${CLOUDFLARE_API_TOKEN}" >> .env
  echo "[*] Appended CLOUDFLARE_API_TOKEN to backend/.env"
fi

# Load token from .env if not passed in env
if [ -z "$CLOUDFLARE_API_TOKEN" ] && [ -f .env ]; then
  CLOUDFLARE_API_TOKEN=$(grep "^CLOUDFLARE_API_TOKEN=" .env | cut -d= -f2- | tr -d '\r"')
fi
CF_ZONE_ID=${CLOUDFLARE_ZONE_ID:-5d3a39b1eb5a0d3acab00c279777a63e}
CF_DOMAIN=${CLOUDFLARE_DOMAIN:-vertext.online}

# 4. Open firewall ports if UFW is active
if command -v ufw >/dev/null 2>&1 && sudo ufw status | grep -q "Status: active"; then
  sudo ufw allow 80/tcp || true
  sudo ufw allow 443/tcp || true
  sudo ufw allow 5000/tcp || true
fi

# 5. Build and start Docker container
echo "[*] Building and starting Vertex SaaS backend..."
sudo docker compose build
sudo docker compose up -d

sleep 3
PUBLIC_IP=$(curl -fsS https://api.ipify.org || curl -fsS https://ifconfig.me || echo "")
ASSIGNED_HOST=""

# 6. Auto-register in Cloudflare DNS + pool.vertext.online TXT registry
if [ -n "$CLOUDFLARE_API_TOKEN" ] && [ -n "$PUBLIC_IP" ]; then
  echo "[*] Auto-registering server IP (${PUBLIC_IP}) in Cloudflare cluster pool..."
  ASSIGNED_HOST=$(CF_TOKEN="$CLOUDFLARE_API_TOKEN" CF_ZONE="$CF_ZONE_ID" CF_DOM="$CF_DOMAIN" PUB_IP="$PUBLIC_IP" python3 - <<'PY'
import json, os, urllib.request

token = os.environ["CF_TOKEN"]
zone = os.environ["CF_ZONE"]
domain = os.environ["CF_DOM"]
ip = os.environ["PUB_IP"]
base = f"https://api.cloudflare.com/client/v4/zones/{zone}/dns_records"

def cf(method, url, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
    })
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.loads(r.read().decode())

recs = cf("GET", f"{base}?per_page=100").get("result", [])
api_recs = {r["name"]: r for r in recs if r["type"] == "A" and r["name"].startswith("api") and r["name"].endswith(f".{domain}")}

# Reuse existing slot if IP already registered, else pick api, api2, api3...
assigned = None
for name, r in api_recs.items():
    if r.get("content") == ip and not name.startswith("api-streams."):
        assigned = name
        break

if not assigned:
    candidates = [f"api.{domain}"] + [f"api{i}.{domain}" for i in range(2, 31)]
    for cand in candidates:
        if cand not in api_recs:
            res = cf("POST", base, {
                "type": "A",
                "name": cand,
                "content": ip,
                "ttl": 1,
                "proxied": True,
            })
            if res.get("success"):
                assigned = cand
                api_recs[cand] = res["result"]
                break

# Update pool.<domain> TXT record so all frontends & agents auto-discover all servers
pool_urls = []
for cand in [f"api.{domain}"] + [f"api{i}.{domain}" for i in range(2, 31)]:
    if cand in api_recs:
        pool_urls.append(f"https://{cand}")

if pool_urls:
    pool_name = f"pool.{domain}"
    pool_val = ",".join(pool_urls)
    existing_txt = [r for r in recs if r["type"] == "TXT" and r["name"] == pool_name]
    if existing_txt:
        cf("PUT", f"{base}/{existing_txt[0]['id']}", {
            "type": "TXT",
            "name": pool_name,
            "content": pool_val,
            "ttl": 60,
        })
    else:
        cf("POST", base, {
            "type": "TXT",
            "name": pool_name,
            "content": pool_val,
            "ttl": 60,
        })

print(assigned or "")
PY
  )
fi

echo ""
echo "============================================================"
curl -s http://localhost:5000/health && echo ""
echo "  SERVER READY! Public IP : ${PUBLIC_IP:-UNKNOWN}"
if [ -n "$ASSIGNED_HOST" ]; then
  echo "  Cloudflare Hostname     : https://${ASSIGNED_HOST}"
  echo "  Auto-Failover Pool      : Updated pool.${CF_DOMAIN} (live for all clients & agents)"
fi
echo "============================================================"
