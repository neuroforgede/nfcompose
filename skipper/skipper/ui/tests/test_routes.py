# This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
# If a copy of the MPL was not distributed with this file,
# You can obtain one at https://mozilla.org/MPL/2.0/.
# This file is part of NF Compose
# [2019] - [2024] © NeuroForge GmbH & Co. KG

import re
from pathlib import Path
from typing import Dict, Iterator, Tuple

from django.test import SimpleTestCase
from django.urls import URLResolver, get_resolver


def operations(resolver: URLResolver, prefix: str = "") -> Iterator[Tuple[str, str]]:
    for route in resolver.url_patterns:
        path = prefix + str(route.pattern)
        if not path.startswith(("api/", "app/")) or "format" in path:
            continue
        if isinstance(route, URLResolver):
            yield from operations(route, path)
            continue

        view = route.callback
        cls = getattr(view, "cls", None) or getattr(view, "view_class", None)
        methods = getattr(view, "actions", None) or [
            method for method in ("get", "post", "put", "patch", "delete")
            if hasattr(cls, method) and method in cls.http_method_names
        ]
        path = re.sub(r"\(\?P<\w+>\[\^/\.?\]\+\)", ":id", path)
        path = path.replace("(?P<by_external_id>by-external-id)", "by-external-id")
        yield path.replace("^", "").rstrip("$"), ",".join(sorted(methods))


class RouteInventoryTest(SimpleTestCase):
    maxDiff = None

    def test_ui_inventory_matches_enabled_api(self) -> None:
        inventory: Dict[str, str] = {}
        for path, methods in operations(get_resolver()):
            # First match wins, including the customized login and logout views.
            inventory.setdefault(path, methods or 'django')

        actual = ''.join(f'{path} {methods}\n' for path, methods in sorted(inventory.items()))
        expected = Path(__file__).with_name('routes.txt').read_text(encoding='utf-8')
        self.assertMultiLineEqual(expected, actual)
