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

# Node 20 matches .nvmrc and CI. /exec-daemon is first on PATH in this image.
curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz" \
  | sudo tar -xJ -C /usr/local --strip-components=1 --no-same-owner
if [ -d /exec-daemon ]; then
  sudo ln -sfn /usr/local/bin/node /exec-daemon/node
  sudo ln -sfn /usr/local/bin/npm /exec-daemon/npm
  sudo ln -sfn /usr/local/bin/npx /exec-daemon/npx
  if [ -x /usr/local/bin/corepack ]; then
    sudo ln -sfn /usr/local/bin/corepack /exec-daemon/corepack
  fi
fi

sudo corepack enable
sudo corepack prepare pnpm@10.33.4 --activate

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
