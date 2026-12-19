#!/bin/sh
# 小兔拔萝卜 → traesite 站点 redeploy（DSH / 本机可直接触发，不依赖 Trae 对话）
#
# 原理：复用 Trae CN 官方 deployment 插件自带的 trae-deploy CLI（本机已安装：
#   ~/.trae-cn/plugins/trae-remote-official/deployment/<版本>/skills/deployment）。
# 鉴权：复用 Trae CN 应用登录态（globalStorage/storage.json 的 iCubeAuthInfo）。
#   坑：不要设置 TRAE_DEPLOYMENT_TOKEN_PATH——~/.trae-cn/trae-jwt-token 是旧会话
#   令牌，设置后服务端直接 401；不设置才会回落到应用登录态。
# 用法：sh tools/deploy-traesite.sh   （先 npm run build，再重发 dist/ 到既有站点）
set -eu

SITE_ID="${TRAESITE_SITE_ID:-37q4svd3rjq94z2os0i}"          # bunny-radish-game
PROJECT_ID="${TRAESITE_PROJECT_ID:-6b22ab12cbed9b5ec992bc79}" # 站点绑定的 Trae 项目
REPO=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
COMMIT=$(git -C "$REPO" rev-parse --short HEAD 2>/dev/null || echo unknown)

# 1) 构建
npm --prefix "$REPO" run build --silent

# 2) 定位插件 CLI（取已安装的最高版本）
PLUGIN_ROOT="$HOME/.trae-cn/plugins/trae-remote-official/deployment"
CLI=$(ls -1d "$PLUGIN_ROOT"/*/skills/deployment/scripts/trae-deploy 2>/dev/null | sort -V | tail -1 || true)
if [ -z "$CLI" ]; then
  echo "找不到 trae-deploy CLI（$PLUGIN_ROOT/*/skills/deployment/scripts/trae-deploy）" >&2
  exit 2
fi

# 3) 运行时上下文（区域/品牌/项目/登录态目录；会话 id 仅作日志归属）
export TRAE_REGION="${TRAE_REGION:-cn}"
export TRAE_LANE="${TRAE_LANE:-default}"
export TRAE_PROJECT_ID="$PROJECT_ID"
export TRAE_USER_DATA_DIR="${TRAE_USER_DATA_DIR:-$HOME/Library/Application Support/Trae CN}"
export TRAE_GLOBAL_STORAGE_DIR="${TRAE_GLOBAL_STORAGE_DIR:-$TRAE_USER_DATA_DIR/User/globalStorage}"
export TRAE_CHAT_SESSION_ID="dsh-deploy-$(date +%s)"
export TRAE_USER_MESSAGE_ID="dsh-deploy"
unset TRAE_DEPLOYMENT_TOKEN_PATH 2>/dev/null || true
deploy() { sh "$CLI" "$@" 2>/dev/null; }

# 4) 准备临时源目录（public/ 放发布文件，执行配置 {} 放同级）
SRC_ROOT=$(mktemp -d "${TMPDIR:-/tmp}/trae-deploy.XXXXXX")
mkdir -p "$SRC_ROOT/public"
for f in index.html bundle.js style.css manifest.webmanifest icon.svg; do
  cp "$REPO/dist/$f" "$SRC_ROOT/public/$f"
done
printf '{}' > "$SRC_ROOT/exec-config.json"

# 5) 已有进行中部署则不重复创建
ACTIVE=$(deploy deployments list --site-id "$SITE_ID" --status building --status deploying \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log(j.ok?(j.data.total||j.data.items.length):0)})')
if [ "$ACTIVE" != "0" ]; then
  echo "站点 $SITE_ID 已有进行中的部署（$ACTIVE 个），请先等待或取消" >&2
  exit 3
fi

# 6) 创建部署（StaticWeb；app-tags 为 CLI 必需的内容分类参数）
CREATE_OUT=$(deploy deployments create --site-id "$SITE_ID" \
  --title "dist redeploy $COMMIT" \
  --description "Static Three.js game build redeploy from DSH via tools/deploy-traesite.sh (commit $COMMIT)." \
  --type static-web --source-dir "$SRC_ROOT" \
  --execution-config "$SRC_ROOT/exec-config.json" --app-tags 189,167)
DEP=$(printf '%s' "$CREATE_OUT" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);if(!j.ok){console.error("create failed:",j.error&&j.error.code,j.error&&j.error.message);process.exit(1)}const d=j.data||{};console.log(d.deployment_id||d.id||"")})')
if [ -z "$DEP" ]; then echo "部署创建响应缺少 deployment_id: $CREATE_OUT" >&2; exit 4; fi
echo "部署已创建: ${DEP}，等待终态…"

# 7) 等待终态并读取结果
deploy deployments wait --deployment-id "$DEP" --status succeeded --status failed --status cancelled --timeout-seconds 600 || true
FINAL=$(deploy deployments get --deployment-id "$DEP" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);const d=j.data||{};console.log(JSON.stringify({status:d.status,ver:d.version,src:d.source_size_bytes,assets:d.assets_size_bytes,url:(d.deploy_target_id||"")+".traesite.cn"}))})')
echo "$FINAL"
STATUS=$(printf '%s' "$FINAL" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{console.log(JSON.parse(s).status)})')
if [ "$STATUS" != "9" ]; then
  echo "部署未成功（status=${STATUS}），可用 trae-deploy deployments retry --deployment-id $DEP 重试" >&2
  exit 5
fi
echo "✅ traesite 部署成功: https://${SITE_ID}.traesite.cn （deployment ${DEP}，commit ${COMMIT}）"