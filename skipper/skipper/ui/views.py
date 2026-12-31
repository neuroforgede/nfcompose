# This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
# If a copy of the MPL was not distributed with this file,
# You can obtain one at https://mozilla.org/MPL/2.0/.
# This file is part of NF Compose
# [2019] - [2024] © NeuroForge GmbH & Co. KG

import json
from pathlib import Path
from typing import Dict, cast

from django.contrib.auth.decorators import login_required
from django.contrib.auth.models import User
from django.http import HttpRequest, HttpResponse
from django.shortcuts import render
from django.views.decorators.cache import never_cache

from skipper.common.components.auth.views.login import SkipperLoginView, session_data


def assets() -> Dict[str, str]:
    # The development watcher replaces the manifest after collectstatic.
    with Path(__file__).with_name('assets.json').open() as manifest:
        return cast(Dict[str, str], json.load(manifest))


login = SkipperLoginView.as_view(
    template_name='ui/login.html',
    next_page='ui:workspace',
    redirect_authenticated_user=True,
    extra_context={'assets': assets},
)


@never_cache
@login_required(login_url='ui:login')
def workspace(request: HttpRequest) -> HttpResponse:
    return render(request, 'ui/workspace.html', {
        'assets': assets,
        'session': session_data(cast(User, request.user)),
    })
