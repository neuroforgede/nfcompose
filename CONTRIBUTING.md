# How to setup for development

```
bash setup_devenv.sh
```

## Frontend development

After setup, start **Run Everything** in VS Code. This runs the API, Celery, the task dashboard and the UI asset watcher. Open [NF Compose](http://localhost:6033/ui/). The **Run Frontend** task rebuilds the TypeScript and CSS and runs Django’s static collection.

For a terminal session, use `bash devenv/ui.sh` from the repository root. See the [frontend guide](skipper/skipper/ui/frontend/README.md) for the architecture, formatting, browser tests and API inventory. Keep resource changes in sync with the REST serializers and permissions. Update the inventory after reviewing the corresponding UI and proxy tests.

# How to upgrade the devenv

```
bash kill_devenv.sh
bash setup_devenv.sh
```

# How to recreate the devenv if something is broken in your db

```
bash kill_devenv.sh
```

Next, delete all directories under dev-files. BUT DO NOT DELETE the .gitignore.

```
bash setup_devenv.sh
```