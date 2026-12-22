#!/usr/bin/env bash
set -euo pipefail

# SkillHive Vultr Cloud Compute Bootstrap Script (Ubuntu 24.04 LTS)
# Tuned for a 1 vCPU / 2 GB RAM Vultr Cloud Compute (Regular Performance) instance.

echo "[1/5] Provisioning 2 GB swapfile (prevents OOM during Docker image builds on 2 GB RAM)..."
if ! sudo swapon --show | grep -q '/swapfile'; then
  sudo fallocate -l 2G /swapfile || sudo dd if=/dev/zero of=/swapfile bs=1M count=2048
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  if ! grep -q '/swapfile' /etc/fstab; then
    echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab > /dev/null
  fi
  echo "2 GB swapfile enabled."
else
  echo "Swapfile already active."
fi

echo "[2/5] Installing Docker Engine & Compose plugin..."
sudo apt-get update -y
sudo apt-get install -y ca-certificates curl git ufw
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc

echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt-get update -y
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

echo "[3/5] Configuring UFW host firewall (SSH 22, HTTP 80, HTTPS 443)..."
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw --force enable

echo "[4/5] Checking .env configuration..."
if [ ! -f .env ]; then
  echo "Create .env from .env.example first:"
  echo "  cp .env.example .env"
  echo "  nano .env"
  echo "Required production settings in .env:"
  echo "  - Strong non-default JWT_ACCESS_SECRET and JWT_REFRESH_SECRET"
  echo "  - Strong POSTGRES_PASSWORD"
  echo "  - DOMAIN=<your-domain.com> (or DOMAIN=:80 for IP-only HTTP)"
  echo "  - COOKIE_SECURE=true (if using HTTPS domain) or false (if using IP-only HTTP)"
  exit 0
fi

echo "[5/5] Building and starting SkillHive containers..."
sudo docker compose up -d --build
echo "SkillHive containers started. Verify health with: curl -fsS http://localhost:3001/health"
