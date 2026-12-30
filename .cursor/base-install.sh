#!/usr/bin/env bash
# Long-lived system packages for Cloud Agent builds. Pin every downloaded version.
set -euo pipefail
cd /tmp

NODE_VERSION=20.20.2
ACTIONLINT_VERSION=1.7.12
ACTIONLINT_SHA256=8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8

export DEBIAN_FRONTEND=noninteractive

sudo apt-get update
sudo apt-get install -y --no-install-recommends \
  ca-certificates \
  curl \
  git \
  jq \
  xz-utils \
  postgresql-16 \
  postgresql-client-16 \
  postgresql-16-pgvector

# Node 20 matches .nvmrc and CI. Cloud Agent PATH order varies: /exec-daemon,
# nvm, and /usr/local/cargo/bin can all win over /usr/local/bin.
curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz" \
  | sudo tar -xJ -C /usr/local --strip-components=1 --no-same-owner

link_node_toolchain() {
  local dest="$1"
  [ -d "$dest" ] || return 0
  sudo ln -sfn /usr/local/bin/node "$dest/node"
  sudo ln -sfn /usr/local/bin/npm "$dest/npm"
  sudo ln -sfn /usr/local/bin/npx "$dest/npx"
  if [ -x /usr/local/bin/corepack ]; then
    sudo ln -sfn /usr/local/bin/corepack "$dest/corepack"
  fi
}

link_node_toolchain /exec-daemon
link_node_toolchain /usr/local/cargo/bin
if [ -d /home/ubuntu/.nvm/versions/node ]; then
  for nvm_bin in /home/ubuntu/.nvm/versions/node/*/bin; do
    link_node_toolchain "$nvm_bin"
  done
fi

sudo /usr/local/bin/corepack enable
sudo /usr/local/bin/corepack prepare pnpm@10.33.4 --activate
if [ -x /usr/local/bin/pnpm ]; then
  sudo ln -sfn /usr/local/bin/pnpm /exec-daemon/pnpm
  if [ -d /usr/local/cargo/bin ]; then
    sudo ln -sfn /usr/local/bin/pnpm /usr/local/cargo/bin/pnpm
  fi
  if [ -d /home/ubuntu/.nvm/versions/node ]; then
    for nvm_bin in /home/ubuntu/.nvm/versions/node/*/bin; do
      sudo ln -sfn /usr/local/bin/pnpm "$nvm_bin/pnpm"
    done
  fi
fi

hash -r
echo "node=$(command -v node) $(node -v)"
case "$(node -v)" in
  v20.*) ;;
  *)
    echo "Expected Node 20, got $(node -v) from $(command -v node)" >&2
    exit 1
    ;;
esac

ACTIONLINT_TGZ="actionlint_${ACTIONLINT_VERSION}_linux_amd64.tar.gz"
curl -fsSL -o "/tmp/${ACTIONLINT_TGZ}" \
  "https://github.com/rhysd/actionlint/releases/download/v${ACTIONLINT_VERSION}/${ACTIONLINT_TGZ}"
echo "${ACTIONLINT_SHA256}  /tmp/${ACTIONLINT_TGZ}" | sha256sum -c -
sudo tar -xzf "/tmp/${ACTIONLINT_TGZ}" -C /usr/local/bin actionlint
rm -f "/tmp/${ACTIONLINT_TGZ}"

node -v
pnpm -v
psql --version
jq --version
actionlint -version
command -v gh >/dev/null
