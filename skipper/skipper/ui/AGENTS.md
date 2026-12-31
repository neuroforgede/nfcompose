# Skipper UI development

Keep UI work in this package by default. The frontend is a single TypeScript project in
`frontend/`. Django owns the templates, workspace route and session bootstrap here.
Keep feature screens together even when their data comes from different API modules.

## Boundaries

- Treat the existing REST API as the contract. Check serializers, routes and permissions
  when a specific workflow needs clarification. Start with the UI code and its tests.
- Keep API calls in the client and feature workflows. Keep components focused on
  rendering, input and events. Use the existing session and CSRF handling.
- Let the backend enforce authorization. Preserve tenant, resource, action and method
  distinctions when presenting available actions.
- Avoid changing mature backend modules to simplify a screen. When the contract falls
  short, document the failing operation and expected behavior separately. Keep any
  requested backend fix small and test it independently.

## Frontend conventions

- Use strict TypeScript for application code and browser tests. Prefer readable names,
  blank lines between logical steps and small functions. Follow nearby UI conventions.
- Reuse the shared in-page editor, draft handling and loading states. Keep failed
  submissions editable. Use inline validation and confirmation instead of popups.
- Run `npm run format` and `npm test` in `frontend/`. For interactive changes, run
  `npm run test:integration` in `frontend/` against the local development stack. See
  [the frontend guide](frontend/README.md) for setup, test data and scope.
- Keep generated assets, manifests, compiled tests and dependencies out of version control.
