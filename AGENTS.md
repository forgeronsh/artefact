# quickapp: instructions for agents

An engine for personal HTML apps with data, realtime and MCP on Cloudflare

Run `./scripts/check` before every commit: the CI runs the same script, and the git hooks
(`pre-commit install`) run it before a push.

- Everything is in English: code, comments, documentation.
- Commit messages and pull request titles are Conventional Commits: they tell what a release holds and which number it takes.
- Never commit a secret. Pin exact versions and commit the lockfile.
- No GPL, AGPL or LGPL dependency: the dependency review of a pull request refuses them.
- `CLAUDE.md` is one line, `@AGENTS.md`: edit this file, not that one.

## Where things are

- `docs/` the white paper, the architecture and the rest of the documentation.
- `.prototools` the pinned versions of the tools (proto); `scripts/setup` installs them and the git hooks.
- `scripts/lint`, `scripts/test`, `scripts/build` the steps of the CI; `scripts/check` runs them all (the heavy tier). The CI runs a light tier on a pull request into a delivery branch (`delivery/*`) or a draft: `CHECK_TIER=light CHECK_BASE=<base branch> ./scripts/lint` and `./scripts/test` check the same locally; `scripts/banner.py` redraws `assets/banner.svg` and `assets/banner.png`.
- `.copier-answers.yml` the answers this repository was made from (`forgeronsh/template`, Copier). `copier update` brings the template's later versions; never edit the file by hand (skill `template`).

## TypeScript

- Bun is the package manager and runs the scripts; moon runs the tasks of each project (`moon.yml`). Versions are pinned in `.prototools` and the root `package.json`, exactly, with no `^` or `~`.
- `packages/*` are libraries, never compiled: `exports` points at `src/*.ts`. `apps/*` are deployables; an app never imports another app.
- A new package or app: a `package.json` (`"private": true`, `workspace:*` for the packages it imports), a `moon.yml`, a `tsconfig.json` that extends `@quickapp/tsconfig/base.json`, and its line in `docs/ARCHITECTURE.md`.
- A package imports only what its `package.json` declares (Bun's isolated install enforces it). Import rules are in `.dependency-cruiser.cjs`.
- Tests sit next to the code: `src/**/*.test.ts`, run by vitest.
- After a change: `bun run format` (oxfmt). `bun run check` is the whole check: types, lint, format, tests, knip, import rules.

## Cloudflare

- `apps/worker` is the Worker: `wrangler.jsonc` is its configuration (bindings, compatibility date), `src/index.ts` its entry, `src/app.ts` the Hono routes.
- No Node module (`node:*`) in the Worker's code: dependency-cruiser refuses it.
- Tests call the Hono app directly (`app.request`), without workerd: they stay fast.
- `bun run dev` runs it locally. Nothing is deployed without the owner's explicit request (`bun run --cwd apps/worker deploy`).
