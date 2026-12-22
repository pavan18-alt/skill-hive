# SkillHive Vultr Deployment Checklist

Use this step-by-step checklist alongside [`deploy/VULTR_DEPLOYMENT.md`](./VULTR_DEPLOYMENT.md) to go from zero to a live Vultr deployment without missing a single step.

---

## Phase 1: Local Pre-Flight (On Your Laptop)

- [ ] **1. Run local checks** inside `c:\Users\prem\Desktop\project\skillhive`:
  ```powershell
  npm run typecheck
  npm run lint
  npm run build
  npm test
  ```
- [ ] **2. Push your code to GitHub** (or prepare `skillhive-bundle.tar.gz` for `scp` per Step 4 of `VULTR_DEPLOYMENT.md`).
- [ ] **3. Generate an SSH key** if you don't have one (`ssh-keygen -t ed25519 -C "skillhive-vultr"`) and copy the output of `cat ~/.ssh/id_ed25519.pub`.

---

## Phase 2: Vultr Portal Setup (`https://my.vultr.com/`)

- [ ] **4. Add your SSH public key** under **Account → SSH Keys → Add SSH Key** (`My Laptop Key`).
- [ ] **5. Create Firewall Group `skillhive-web-firewall`** under **Products → Network → Firewall**:
  - [ ] Inbound TCP `22` (SSH) — Source: `My IP` (or `Anywhere`)
  - [ ] Inbound TCP `80` (HTTP) — Source: `Anywhere` (`0.0.0.0/0`)
  - [ ] Inbound TCP `443` (HTTPS) — Source: `Anywhere` (`0.0.0.0/0`)
- [ ] **6. Deploy Cloud Compute Instance** under **Products → Compute → Deploy Server (`+`)**:
  - [ ] **Type**: `Cloud Compute - Shared CPU` → `Regular Performance`
  - [ ] **Location**: `Bangalore (blr)` (fastest from India) or `New Jersey (ewr)` / `Frankfurt (fra)`
  - [ ] **Image**: `Ubuntu 24.04 LTS x64`
  - [ ] **Plan**: `55 GB SSD — 1 vCPU, 2 GB RAM` (**\$10/month** / **\$0.015/hr**)
  - [ ] **Firewall Group**: `skillhive-web-firewall`
  - [ ] **SSH Key**: Select `My Laptop Key`
  - [ ] **Hostname / Label**: `skillhive-prod`
- [ ] **7. Copy the Server IPv4 Address** once status turns **Running**.

---

## Phase 3: Server Bootstrap & `.env` Configuration

- [ ] **8. SSH into the server**: `ssh root@<YOUR_SERVER_IP>`
- [ ] **9. Create non-root `deploy` user** and clone the repository to `~/skillhive` (Step 4 of `VULTR_DEPLOYMENT.md`).
- [ ] **10. Create `.env` from `.env.example`** and set production secrets:
  - [ ] `NODE_ENV=production`
  - [ ] `JWT_ACCESS_SECRET` set to a 96-character random hex string (`openssl rand -hex 48`)
  - [ ] `JWT_REFRESH_SECRET` set to a different 96-character random hex string (`openssl rand -hex 48`)
  - [ ] `POSTGRES_PASSWORD` set to a random password (`openssl rand -hex 24`)
  - [ ] **Choose your access mode**:
    - [ ] **Option 1 (With Domain + Auto-HTTPS)**: DNS `A` record points to `<YOUR_SERVER_IP>`, `DOMAIN=skillhive.yourdomain.com`, `APP_URL=https://skillhive.yourdomain.com`, `CORS_ORIGINS=https://skillhive.yourdomain.com`, `COOKIE_SECURE=true`
    - [ ] **Option 2 (IP-Only HTTP, No Domain Needed)**: `DOMAIN=:80`, `APP_URL=http://<YOUR_SERVER_IP>`, `CORS_ORIGINS=http://<YOUR_SERVER_IP>`, `COOKIE_SECURE=false`
  - [ ] *(Optional)* Add `AI_PROVIDER=vultr` and `AI_API_KEY=<key>` if using Vultr Serverless Inference.
- [ ] **11. Run the setup & launch script**:
  ```bash
  cd ~/skillhive
  chmod +x deploy/vultr-setup.sh
  ./deploy/vultr-setup.sh
  ```

---

## Phase 4: Live Verification

- [ ] **12. Check container status**: `sudo docker compose ps` shows `skillhive-db-1 (healthy)`, `skillhive-app-1 (healthy)`, and `skillhive-caddy-1 (Up)`.
- [ ] **13. Check `/health`**: `curl -fsS http://127.0.0.1:3001/health` returns `{"status":"ok",...}`.
- [ ] **14. Open the live URL in your browser** (`http://<YOUR_SERVER_IP>` or `https://skillhive.yourdomain.com`):
  - [ ] Landing page loads with live member & sub-skill metrics.
  - [ ] 1-Click `[DEMO]` login (`Alex Rivera`) logs in and displays the persistent `[DEMO]` banner.
  - [ ] Complementary matches load with `% Match` and `"Why you click"` explanation.
  - [ ] Micro-Community chat shows `Live WS` badge and sends a real-time message.
  - [ ] Creating a fresh account (`Create account` tab) and selecting skills works.
- [ ] **15. Paste your live URL into `README.md`** (`Live Deployment URL`).

---

## Phase 5: Post-Hackathon Teardown (Stop Billing)

- [ ] **16. Optional backup**: Run `sudo docker compose exec -T db pg_dump -U skillhive -d skillhive > ~/skillhive-final.sql` and download via `scp`.
- [ ] **17. Destroy the server** in [Vultr Customer Portal](https://my.vultr.com/) → **Products → Compute → `...` → Destroy Server** so hourly billing stops.
