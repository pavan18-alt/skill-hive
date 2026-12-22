# Beginner-Proof Guide: Deploying SkillHive on Vultr

> **Important Note on Verification Scope:** This guide is written from verified current Vultr documentation (links cited at each step) and the actual `docker-compose.yml`, `deploy/Caddyfile`, `deploy/vultr-setup.sh`, and `.env.example` files in this repository. It has **not** been executed on a live cloud server from this local environment because Docker and live Vultr credentials are not present on this machine. Every command below includes the expected output and a fallback if something differs.

---

## 1. Plain-English Overview: What You Are Creating & Why

Think of deploying SkillHive like moving your project from your laptop onto a dedicated computer in a data center that stays switched on 24/7 with a public street address (an **IPv4 address**):

1. **One Vultr Cloud Compute Server (Ubuntu 24.04 LTS, 2 GB RAM — \$10/month)**:
   - A small Linux virtual machine that runs three lightweight containers via **Docker Compose**:
     - **`caddy` (Front Door / Traffic Cop)**: Listens on ports `80` (HTTP) and `443` (HTTPS). If you have a domain name, Caddy automatically fetches a free Let's Encrypt HTTPS certificate; if you don't have a domain name yet, Caddy serves your app directly over your server's IP address (`http://<YOUR_SERVER_IP>`).
     - **`app` (SkillHive Node.js + React Server)**: Serves the built React frontend, REST API (`/api/*`), and live WebSocket chat (`/ws`) on internal port `3001`.
     - **`db` (PostgreSQL 16 Database)**: Stores users, the skill taxonomy, AI match cache, micro-communities, chat messages, resources, endorsements, and co-founder projects on a persistent Docker disk volume (`pgdata`).
2. **Optional Add-On: Vultr Serverless Inference (Pay-per-token, pennies per demo)**:
   - Gives you an OpenAI-compatible API key (`https://api.vultrinference.com/v1`) so SkillHive's AI matcher can use an open-weights LLM (like Llama 3.3 70B) to rerank peers and write custom *"Why you two match"* explanations. If you skip this, SkillHive's built-in deterministic complementarity scorer works 100% offline at \$0 cost.

### What You Need Before Starting
- A **Vultr account** ([https://my.vultr.com/](https://my.vultr.com/)) with a payment method or hackathon promotional credit added.
- Your **Git repository URL** (e.g., on GitHub) containing this project, OR a terminal (`scp`) to copy the folder.
- **Optional**: A domain or subdomain (e.g. `skillhive.yourdomain.com`). **You do NOT need a domain to deploy**—Option 2 in Step 5 lets you deploy using just the server's IPv4 address.

---

## 2. Step 1 — Create Your Vultr Account & Generate an SSH Key

An **SSH key** is a cryptographic passkey stored on your laptop so you can log into your cloud server securely without typing passwords.

### On Windows (PowerShell) or macOS / Linux (Terminal)
1. Open **PowerShell** (Windows) or **Terminal** (macOS/Linux) on your own computer and check if you already have an Ed25519 SSH key:
   ```powershell
   ls ~/.ssh/id_ed25519.pub
   ```
2. If it says *"Cannot find path"* or *"No such file or directory"*, generate a new key pair now (press `Enter` three times to accept defaults):
   ```powershell
   ssh-keygen -t ed25519 -C "skillhive-vultr"
   ```
   **Expected Output:**
   ```text
   Generating public/private ed25519 key pair.
   Your identification has been saved in C:\Users\<you>\.ssh\id_ed25519
   Your public key has been saved in C:\Users\<you>\.ssh\id_ed25519.pub
   ```
3. Print your **public key** and copy the entire line (starting with `ssh-ed25519 ...`):
   ```powershell
   cat ~/.ssh/id_ed25519.pub
   ```
4. Add this key to the Vultr Customer Portal:
   - Open [https://my.vultr.com/](https://my.vultr.com/)
   - In the left sidebar, click **Account** → **SSH Keys** (or **Products** → **Orchestration** → **SSH Keys**) → click **Add SSH Key**.
   - **Name**: `My Laptop Key`
   - **SSH Key**: Paste the `ssh-ed25519 ...` string you copied → click **Add SSH Key**.

---

## 3. Step 2 — Create a Vultr Firewall Group (Ports 22, 80, 443 Only)

Before launching the server, create a cloud firewall so only SSH (`22`) and web traffic (`80`, `443`) can reach your server. Internal ports (`3001` for Node.js and `5432` for PostgreSQL) stay completely invisible to the public internet.

- **Official Docs**: [Create a Firewall Group](https://docs.vultr.com/products/network/firewall-groups/provisioning) & [Manage Firewall Rules](https://docs.vultr.com/products/network/firewall-groups/management/rules)

1. In the [Vultr Customer Portal](https://my.vultr.com/), click **Products** → **Network** → **Firewall** in the left menu.
2. Click **Add Firewall Group**.
3. Enter Description: `skillhive-web-firewall` and click **Add Firewall Group**.
4. Under **Inbound IPv4 Rules**, add these **3 rules** (click the **`+`** button on the right side of each row to save it!):

   | Action | Protocol | Port | Source | Notes |
   |---|---|---|---|---|
   | `ACCEPT` | `SSH` (TCP) | `22` | `My IP` (or `Anywhere` `0.0.0.0/0` if your home/mobile ISP changes your IP frequently) | Lets you SSH into the server |
   | `ACCEPT` | `HTTP` (TCP) | `80` | `Anywhere` (`0.0.0.0/0`) | Public HTTP & Let's Encrypt certificate challenge |
   | `ACCEPT` | `HTTPS` (TCP) | `443` | `Anywhere` (`0.0.0.0/0`) | Public HTTPS & secure WebSockets (`wss://`) |

5. If you plan to enable IPv6, repeat the `HTTP` (`80`) and `HTTPS` (`443`) rules under the **Inbound IPv6 Rules** tab.

---

## 4. Step 3 — Deploy a Vultr Cloud Compute Server (Ubuntu 24.04 LTS, 2 GB RAM)

- **Official Docs**: [Provision a Cloud Compute Instance](https://docs.vultr.com/products/compute/instances/cloud-compute/provisioning) & [Vultr Pricing](https://www.vultr.com/pricing/)

1. In the [Vultr Customer Portal](https://my.vultr.com/), click **Products** → **Compute** → click the blue **Deploy Server (`+`)** button in the top right.
2. **Choose Type**: Select **Cloud Compute - Shared CPU**.
3. **CPU & Storage Technology**: Select **Regular Performance** (the most cost-effective SSD tier).
4. **Choose Location (Region)**:
   - **If you are in Bengaluru / India**: Select **Bangalore (`blr`)** (or **Mumbai (`bom`)**). Your SSH terminal and browser clicks from India will feel instant (~15 ms latency), and international hackathon judges in the US/EU can still browse the web app smoothly (~180–230 ms).
   - **If your hackathon judges are exclusively in North America or Europe**: Select **New Jersey (`ewr`)**, **Chicago (`ord`)**, or **Frankfurt (`fra`)**.
5. **Choose Image (Operating System)**:
   - Click the **OS** tab → select **Ubuntu** → select **24.04 LTS x64**.
6. **Choose Plan (Server Size)**:
   - Select **55 GB SSD — 1 vCPU, 2 GB RAM, 2.00 TB Bandwidth** (**\$10.00/month** or **\$0.015/hour**).
   - *Why 2 GB RAM?* Running PostgreSQL 16 + building the TypeScript/React Docker image inside 1 GB RAM can run out of memory during `npm run build`. Our `2 GB RAM` plan (plus the 2 GB swap file created automatically by `deploy/vultr-setup.sh`) ensures smooth, crash-free builds.
7. **Additional Features**:
   - **Uncheck** *Auto Backups* (saves \$2/month; Step 8 shows how to back up Postgres for free).
   - Leave *IPv6* checked (free).
8. **Firewall Group**:
   - From the dropdown, select `skillhive-web-firewall` (created in Step 2).
   - *(If you don't see the dropdown during creation, you can link it right after creation via **Products → Network → Firewall → `skillhive-web-firewall` → Linked Instances → `+`** per [Link a Firewall Group](https://docs.vultr.com/products/network/firewall-groups/management/link)).*
9. **SSH Keys**:
   - Click your `My Laptop Key` checkbox so it is highlighted.
10. **Server Hostname & Label**:
    - Enter `skillhive-prod`.
11. Click **Deploy Now** at the bottom.
12. Wait ~60–90 seconds until the status changes from *Installing* to **Running**. Click on `skillhive-prod` and copy its **IP Address** (for example, `203.0.113.10`).

---

## 5. Step 4 — SSH In & Prepare the Server (Swap, Non-Root User, Docker)

1. From **PowerShell** (Windows) or **Terminal** (macOS/Linux) on your laptop, connect to your new server using the IP address you copied:
   ```powershell
   ssh root@<YOUR_SERVER_IP>
   ```
   - Type `yes` when asked *"Are you sure you want to continue connecting (yes/no/[fingerprint])?"* and press `Enter`.
   - *(Fallback: If your SSH key wasn't selected during server creation, copy the root password from the Vultr Server Overview page and paste it when prompted—note that Linux does not show stars `*` while typing passwords).*

   **Expected Output:**
   ```text
   Welcome to Ubuntu 24.04 LTS (GNU/Linux ... x86_64)
   root@skillhive-prod:~#
   ```

2. **Create a non-root `deploy` user with `sudo` and copy your SSH key** (so you don't run day-to-day commands as `root`):
   ```bash
   adduser --disabled-password --gecos "" deploy
   usermod -aG sudo deploy
   echo "deploy ALL=(ALL) NOPASSWD:ALL" > /etc/sudoers.d/deploy
   chmod 0440 /etc/sudoers.d/deploy
   mkdir -p /home/deploy/.ssh
   cp /root/.ssh/authorized_keys /home/deploy/.ssh/authorized_keys
   chown -R deploy:deploy /home/deploy/.ssh
   chmod 700 /home/deploy/.ssh
   chmod 600 /home/deploy/.ssh/authorized_keys
   ```

3. **Switch to the `deploy` user and download the SkillHive code**:
   ```bash
   su - deploy
   git clone <YOUR_GITHUB_REPO_URL> ~/skillhive
   cd ~/skillhive
   ```
   - **Alternative if your code is only on your laptop (not pushed to GitHub yet)**:
     Open a **second** PowerShell window on your Windows laptop and copy the files over SSH (excluding `node_modules`, `.git`, and `data`):
     ```powershell
     cd C:\Users\prem\Desktop\project\skillhive
     tar --exclude="node_modules" --exclude=".git" --exclude="data" --exclude="dist" --exclude="dist-server" -czf skillhive-bundle.tar.gz .
     scp skillhive-bundle.tar.gz deploy@<YOUR_SERVER_IP>:~/
     Remove-Item skillhive-bundle.tar.gz
     ```
     Then back inside your **Vultr SSH session** (`deploy@skillhive-prod`):
     ```bash
     mkdir -p ~/skillhive && tar -xzf ~/skillhive-bundle.tar.gz -C ~/skillhive && rm ~/skillhive-bundle.tar.gz
     cd ~/skillhive
     ```

---

## 6. Step 5 — Choose Option 1 (Domain + HTTPS) OR Option 2 (IP-Only HTTP) & Create `.env`

SkillHive supports **both** deployment modes out of the box via `deploy/Caddyfile` (`{$DOMAIN::80}`):

### Option 1: You Have a Domain or Subdomain (Automatic Let's Encrypt HTTPS)
1. Log into your domain registrar / DNS provider (Cloudflare, Namecheap, GoDaddy, Route53, etc.).
2. Add an **`A` record**:
   - **Name / Host**: `skillhive` (for `skillhive.yourdomain.com`) or `@` (for `yourdomain.com`)
   - **Value / Points to**: `<YOUR_SERVER_IP>`
   - **TTL**: `Auto` or `300` seconds
   - *(If using Cloudflare, set the orange cloud to **DNS Only / Grey Cloud** initially so Caddy can verify Let's Encrypt TLS directly).*
3. Verify DNS propagation from your Vultr SSH session:
   ```bash
   dig +short skillhive.yourdomain.com
   ```
   **Expected Output:** `<YOUR_SERVER_IP>`
4. Use these settings when creating `.env` below:
   - `DOMAIN=skillhive.yourdomain.com`
   - `APP_URL=https://skillhive.yourdomain.com`
   - `CORS_ORIGINS=https://skillhive.yourdomain.com`
   - `COOKIE_SECURE=true`

### Option 2: You Do NOT Have a Domain (IP-Only HTTP Mode — Fastest for Hackathons)
If you just want judges to visit `http://<YOUR_SERVER_IP>` immediately without buying or configuring a domain:
1. Use these settings when creating `.env` below:
   - `DOMAIN=:80`
   - `APP_URL=http://<YOUR_SERVER_IP>`
   - `CORS_ORIGINS=http://<YOUR_SERVER_IP>`
   - `COOKIE_SECURE=false` *(Must be `false` on plain `http://` so browsers store the `httpOnly` refresh cookie!)*

### Generate Your `.env` File on the Server (Copy-Paste Block)
Run this inside `~/skillhive` on your Vultr server to generate cryptographically random secrets for `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `POSTGRES_PASSWORD`:

```bash
cd ~/skillhive
cp .env.example .env

# Generate unique random secrets automatically
ACCESS_SEC=$(openssl rand -hex 48)
REFRESH_SEC=$(openssl rand -hex 48)
DB_PASS=$(openssl rand -hex 24)
PUBLIC_IP=$(curl -4 -fsS https://icanhazip.com | tr -d '\n')

sed -i "s|^NODE_ENV=.*|NODE_ENV=production|" .env
sed -i "s|^JWT_ACCESS_SECRET=.*|JWT_ACCESS_SECRET=${ACCESS_SEC}|" .env
sed -i "s|^JWT_REFRESH_SECRET=.*|JWT_REFRESH_SECRET=${REFRESH_SEC}|" .env
sed -i "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=${DB_PASS}|" .env

# Default to Option 2 (IP-only HTTP mode so it works immediately):
sed -i "s|^DOMAIN=.*|DOMAIN=:80|" .env
sed -i "s|^APP_URL=.*|APP_URL=http://${PUBLIC_IP}|" .env
sed -i "s|^CORS_ORIGINS=.*|CORS_ORIGINS=http://${PUBLIC_IP}|" .env
sed -i "s|^COOKIE_SECURE=.*|COOKIE_SECURE=false|" .env
```

> **If you are using Option 1 (Domain + HTTPS)**, run `nano .env` and change those four lines (`DOMAIN`, `APP_URL`, `CORS_ORIGINS`, `COOKIE_SECURE=true`) to your domain name, then press `Ctrl+O`, `Enter`, `Ctrl+X`.

#### Important Note About `AUTO_SEED=true` on a Public Server
By default, `.env` has `AUTO_SEED=true`, which seeds the 20 sub-skills and 10 `[DEMO]` accounts (`alex@demo.skillhive.dev`, etc., password `DemoPassword123!`) so hackathon judges can click the 1-click `[DEMO]` account switcher on the Sign In modal.
- **Is this safe?** Yes: we removed all admin/moderator privileges from every `[DEMO]` account (`role = 'member'`), and `requireAdminOrMod` explicitly blocks demo accounts from moderation endpoints.
- If you later turn SkillHive into a private commercial deployment where you don't want public demo personas, set `AUTO_SEED=false` in `.env`.

---

## 7. Step 6 — Run `deploy/vultr-setup.sh` to Build & Launch

Our setup script (`deploy/vultr-setup.sh`) automatically:
1. Creates a **2 GB `/swapfile`** if none exists (preventing out-of-memory errors on a 2 GB RAM server).
2. Installs **Docker Engine** and the **Docker Compose plugin** if not already installed.
3. Configures the host **UFW firewall** (`22/tcp`, `80/tcp`, `443/tcp`).
4. Verifies your `.env` secrets are not left at development defaults.
5. Runs `docker compose up -d --build`, which starts PostgreSQL 16, runs SQL migrations (`001_initial_schema.sql`), seeds the taxonomy & demo data, starts the Node/Express server, and starts Caddy.

Run:
```bash
cd ~/skillhive
chmod +x deploy/vultr-setup.sh
./deploy/vultr-setup.sh
```

**Expected Output (takes ~2–3 minutes on first build):**
```text
==> [1/6] Ensuring 2GB swap file exists (protects 2GB RAM instances during builds)...
==> [2/6] Updating Ubuntu packages & installing prerequisites...
==> [3/6] Installing Docker Engine & Compose plugin...
==> [4/6] Configuring UFW firewall (ports 22, 80, 443)...
==> [5/6] Validating .env configuration...
==> [6/6] Building and starting SkillHive containers...
[+] Running 3/3
 ✔ Container skillhive-db-1     Healthy
 ✔ Container skillhive-app-1    Healthy
 ✔ Container skillhive-caddy-1  Started
==> Healthcheck Response:
{"status":"ok","service":"skillhive-api","timestamp":"..."}
```

---

## 8. Step 7 — Verify Everything Works

Run these 4 checks on your server:

1. **Check all 3 containers are running and healthy**:
   ```bash
   sudo docker compose ps
   ```
   **Expected Output:**
   ```text
   NAME                IMAGE                  STATUS                   PORTS
   skillhive-app-1     skillhive-app          Up 2 minutes (healthy)   127.0.0.1:3001->3001/tcp
   skillhive-caddy-1   caddy:2-alpine         Up 2 minutes             0.0.0.0:80->80/tcp, 0.0.0.0:443->443/tcp
   skillhive-db-1      postgres:16-alpine     Up 2 minutes (healthy)   5432/tcp
   ```

2. **Check the internal API health endpoint**:
   ```bash
   curl -fsS http://127.0.0.1:3001/health
   ```
   **Expected Output:** `{"status":"ok","service":"skillhive-api","timestamp":"..."}`

3. **Check the public Caddy endpoint**:
   ```bash
   curl -I http://127.0.0.1/health
   ```
   **Expected Output:** `HTTP/1.1 200 OK` (or `HTTP/1.1 308 Permanent Redirect` to `https://...` if you configured a domain in Option 1).

4. **Open in your web browser**:
   - Visit `http://<YOUR_SERVER_IP>` (Option 2) or `https://skillhive.yourdomain.com` (Option 1).
   - Click **Sign in** → click **Alex Rivera (Cybersecurity — NetDef)** under the `[DEMO]` switcher → verify Matches, Micro-Communities live chat (`Live WS` badge in green lime), Co-Founders, and Skills & Trust load cleanly.

---

## 9. Step 8 — Day-2 Operations: Updating, Logs & Backups

### How to Deploy Code Updates After `git push`
Whenever you push new commits to your repository, SSH into the server and run:
```bash
cd ~/skillhive
git pull
sudo docker compose up -d --build
```
*(Your PostgreSQL data inside the `pgdata` Docker volume is preserved across rebuilds!)*

### How to View Live Logs
```bash
cd ~/skillhive
# Follow app server logs (press Ctrl+C to exit)
sudo docker compose logs -f app

# Follow Caddy reverse proxy / HTTPS certificate logs
sudo docker compose logs -f caddy
```

### How to Back Up & Restore the PostgreSQL Database (`pg_dump`)
- **Create a compressed SQL backup file**:
  ```bash
  cd ~/skillhive
  sudo docker compose exec -T db pg_dump -U skillhive -d skillhive > ~/skillhive-backup-$(date +%F).sql
  ls -lh ~/skillhive-backup-*.sql
  ```
- **Restore from a backup file**:
  ```bash
  cd ~/skillhive
  cat ~/skillhive-backup-YYYY-MM-DD.sql | sudo docker compose exec -T db psql -U skillhive -d skillhive
  ```

---

## 10. Troubleshooting Table

| Symptom / Problem | Likely Cause | Exact Fix |
|---|---|---|
| **`app` container restarts immediately with `FATAL SECURITY ERROR: JWT_ACCESS_SECRET must be set...`** | `.env` still has the default `dev-insecure-...` placeholder secrets while `NODE_ENV=production`. | Run `openssl rand -hex 48` twice, paste the values into `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` in `.env`, then run `sudo docker compose up -d`. |
| **Browser cannot reach `http://<YOUR_SERVER_IP>` (Connection Timed Out)** | Port `80` or `443` is blocked in your Vultr Firewall Group or UFW. | In [Vultr Portal](https://my.vultr.com/) → **Products → Network → Firewall**, verify TCP ports `80` and `443` are set to `ACCEPT` from `Anywhere` (`0.0.0.0/0`). On the server, run `sudo ufw status`. |
| **Caddy logs show `obtaining certificate failed` / HTTPS error** | Either `DOMAIN` is set to `localhost` on a remote server, or your domain's DNS `A` record hasn't propagated to `<YOUR_SERVER_IP>` yet. | If you don't have a domain, set `DOMAIN=:80` and `COOKIE_SECURE=false` in `.env` and run `sudo docker compose restart caddy app`. If you do have a domain, verify `dig +short yourdomain.com` returns your Vultr IP. |
| **Login succeeds, but refreshing the page logs you out (`401`) on `http://<YOUR_SERVER_IP>`** | `COOKIE_SECURE=true` is set in `.env` while visiting over plain `http://` (browsers refuse to save `Secure` cookies over HTTP). | Set `COOKIE_SECURE=false` in `.env` when using `http://<YOUR_SERVER_IP>`, then run `sudo docker compose up -d app`. |
| **Build freezes or fails with `Killed` / exit code `137` during `docker compose up -d --build`** | Server ran out of RAM while compiling TypeScript/Vite. | Verify swap is active with `free -h`. If `Swap:` shows `0B`, run `./deploy/vultr-setup.sh` (step 1 creates a 2 GB `/swapfile`). |
| **Chat badge says `Polling` instead of `Live WS`** | Proxy or browser extension blocked WebSocket upgrade on `/ws`. | Our `deploy/Caddyfile` forwards `/ws` automatically; even if a corporate network blocks WebSockets, SkillHive automatically falls back to SSE + 5-second HTTP polling so messages still appear. |

---

## 11. Optional Vultr Power-Ups (Zero Code Changes Required)

Because SkillHive was engineered with pluggable cloud adapters, you can enable additional Vultr products anytime just by editing `.env` and restarting the `app` container:

### A. Vultr Serverless Inference (Real LLM Match Explanations & Reranking)
- **Official Docs**:
  - [Provision Serverless Inference](https://docs.vultr.com/products/compute/serverless-inference/provisioning)
  - [Get API Key & Connection Details](https://docs.vultr.com/products/compute/serverless-inference/management/connection)
  - [Vultr Inference API Reference (`https://api.vultrinference.com/docs`)](https://api.vultrinference.com/docs)
1. In the [Vultr Customer Portal](https://my.vultr.com/), go to **Products** → **Compute** → **Serverless Inference** → click **Create Inference**.
2. Enter Label `skillhive-ai`, check *"I acknowledge the usage-based cost"*, and click **Create Inference**.
3. Open the **Overview** tab and copy your **API Key**.
4. Query the currently available model names from your server:
   ```bash
   curl -fsS https://api.vultrinference.com/v1/models \
     -H "Authorization: Bearer <YOUR_VULTR_INFERENCE_KEY>" | grep -o '"id":"[^"]*"'
   ```
5. Update `.env`:
   ```env
   AI_PROVIDER=vultr
   AI_API_URL=https://api.vultrinference.com/v1
   AI_API_KEY=<YOUR_VULTR_INFERENCE_KEY>
   AI_MODEL=<MODEL_ID_FROM_STEP_4_OR_llama-3.3-70b-instruct-fp8>
   ```
6. Apply with `sudo docker compose up -d app`. (If the inference API is ever unreachable or out of quota, SkillHive automatically falls back to the deterministic scorer without crashing).

### B. Vultr Object Storage (S3-Compatible Storage for Community File Uploads)
- **Official Docs**: [Provision Vultr Object Storage](https://docs.vultr.com/products/storage/object-storage/provisioning)
1. By default, uploaded community PDFs/images are stored in a persistent Docker volume (`uploads_data`) on your server at \$0 extra cost.
2. If you want S3 bucket storage instead: go to **Products → Storage → Object Storage → Add Object Storage**, choose a location (e.g., **Bangalore `blr1`** or **New Jersey `ewr1`**), create a bucket named `skillhive-uploads`, and set in `.env`:
   ```env
   S3_ENDPOINT=https://blr1.vultrobjects.com
   S3_REGION=blr1
   S3_BUCKET=skillhive-uploads
   S3_ACCESS_KEY_ID=<YOUR_VULTR_S3_ACCESS_KEY>
   S3_SECRET_ACCESS_KEY=<YOUR_VULTR_S3_SECRET_KEY>
   ```

### C. Vultr Managed Database for PostgreSQL
- **Official Docs**: [Configure Trusted Sources for Vultr Managed PostgreSQL](https://docs.vultr.com/products/storage/databases/postgresql/management/connection/trusted-sources)
1. By default, `docker-compose.yml` runs PostgreSQL 16 inside the `db` container at \$0 extra cost.
2. If you provision a **Vultr Managed Database for PostgreSQL**, add your Cloud Compute server's IP under **Trusted Sources**, then set `DATABASE_URL=postgresql://...` and `DATABASE_SSL=true` in `.env`.

---

## 12. Cost Breakdown & How to Destroy Resources After the Hackathon

All prices below are verified from [Vultr Pricing (`https://www.vultr.com/pricing/`)](https://www.vultr.com/pricing/) and [Vultr Serverless Inference Billing Docs](https://docs.vultr.com/support/products/serverless/how-do-i-monitor-the-usage-and-cost-of-my-vultr-serverless-inference-subscription):

| Resource | Required? | Plan / Spec | Hourly Cost | Monthly Cap |
|---|---|---|---|---|
| **Vultr Cloud Compute (Regular Performance)** | **Yes** | 1 vCPU, **2 GB RAM**, 55 GB SSD, 2 TB Bandwidth (`blr`, `ewr`, `ord`, `fra`) | **\$0.015 / hr** | **\$10.00 / mo** |
| **Vultr Firewall Group & IPv4/IPv6** | **Yes** | Inbound rules (`22, 80, 443`) + 1 Public IPv4 | **\$0.00** | **\$0.00** |
| **PostgreSQL 16 & File Uploads (via Docker Volumes)** | **Included** | Runs on the 55 GB SSD inside `docker-compose.yml` | **\$0.00** | **\$0.00** |
| **Vultr Serverless Inference** | Optional | Pay-per-token (\$0.55 / 1M input tokens, \$2.75 / 1M output tokens; cached in `match_cache`) | Usage-based | ~**\$0.05 – \$0.50** for a hackathon demo |
| **Vultr Managed PostgreSQL** | Optional | 1 vCPU, 1 GB RAM (only if replacing Docker `db`) | \$0.022 / hr | \$15.00 / mo |
| **Vultr Object Storage** | Optional | Standard 1 TB (only if replacing Docker `uploads_data`) | \$0.027 / hr | \$18.00 / mo |

> **Total Recommended Hackathon Cost:** **\$10.00/month (\$0.015/hour)** — meaning running SkillHive for a **4-day hackathon judging window costs roughly \$1.44 total**.

### ⚠️ How to Stop Billing When Judging Is Over
Stopping a server via `shutdown` inside Linux **still bills you** because the disk and IP remain reserved for you! To stop billing completely once the hackathon finishes:
1. Back up your database if you want to keep it (`Step 8` above) and copy it to your laptop with `scp`.
2. Log into [https://my.vultr.com/](https://my.vultr.com/) → **Products** → **Compute**.
3. Click the **`...`** menu next to `skillhive-prod` → click **Destroy Server** → check the confirmation box and click **Destroy Server**.
4. If you created a **Serverless Inference** subscription, **Managed Database**, or **Object Storage** bucket, delete those from their respective tabs under **Products** as well.
