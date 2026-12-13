<p align="center">
  <img src="assets/banner.svg" alt="quickapp" width="100%" />
</p>

<p align="center">
  <strong>An engine for personal HTML apps with data, realtime and MCP on Cloudflare</strong><br />
  <sub>Your own artifacts: apps written by your assistant, living on your Cloudflare account.</sub>
</p>

<p align="center">
  <a href="https://github.com/forgeronsh/quickapp/actions/workflows/ci.yml"><img src="https://github.com/forgeronsh/quickapp/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/forgeronsh/quickapp/releases"><img src="https://img.shields.io/github/v/release/forgeronsh/quickapp?style=flat-square&labelColor=0a0a0a&color=2e2e2e&label=version" alt="Version" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/forgeronsh/quickapp?style=flat-square&labelColor=0a0a0a&color=2e2e2e" alt="License" /></a>
  <a href="https://scorecard.dev/viewer/?uri=github.com/forgeronsh/quickapp"><img src="https://img.shields.io/ossf-scorecard/github.com/forgeronsh/quickapp?style=flat-square&labelColor=0a0a0a&color=2e2e2e&label=openssf+scorecard" alt="OpenSSF Scorecard" /></a>
</p>

<p align="center">
  <a href="docs/white-paper.md">White paper</a> ·
  <a href="docs/README.md">Docs</a> ·
  <a href="docs/ARCHITECTURE.md">Architecture</a> ·
  <a href="CONTRIBUTING.md">Contributing</a> ·
  <a href="SECURITY.md">Security</a>
</p>

## About

quickapp is an engine you deploy to your own Cloudflare account in one command. It hosts small HTML apps, the data they keep and live updates between their viewers, and exposes an MCP server through which an assistant such as Claude builds, edits, previews and operates them. A hub, installable on a phone, shows your apps, their versions, their data and who can reach them. It copies the contract of Claude artifacts, and adds what they lack: your data on your account, access from outside, scheduled jobs, any MCP client. It is not a multi-tenant platform, a framework or a visual editor.

Status: design. The thesis is in the [white paper](docs/white-paper.md), the layout in [ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Getting started

```bash
./scripts/setup   # the tools of .prototools (proto), the packages (bun install) and the git hooks (pre-commit)
./scripts/check   # what the CI checks
```

Run the Worker locally with `bun run dev` (Wrangler, on <http://localhost:8787>).

Prerequisites, conventions and the full check are in [CONTRIBUTING.md](CONTRIBUTING.md).

## Contributing

Contributions go through pull requests to `main`. Read the [contributing guide](CONTRIBUTING.md) and the [code of conduct](CODE_OF_CONDUCT.md) first.

## Security

Found a vulnerability? Do not open a public issue: report it privately as the [security policy](SECURITY.md) explains.

## License

Apache-2.0. See [LICENSE](LICENSE).
