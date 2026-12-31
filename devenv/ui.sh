#!/bin/bash
# Host entry point for the UI in the existing Skipper development environment.
set -euo pipefail
cd "$(dirname "$0")/.."

compose=(bash devenv/compose.sh)
dev=neuroforge_skipper_base_dev
skipper=/neuroforge/skipper
frontend=skipper/ui/frontend

run_dev() {
    "${compose[@]}" exec -T -w "$skipper" "$dev" "$@"
}

publish_ui() {
    run_dev python3 -m pipenv run npm --prefix "$frontend" run "$1" -- --collect "$skipper/manage.py"
}

build_ui() {
    run_dev npm --prefix "$frontend" ci
    publish_ui build
}

serve_ui() {
    # Use Skipper's existing process definitions. Keep repeat invocations idempotent.
    for role in DJANGO CELERY TASK_DASHBOARD; do
        "${compose[@]}" exec -T -d -w "$skipper" \
            -e SKIPPER_CONTAINER_TYPE="$role" -e SKIPPER_DEBUG_RUN=true "$dev" \
            bash -c 'exec flock -n "/tmp/$SKIPPER_CONTAINER_TYPE.lock" python3 -m pipenv run runProduction >>"/tmp/$SKIPPER_CONTAINER_TYPE.log" 2>&1'
    done

    local address origin path
    address=$("${compose[@]}" port skipper_proxy 80)
    origin="http://localhost:${address##*:}"
    for path in /api/common/auth/csrftoken/ /ui/login/; do
        curl -fsS --retry 60 --retry-delay 1 --retry-all-errors "$origin$path" >/dev/null
    done
    echo "$origin/ui/"
}

case "${1:-start}" in
    start)
        if run_dev test -x .venv/bin/python 2>/dev/null; then
            "${compose[@]}" up -d skipper_proxy
            build_ui
        else
            bash setup_devenv.sh --frontend
        fi
        serve_ui
        ;;
    build) build_ui ;;
    watch) publish_ui watch ;;
    serve) serve_ui ;;
    *) echo "Usage: bash devenv/ui.sh [start|build|watch|serve]" >&2; exit 2 ;;
esac
