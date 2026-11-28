#!/usr/bin/env bash
set -e

echo "============================================================"
echo "  VERTEX SAAS - ONE-STEP SERVER SETUP & DEPLOYMENT"
echo "============================================================"

# 1. Install Git & Docker if missing
if ! command -v git >/dev/null 2>&1; then
  echo "[*] Installing git & curl..."
  sudo apt-get update -y && sudo apt-get install -y git curl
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

# 6. Verify health endpoint
sleep 3
echo ""
echo "============================================================"
curl -s http://localhost:5000/health && echo ""
PUBLIC_IP=$(curl -s https://api.ipify.org || echo "UNKNOWN")
echo "  SERVER READY! Public IP: ${PUBLIC_IP}"
echo "  Point Cloudflare A record (Proxied) -> ${PUBLIC_IP}"
echo "============================================================"
