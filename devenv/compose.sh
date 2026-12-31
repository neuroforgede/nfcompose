#!/bin/bash
# Resolve the same per-user project from the workspace, VS Code or CI.
set -e
cd "$(dirname "$0")/.."
if [[ -f .env ]]; then
    source .env
fi
export COMPOSE_PROJECT_NAME="$(whoami)_skipper"
export CONTAINER_USER_ID="$(id -u)" CONTAINER_GROUP_ID="$(id -g)"
exec docker compose "$@"
