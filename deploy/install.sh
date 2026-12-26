#!/usr/bin/env bash
# Installs or updates Tank on Ubuntu.
#   curl -fsSL https://github.com/pad-mac/tank-clipper/releases/latest/download/install.sh | sudo bash
set -euo pipefail
main() {
  local repo=pad-mac/tank-clipper dir=/opt/tank from update='' domain="${TANK_DOMAIN:-}" version="${TANK_VERSION:-}" arch tmp
  [ "${1:-}" = --update ] && update=1
  say() { printf '\n\033[1m%s\033[0m\n' "$*"; }; stop() { printf '\n%s\n' "$*" >&2; exit 1; }
  [ "$(id -u)" = 0 ] || stop 'Please run this with sudo.'
  case "$(uname -m)" in x86_64) arch=amd64 ;; aarch64 | arm64) arch=arm64 ;; *) stop "This kind of processor is not supported: $(uname -m)" ;; esac
  from="${TANK_FROM:-https://github.com/$repo/releases/$([ -n "$version" ] && echo "download/$version" || echo latest/download)}"
  [ -z "$update" ] || [ -f "$dir/.env" ] || stop 'Tank is not installed here yet.'
  [ -f "$dir/.env" ] && domain=$(sed -n 's/^TANK_DOMAIN=//p' "$dir/.env")

  if [ -z "$domain" ]; then
    { : </dev/tty; } 2>/dev/null || stop 'Set TANK_DOMAIN to your domain first.'
    say 'Which domain should Tank answer on? For example tank.example.com'
    while :; do printf '> '; read -r domain </dev/tty; domain=$(printf '%s' "$domain" | tr 'A-Z' 'a-z' | sed 's#^https\?://##; s#/.*$##; s/[[:space:]]//g'); [[ "$domain" =~ ^([a-z0-9-]+\.)+[a-z0-9-]{2,}$ ]] && break; echo 'That does not look like a domain.'; done
  fi
  if [ -z "$update" ] && [ -z "${TANK_SKIP_DNS:-}" ]; then
    local want; want=$(getent ahosts "$domain" | awk '{print $1}' | sort -u || true)
    if ! printf '%s\n' "$want" | grep -qxFf <(hostname -I | tr ' ' '\n' | grep .); then
      say "$domain does not point to this server yet."; echo "Add an A record for it with this address: $(hostname -I | awk '{print $1}')"
      echo 'Tank will be installed anyway and gets its certificate as soon as the domain points here.'
    fi
  fi

  if ! docker compose version >/dev/null 2>&1; then
    say 'Installing Docker'; export DEBIAN_FRONTEND=noninteractive
    apt-get update -qq; apt-get install -y -qq docker.io docker-compose-v2 >/dev/null || curl -fsSL https://get.docker.com | sh; systemctl enable --now docker >/dev/null 2>&1 || true
  fi
  if command -v ufw >/dev/null && ufw status | grep -q '^Status: active'; then ufw allow 80/tcp >/dev/null; ufw allow 443 >/dev/null; fi

  say 'Fetching Tank'; tmp=$(mktemp -d); trap "rm -rf '$tmp'" EXIT
  for f in SHA256SUMS "tank-server-$arch.tar.gz" compose.yml Caddyfile tank; do curl -fL --retry 4 --retry-delay 2 -sS -o "$tmp/$f" "$from/$f"; done
  (cd "$tmp" && for f in "tank-server-$arch.tar.gz" compose.yml Caddyfile tank; do grep " $f\$" SHA256SUMS; done | sha256sum -c --quiet) || stop 'The download is damaged. Please try again.'

  mkdir -p "$dir/data" "$dir/caddy"; chown 1000:1000 "$dir/data"; cd "$dir"
  if [ -n "$update" ] && docker image inspect tank:current >/dev/null 2>&1; then docker tag tank:current tank:before; fi
  gunzip -c "$tmp/tank-server-$arch.tar.gz" | docker load -q >/dev/null; docker tag "tank:release-$arch" tank:current; docker rmi "tank:release-$arch" >/dev/null 2>&1 || true
  install -m 644 "$tmp/compose.yml" "$tmp/Caddyfile" "$dir/"; install -m 755 "$tmp/tank" /usr/local/bin/tank
  if [ ! -f .env ]; then (umask 077; printf 'TANK_DOMAIN=%s\nTANK_SETUP_CODE=%s\n' "$domain" "$(od -An -N5 -tx1 /dev/urandom | tr -d ' \n')" >.env); fi
  say 'Starting'; docker compose up -d --quiet-pull --remove-orphans

  local ok='' i; for i in $(seq 60); do docker compose exec -T tank node -e "fetch('http://127.0.0.1:8080/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" 2>/dev/null && { ok=1; break; }; sleep 1; done
  if [ -z "$ok" ]; then
    docker compose logs --tail 30 tank; if [ -n "$update" ] && docker image inspect tank:before >/dev/null 2>&1; then docker tag tank:before tank:current; docker compose up -d; stop 'The new version did not start, so the one before is running again.'; fi
    stop 'Tank did not start. The lines above say why.'
  fi
  docker image prune -f >/dev/null
  if [ -n "$update" ]; then say 'Tank is up to date.'; return; fi
  local code; code=$(sed -n 's/^TANK_SETUP_CODE=//p' .env)
  say 'Tank is running.'
  if docker compose exec -T tank node -e "fetch('http://127.0.0.1:8080/api/start').then(r=>r.json()).then(s=>process.exit(s.fresh?0:1))"; then printf 'Open this once to choose your password:\n\n  https://%s/?code=%s\n\n' "$domain" "$code"; else printf '\n  https://%s\n\n' "$domain"; fi
  echo 'Type "tank" on this server to see how to update, export and restore.'
}
main "$@"
