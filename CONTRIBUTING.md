# Contributing

Thanks for taking a look at weixin-codex-bridge.

This project is experimental and touches local Codex state plus a personal Weixin session, so small, focused changes are preferred.

## Development

```bash
npm install
npm run verify
```

For local bridge testing:

```bash
export CODEX_WEIXIN_STATE_DIR="$PWD/.local-state"
node dist/cli.js init --cwd /path/to/workspace --adapter app-server
node dist/cli.js login-weixin
node dist/cli.js start --foreground
```

## Pull Requests

- Keep behavioral changes scoped.
- Update `README.md` when commands, config, or security behavior changes.
- Run `npm run verify` before opening a PR.
- Do not commit local state, tokens, logs, `.local-state`, `node_modules`, or generated tarballs.

## Compatibility Notes

The default adapter uses Codex app-server experimental APIs. Please include the Codex version and platform when reporting compatibility issues.
