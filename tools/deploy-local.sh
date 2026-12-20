#!/bin/sh
# 本地部署：构建 dist/ 并启动（或复用）本机静态服务，局域网内手机/其它设备可直接访问
# 用法：sh tools/deploy-local.sh        （端口默认 8788，可用 LOCAL_PORT 覆盖）
set -eu
REPO=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
PORT="${LOCAL_PORT:-8788}"

# 1) 构建最新产物
npm --prefix "$REPO" run build --silent

# 2) 服务已在跑则复用（http.server 按请求读盘，dist 更新即时生效）；否则后台起一个
if curl -s -o /dev/null --max-time 2 "http://127.0.0.1:$PORT/"; then
  echo "服务已在 :$PORT 运行（serving 当前 dist/，无需重启）"
else
  nohup python3 -m http.server "$PORT" --directory "$REPO/dist" --bind 0.0.0.0 \
    >/tmp/bunny-radish-local.log 2>&1 &
  sleep 1
  curl -s -o /dev/null --max-time 3 "http://127.0.0.1:$PORT/" || {
    echo "本地服务启动失败，见 /tmp/bunny-radish-local.log" >&2; exit 1; }
  echo "已启动本地服务 :$PORT (pid $!)"
fi

# 3) 回显访问地址与包版本
LAN=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || echo "<本机IP>")
V=$(grep -o 'bundle.js?v=[0-9]*' "$REPO/dist/index.html" | head -1)
echo "✅ 本地部署完成: http://127.0.0.1:${PORT}/  （局域网: http://${LAN}:${PORT}/ ，${V}）"