# This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
# If a copy of the MPL was not distributed with this file,
# You can obtain one at https://mozilla.org/MPL/2.0/.
# This file is part of NF Compose
# [2019] - [2024] © NeuroForge GmbH & Co. KG

from django.contrib.auth.models import Group, User
from django.test import Client, TestCase
from django.urls import reverse


class WorkspaceTest(TestCase):
    def setUp(self) -> None:
        self.user = User.objects.create_user(username='workspace', password='test-password')
        self.url = reverse('ui:workspace')
        self.login = reverse('ui:login')

    def test_root_redirects_to_workspace(self) -> None:
        self.assertRedirects(self.client.get('/'), self.url, fetch_redirect_response=False)

    def test_anonymous_redirect_and_login_form(self) -> None:
        redirect = self.client.get(self.url)
        self.assertRedirects(redirect, f'{self.login}?next={self.url}')
        form = self.client.get(self.login)
        self.assertContains(form, 'csrfmiddlewaretoken')
        self.assertNotContains(form, 'nf-session')
        self.assertNotContains(form, 'nf-shell')

    def test_login_requires_csrf_and_rejects_unknown_redirect_host(self) -> None:
        client = Client(enforce_csrf_checks=True)
        data = {
            'username': self.user.username,
            'password': 'test-password',
            'next': 'https://untrusted.invalid/',
        }
        self.assertEqual(client.post(self.login, data).status_code, 403)
        form = client.get(self.login)
        data['csrfmiddlewaretoken'] = str(form.context['csrf_token'])
        self.assertRedirects(client.post(self.login, data), self.url)

    def test_session_matches_api_and_is_safe_in_html(self) -> None:
        self.user.groups.add(Group.objects.create(name='</script><script>unexpected()</script>'))
        self.client.force_login(self.user)
        page = self.client.get(self.url)
        self.assertContains(page, 'id="nf-session"')
        self.assertContains(page, 'href="#series/"')
        self.assertNotContains(page, '<script>unexpected()')
        self.assertIn('no-store', page['Cache-Control'])
        self.assertEqual(page.context['session'], self.client.get('/api/common/auth/check/').json())
