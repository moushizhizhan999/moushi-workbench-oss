#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
PORT="${MOUSHI_OSS_PORT:-3920}"
echo "正在启动 谋世工作台 · 开源免费版：http://127.0.0.1:${PORT}/#home"
exec python3 server.py
