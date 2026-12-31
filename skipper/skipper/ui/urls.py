# This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
# If a copy of the MPL was not distributed with this file,
# You can obtain one at https://mozilla.org/MPL/2.0/.
# This file is part of NF Compose
# [2019] - [2024] © NeuroForge GmbH & Co. KG

from django.urls import path

from skipper.ui import views

app_name = 'ui'
urlpatterns = [
    path('', views.workspace, name='workspace'),
    path('login/', views.login, name='login'),
]
