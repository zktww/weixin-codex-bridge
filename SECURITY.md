# Security

weixin-codex-bridge is an experimental local bridge between a personal Weixin session and Codex running on the same computer.

## Supported Versions

Only the latest `main` branch and the latest npm release are considered for security fixes while the project is in alpha.

## Reporting a Vulnerability

Please do not publish sensitive tokens, personal Weixin identifiers, local filesystem paths, or Codex session logs in public issues.

Open a GitHub issue with a minimal description and redact:

- Weixin bot tokens and context tokens.
- `~/.weixin-codex/config.json` values.
- `~/.codex` session contents.
- Personal workspace paths where possible.

## Security Model

- Only allowlisted Weixin users can control Codex.
- Codex approvals are routed to the Weixin peer bound to the thread, or to configured admin peers when no peer can be inferred.
- Weixin-created threads can only use configured cwd roots.
- The daemon does not install itself as a system service by default.

Review the README before exposing the bridge beyond a personal trusted environment.

Daemon logs contain operational events only by default. Raw inbound capture is disabled unless explicitly enabled for local diagnosis. Older logs and capture files are not removed on upgrade and may contain sensitive data.
