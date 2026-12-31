# NF Compose UI

## Local stack

Run from the repository root with Docker, Compose and curl. Development setup uses the Node installation in the Skipper dev container.

```sh
bash devenv/ui.sh
```

Open [the UI](http://localhost:6033/ui/) on **localhost**. The [browsable API](http://localhost:6033/api/) shares the session. Signed downloads use the storage URL returned by Django, normally localhost port 6044.

This command uses the same per-user Compose project and database as [the main development workflow](../../../../CONTRIBUTING.md). If the Skipper dev container or its Python environment is unavailable, it runs `bash setup_devenv.sh --frontend`. That selects the UI and its dependencies and runs the normal migrations, bucket setup, static collection and test account setup. **Local setup sets the development user `nf` password to `nf`.** Keep it local.

The shortcut launches the API, worker and task dashboard using Skipper's existing process definitions. Logs are in `/tmp/DJANGO.log`, `/tmp/CELERY.log` and `/tmp/TASK_DASHBOARD.log` inside the development container. Use the shortcut or VS Code's **Run Everything** for a given session. To switch, restart the development containers first with `bash restart_devenv.sh`.

For live rebuilds, start **Run Frontend** in VS Code or run this command from the root and refresh after the watcher reports a successful build.

```sh
bash devenv/ui.sh watch
```

The development command selects the Skipper Python environment and passes its `manage.py` path to the watcher. The watcher rebuilds TypeScript and CSS, runs Django’s `collectstatic`, then atomically replaces the asset manifest. Restart it after editing the build script or dependencies. Restart Django for cached template changes. Use `bash devenv/compose.sh stop` to stop the development project and keep its volumes.

## Deploy with Skipper

[Skipper’s production Dockerfile](../../../Dockerfile-production) runs the formatting, type and unit checks in a Node build stage. [The bundler](build.ts) emits a classic script, stylesheet and font with content hashes. Only the compiled files, their licenses and a manifest join the Python runtime. Run the existing static collection step before starting the new application version. Retain old hashed objects while earlier releases are serving traffic.

The [proxy](../../../../skipper_proxy/conf.d/default.conf) forwards `/ui/` to Django through its ordinary application route. [Django templates](../templates/ui/) render sign-in, navigation and the workspace shell. The static template tag uses Skipper’s existing storage configuration. The browser needs access to its public URL. For cross-origin fonts the storage service must allow the application origin. The icon sprite is embedded in the page.

[The workspace view](../views.py) requires a session and prevents caching. It embeds the same user details as the authentication check via Django’s `json_script`. Initial sign-in uses Skipper’s login view with a Django CSRF form token. The browser keeps the fragment containing the selected screen across sign-in.

The API client fetches a session-bound token from `common/auth/csrftoken/` for writes, logout and reauthentication. It checks the session on visibility changes, periodically and after a 401 or 403. Failed writes are never automatically replayed. A same-user sign-in allows retrying an open draft. Changing accounts reloads the document.

Django remains authoritative. See [method and tenant permissions](../../core/views/mixin.py), [series child scoping](../../dataseries/views/contract.py), [flow authorization](../../flow/views/flow_impl.py) and [engine access](../../flow/views/engine_access.py). The frontend reads serializer metadata for form fields. Available metadata can differ from authorization for a specific write. Some restricted users may see controls that return a denial, or may lack the OPTIONS or relationship-list access needed to populate a form.

### Series capabilities

The UI requests `?include_capabilities=true` on [series detail](../../dataseries/views/metamodel/data_series.py). The regular detail and list formats are unchanged. Session details do not describe access to a particular series, and OPTIONS requires a separate grant. The optional response includes allowed HTTP methods grouped by action for the signed-in user. It calls [the existing series policy](../../dataseries/views/contract.py) after the scoped lookup. Each actual request still runs its normal checks. This option adds no API route or database migration.

The series workspace uses these methods to choose between read-only detail and editing. Other administration and integration links use the actual list request for non-superusers. A denied list is hidden. Server permissions can still change while a page is open.

## Working with data points

Select a row in **Records** to edit it in the series workspace. **New record** and **Bulk actions** use the same page. Cancel returns to the list without losing the filters. An edit sends changed fields by default. Choose replacement only if you intend to clear omitted values.

Use the external ID link to open a record in another tab. The URL also preserves the active query and page cursor. In-app navigation, cancellation and sign-out offer **Keep editing** and **Discard changes** inside a modified form. Drafts and selected files stay in memory. Reloading, leaving the site or closing the tab discards them without a browser prompt. PATCH compares field values with their initial editor representation so opening a timestamp with microseconds does not shorten it on an unrelated edit.

Before saving an existing record, the editor reads its latest version. A different `point_in_time` opens a comparison and requires explicit acknowledgement before retrying. This check is advisory. Another client can still write between the final read and write. The API does not expose an atomic conditional record update.

Open **History** and select a record to compare versions. Choose two timestamps, toggle unchanged fields, or copy a link to the comparison. On small screens the series section selector replaces the horizontal tabs and each record displays as a card.

**Filters → Columns** controls field visibility and ordering. Use **Apply** to commit pending changes. Paging and refresh keep the last applied settings. The Previous button uses the cursor trail in browser history. A shared URL opens the specified page and does not include that private trail. Compact row settings are stored in the browser per account and series. Under **Saved views**, save the applied columns, time bounds and conditions in this browser. Named views use local storage and the last five applied views use tab session storage. They are keyed by user, series and history mode. Filter values may contain sensitive data. Use **Forget** to remove individual views on a shared device.

**Bulk actions → Import CSV** previews five rows, maps headers, and checks column names, required fields, types and duplicate IDs before submission. The browser reads the file into memory using the bundled csv-parse library. Use bulk entry for uploads. Django performs final validation. Background imports report submission because the response contains no completion handle. Use the task queues to investigate processing.

Under **Filters**, choose **All conditions** or **Any condition** and use **Add group** to nest rules. **Not** negates its condition or the entire group. Choose **Is null** to distinguish missing values from empty strings. **Edit DSL** opens the equivalent JSON expression. **Check expression** validates the DSL and shows a highlighted preview. **Format JSON** reformats valid input. **Use builder** validates it and displays the groups. Sibling keys and multiple comparisons on one field mean AND. The same controls work on **History**.

For example, the following query selects weights from 2 inclusive to 5 exclusive and requires either a ready record or a missing inspection time.

```json
{
    "weight": { "$gte": 2, "$lt": 5 },
    "$or": [{ "ready": true }, { "inspection_time": null }]
}
```

[Skipper's filter implementation](../../dataseries/storage/dynamic_sql/queries/user_defined_filter.py) accepts scalar facts and dimensions. File, image and JSON fields remain available for display. Dimension comparisons use internal record IDs. Use **Find** to select a linked record by external ID.

The UI sends `$in` and `$nin` directly to Skipper. Deploy the [Django filter fix](../../dataseries/storage/dynamic_sql/queries/user_defined_filter.py) with this UI when using psycopg 3. Empty lists match no records for `$in` and all records for `$nin`. `$prefix` supports both string and text fields.

## Series permissions

Choose **Permissions** on a data series row, then **User permissions** or **Group permissions**. The list shows direct grants for the selected series. The [series user endpoint](../../dataseries/views/metamodel/data_series_permission_user.py) excludes system accounts. If the tenant has no regular users, **New tenant user** creates one and filters the list to that username.

**Add a permission preset** selects additional grants offered by the endpoint. Review the selected boxes before saving. A preset never removes existing grants. **Review saved access and missing grants** compares user and group assignments at both scopes when the administrator can read those responses. This is a grant comparison. Account status, staff and tenant manager overrides, locks and maintenance can also affect actual access.

Use **Configure** to change the selected series only. For a reader, select **View** for **Data series** and **Records**. Django also requires matching global permissions. Use **Global permissions** to edit these separately if needed. They may also be inherited from groups. Saving series permissions never grants global access automatically.

[Permission choices](src/features/seriesGrants.ts) follow serializer metadata and keep HTTP actions separate. Before saving, the editor reads the latest direct grants and merges only changed checkboxes. Django enforces the requesting user's authority to grant or remove each permission.

## Storage

Open [Storage](http://localhost:6033/ui/#storage/) to browse the current tenant's tables, views and materialized views. The [inventory](src/features/storageInventory.ts) merges the backend modes that report the same engine and schema. Objects are counted once, including views that the database also lists as tables.

Use the search box to match a series, object type or database name. Skipper shortens generated table names to 60 characters. The UI links current and history tables by UUID to series returned by the authenticated series list. Unlinked tables show a name derived from their database identifier. An unlinked table alone does not establish that its series was deleted.

[Deleted series](http://localhost:6033/ui/#storage/cleanup/) uses the independent cleanup permission. Preview the cutoff in UTC and review all pages. The backend evaluates the cutoff again at submission. Changing the cutoff clears the preview and confirmation.

## Maintaining the UI

- [main.ts](src/main.ts) wires the native Web Components, contract, store and orchestrator. [types.ts](src/types.ts) describes REST projections and view state. [apiClient.ts](src/apiClient.ts) implements [the contract](src/contract.ts) and owns HTTP, CSRF and error parsing. [rest.ts](src/rest.ts) validates same-origin API links and normalizes collection responses. Only the entry point imports the HTTP implementation.
- [Orchestrator](src/orchestrator.ts) handles session and route events. It injects tracked operations into feature workflows. [AppStore](src/appStore.ts) owns immutable session, route, request and list state. The [list controller](src/listController.ts) reconciles page data, ignores stale responses and preserves cursor history.
- [Components](src/components/) render DOM nodes and emit events. Inputs and file selections live in the active form so unrelated state updates leave them intact. List rows are keyed by identity. Search is debounced and page and filter state are kept in the URL fragment. Treat shared URLs as potentially sensitive because they may include search terms.
- Use [openPage](src/components/pages.ts) for nested tasks and [inlineWorkspace](src/components/inlineWorkspace.ts) for record and permission editors within a series. Both use [the shared editor](src/components/editor.ts) for actions, validation and draft handling. Back restores the parent view, focus and scroll position. Nested tasks are local to the current route. Use explicit page controls to move between them.
- Use inline messages for destructive actions and validation. Show brief status updates in the header with `notify`. Expired sessions switch to a sign-in page while the existing workspace stays mounted and hidden.
- Keep the current view mounted while the next route loads. Use the shared [loading indicator](src/components/dom.ts) for initial loads and preserve the last successful rows and count on refresh. The CSS delays the indicator by 160 ms and respects reduced motion. [Loading tests](tests/loading.ts) hold proxy responses in Chromium to check layout stability, retries and navigation.
- Add standard list fields and supported filters to [resourceCatalog.ts](src/features/resourceCatalog.ts). Implement custom behavior in [feature workflows](src/features/), keeping HTTP outside components. [Schema loading](src/features/schema.ts) prefers structured metadata and falls back to field descriptions when needed. [Point encoding](src/features/pointEncoding.ts) handles multipart and JSON. [Filter parsing](src/features/filterDsl.ts) is independent of the [visual builder](src/features/filterBuilder.ts). Use the existing relation URLs and server pagination links.
- Run `npm run format` in this directory before building. Separate declarations and logical steps with blank lines. Use braces on multiline branches. Docker checks formatting, strict TypeScript compilation and the unit suite. Inter and Lucide are vendored with their licenses under [public](public/).

## Tests

Use Node 24 and the local stack above. The integration tests write temporary data, create a second local tenant and remove the test users and active resources. The tenant and soft-deleted history remain. Run these against a disposable local workspace.

```sh
cd skipper/skipper/ui/frontend
npm ci
npm test
npx playwright install chromium
npm run test:integration
```

The application, build tools and tests share one npm lockfile. [Unit tests](tests/unit.ts) and integration tests use [the same strict TypeScript configuration](tsconfig.tests.json) and compile into `dist/tests/`. The integration suite runs [Chromium](tests/browser.ts) and [direct requests through Skipper](tests/proxy.ts) from a Git checkout. Set `UI_SCREENSHOTS` to an existing absolute directory to capture representative Chromium screenshots.

The standard Skipper Django suite discovers the [workspace tests](../tests/test_workspace.py) and [route inventory test](../tests/test_routes.py) under `skipper.ui.tests`. Review changes to [the inventory](../tests/routes.txt) alongside the affected UI workflows.

The browser test expires its own Django session in the database with a form open. Tests use the default local account and ports unless you export `SKIPPER_PROXY_OUTSIDE_PORT` for a custom proxy port.

## Coverage by workflow

The resolver snapshot includes 145 distinct paths, including 41 external-ID aliases. Routes are normalized across Django regex parameters and renderer suffixes. The method list reflects view declarations. Django and Skipper can further constrain actual requests. This inventory detects route drift and does not prove that every action has been exercised.

| UI location | Operations |
| --- | --- |
| Dataseries → Data series | Name, external ID and storage filters, creation, details, editing and deletion. Relationships use canonical links after lookup. |
| Schema and indexes | String, text, float, boolean, timestamp, JSON, image and file facts, dimensions linked to series, required flags and ordered index targets. |
| Records and history | Typed create, partial edits, replacements, delete, linked point lookup, upload and signed download, field selection, conditions, changes since, snapshots and record versions. |
| Bulk actions | Multi-record entry, multipart batches, CSV templates and imports, background submission, external ID checks. |
| Consumers | Webhook configuration, headers, retry settings and filtered delivery events with detail and deletion. |
| Settings and storage | Retention, storage changes, cube SQL, view creation, history and metadata pruning, truncation, storage inspection, preview and permanent cleanup of deleted series. |
| Flow | Engines, permissions, secrets, HTTP endpoints, literal GET links and the system engine. |
| Common | Tenant users, groups, memberships, permission assignments, API tokens and JWT operations. |
| About NF Compose | License and open source licenses. |
| Core | Tenants and system users. |
| Health | Subsystem detail and deletion. |
| Task | Queue inspection and the task dashboard. |
| Debug | Telemetry. |

Discovery roots, login success redirects, preflight handlers and internal authorization subrequests serve infrastructure. Engine-specific interfaces and arbitrary dynamic endpoint payloads belong to the upstream service. Skipper continues to authorize and route them. The UI does not guess schemas for third-party services.

## Screenshots

[Sign in](screenshots/login.png) · [API modules](screenshots/modules.png) · [Inline validation](screenshots/validation.png) · [Draft confirmation](screenshots/discard.png) · [Records](screenshots/records.png) · [Inline editing](screenshots/form.png) · [Nested filters](screenshots/filters.png) · [Filter DSL](screenshots/dsl.png) · [Schema](screenshots/schema.png) · [History](screenshots/history.png) · [Storage](screenshots/storage.png) · [Cleanup preview](screenshots/deleted-series.png) · [Series permissions](screenshots/series-grants.png)
