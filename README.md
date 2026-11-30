# Geraldo Cloud

A lightweight, self-hosted cloud storage system for a Raspberry Pi (or any Linux box) accessible over your home LAN and remotely via Tailscale.

## Features
- **Two isolated areas:**
  - **Public** — open to anyone on your LAN or tailnet (browse, upload, download, rename, move, delete).
  - **Private** — password-protected (`argon2` hashed) and completely hidden from unauthenticated visitors.
- **Hard storage cap & live usage bar:** Backed by a dedicated loop-mounted `ext4` image (`/srv/cloud.img`) so uploads can never fill the host OS drive. Includes a one-command grow/shrink script.
- **Zero host-file exposure:** Containers only mount the dedicated cloud volume; neither guests nor admins can browse host system files.
- **Custom web UI:** Clean, responsive vanilla HTML/CSS/JS interface (no build step) with drag-and-drop file & folder uploads, progress/speed bars, thumbnails, inline previews (images, video, audio, PDF, text), grid/list views, and dark/light mode.
- **Powered by copyparty + Caddy:** `copyparty` handles file transfers, auth, thumbnails, ZIP downloads, and WebDAV (with its full power-user UI still available at `/cp/`). Whole stack idles around ~55 MB RAM.

## Architecture

```
Browser (LAN :80 / Tailscale HTTPS :8443)
  └── Caddy (:80)
        ├── /            → Custom Web UI (ui/)
        ├── /usage.json  → Disk usage sidecar (scripts/usage-loop.sh)
        └── /cp/*        → copyparty (:3923, internal only)
                             ├── /w/public   → /srv/cloud/public
                             ├── /w/private  → /srv/cloud/private
                             └── /hist       → /srv/cloud/.hist
```

## Quick Setup (on the Pi)

1. **Copy files to `~/cloud` and create local config files:**
   ```bash
   cp .env.example .env
   cp copyparty/copyparty.conf.example copyparty/copyparty.conf
   chmod 600 copyparty/copyparty.conf
   chmod +x scripts/*.sh
   ```

2. **Create and mount the dedicated storage volume (default `100G`):**
   ```bash
   sudo ./scripts/setup-storage.sh 100G
   ```

3. **Set a random salt and argon2 password hash in `copyparty/copyparty.conf`:**
   ```bash
   SALT=$(openssl rand -base64 18 | tr -dc 'A-Za-z0-9' | head -c 24)
   echo "Put this in ah-salt: $SALT"
   docker run --rm -it copyparty/ac:latest --ah-alg argon2 --ah-salt "$SALT" --ah-cli
   ```
   Paste the `SALT` into `ah-salt:` and the `+...` hash into `heatch:` in `copyparty/copyparty.conf`.

4. **Start the stack:**
   ```bash
   docker compose up -d
   ```

5. **(Optional) Expose over Tailscale HTTPS:**
   ```bash
   sudo tailscale serve --bg --https=8443 http://127.0.0.1:80
   ```

## Common Operations

### Resize storage capacity
```bash
sudo ~/cloud/scripts/resize.sh 150G   # grow online (no downtime)
sudo ~/cloud/scripts/resize.sh 80G    # shrink (brief automatic stack pause; enforces 2 GiB safety margin)
```

### Change password
```bash
SALT=$(grep ah-salt ~/cloud/copyparty/copyparty.conf | awk '{print $2}')
docker run --rm -it copyparty/ac:latest --ah-alg argon2 --ah-salt "$SALT" --ah-cli
# Update the hash in ~/cloud/copyparty/copyparty.conf, then:
cd ~/cloud && docker compose restart copyparty
```

### Check status & logs
```bash
cd ~/cloud
docker compose ps
docker compose logs -f --tail=50
df -h /srv/cloud
tailscale serve status
```

## Notes
- **No built-in backup:** Files live on the single host drive. Consider periodic `restic`/`rclone` backups of `/srv/cloud/private` for important data.
- **Large flaky uploads:** The custom UI streams uploads via `PUT`; if you need resumable multi-GB uploads over an unstable connection, click **Advanced UI** (`/cp/`).
