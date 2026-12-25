#!/bin/sh
# Run from this repository after make check. Include the exact model pair in each release.
set -eu
cd "$(dirname "$0")/.."
base=${AGARISNAP_HOME:-"$HOME/agarisnap-prod"}
release=${1:-$(date +%Y%m%d-%H%M%S)}
case "$release" in *[!a-zA-Z0-9._-]*|.|..) exit 2 ;; esac
target="$base/releases/$release"
umask 022
mkdir -p "$base/releases"
mkdir "$target"
mkdir "$target/api" "$target/models"
cp -R web/dist "$target/"
cp api/main.py api/detector.py api/feedback.py deploy/Dockerfile "$target/api/"
uv export --directory api --locked --no-dev --no-emit-project --no-header > "$target/api/requirements.txt"
cp deploy/compose.yaml deploy/Caddyfile "$target/"
# Keep the host allowlist local to this installation and snapshot it with each release.
access=deploy/access.caddy
if [ -f "$base/access.caddy" ]; then access="$base/access.caddy"; fi
cp "${AGARISNAP_ACCESS:-$access}" "$target/access.caddy"
cp "${AGARISNAP_MODEL:-"$base/current/models/mahjong.onnx"}" "$target/models/mahjong.onnx"
cp "${AGARISNAP_REVIEW:-"$base/current/models/review.onnx"}" "$target/models/review.onnx"
chmod 644 "$target"/models/*.onnx
git rev-parse HEAD > "$target/REVISION"
(cd "$target" && find api dist models Caddyfile access.caddy compose.yaml REVISION -type f -exec sha256sum {} + > SHA256SUMS)
install -m 755 deploy/manage "$base/manage"
if ! "$base/manage" use "$release"; then
    if [ -L "$base/current" ]; then "$base/manage" start; fi
    exit 1
fi
"$base/manage" status
