#!/bin/bash
# Non-interactive Django management commands in the repository's dev environment.
exec bash "$(dirname "$0")/compose.sh" exec -T -w /neuroforge/skipper \
    neuroforge_skipper_base_dev python3 -m pipenv run python manage.py "$@"
