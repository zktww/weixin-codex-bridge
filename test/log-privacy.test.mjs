import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { BridgeDaemon } from "../dist/daemon.js";
import { loadConfig, saveConfig } from "../dist/config.js";
import { getUpdates } from "../dist/weixin.js";

const peer = "private-peer-fixture";
const otherPeer = "private-unlisted-fixture";
const prompt = "private-message-fixture";
const reply = "private-response-fixture";
const contextToken = "private-context-fixture";
const rpc = "private-rpc-fixture";
const message = (from_user_id) => ({
  from_user_id, context_token: contextToken,
  item_list: [{ type: 1, text_item: { text: prompt } }, { type: 99 }]
});

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bridge-privacy-"));
  const previous = Object.fromEntries(
    ["CODEX_WEIXIN_STATE_DIR", "CODEX_WEIXIN_CAPTURE_RAW", "CODEX_WEIXIN_FOREGROUND"].map((key) => [key, process.env[key]])
  );
  process.env.CODEX_WEIXIN_STATE_DIR = dir;
  delete process.env.CODEX_WEIXIN_CAPTURE_RAW;
  delete process.env.CODEX_WEIXIN_FOREGROUND;
  const config = loadConfig();
  config.weixin.token = "fixture-token";
  config.security.allowFrom = [peer];
  config.desktopMirror.enabled = false;
  config.desktopIndex.autoRegister = false;
  saveConfig(config);
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return { dir, config };
}

test("raw message capture is off by default; opt-in captures only allowlisted peers", async (t) => {
  const { dir, config } = setup(t);
  t.mock.method(globalThis, "fetch", async () => Response.json({ msgs: [message(peer), message(otherPeer)] }));
  const normal = await getUpdates(config);
  assert.equal(normal.messages.length, 1);
  assert.equal(normal.messages[0].text, prompt);
  assert.deepEqual(normal.rawCaptureFiles, []);
  assert.equal(fs.existsSync(path.join(dir, "inbound-raw")), false);
  process.env.CODEX_WEIXIN_CAPTURE_RAW = "1";
  const diagnostic = await getUpdates(config);
  assert.equal(diagnostic.rawCaptureFiles.length, 1);
  const [file] = diagnostic.rawCaptureFiles;
  assert.equal(path.basename(file).includes(peer), false);
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).from_user_id, peer);
  if (process.platform !== "win32") assert.equal(fs.statSync(file).mode & 0o777, 0o600);
});

test("the running daemon logs status, not message bodies, RPC data, errors or paths", { timeout: 3000 }, async (t) => {
  const { dir, config } = setup(t);
  const daemon = new BridgeDaemon();
  // Prevent the test daemon's process handlers from affecting the test runner.
  const realOn = process.on;
  t.mock.method(process, "on", (event, listener) => (
    ["uncaughtException", "unhandledRejection", "SIGTERM", "SIGINT"].includes(event)
      ? process : realOn.call(process, event, listener)
  ));
  t.mock.method(daemon.codex, "initialize", async () => {});
  t.mock.method(daemon.codex, "startThread", async () => "private-thread-fixture");
  t.mock.method(daemon.codex, "sendTurn", async (threadId, text) => {
    assert.equal(text, prompt);
    for (const ev of ["rpcRequest", "rpcResponse", "stderr", "debug"]) daemon.codex.emit(ev, rpc);
    return { threadId, text: reply, images: [] };
  });
  t.mock.method(daemon, "loadCapabilities", async () => {});
  t.mock.method(daemon, "resolveSessionFile", () => null);
  t.mock.method(daemon, "processDesktopMirror", async () => { throw new Error(rpc); });
  const outgoing = [];
  let polls = 0;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url.pathname.endsWith("/getupdates")) {
      if (++polls === 1) return Response.json({ msgs: [message(peer)] });
      await daemon.stop();
      return Response.json({ msgs: [] });
    }
    outgoing.push(options.body);
    return Response.json({});
  });
  await daemon.run();
  assert.ok(outgoing.some((body) => body.includes(reply)));
  const log = fs.readFileSync(config.logFile, "utf8");
  assert.match(log, /desktop mirror initial scan failed/);
  assert.match(log, /received weixin message/);
  assert.match(log, /codex response sent/);
  for (const value of [peer, prompt, reply, rpc, contextToken, "private-thread-fixture", process.cwd(), dir]) {
    assert.ok(!log.includes(value), "a private fixture made it into the daemon log");
  }
  if (process.platform !== "win32") assert.equal(fs.statSync(config.logFile).mode & 0o777, 0o600);
});
