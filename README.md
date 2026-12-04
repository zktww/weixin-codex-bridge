# weixin-codex-bridge

把个人微信消息桥接到本机 Codex 的实验项目。目标是让用户可以像安装
`@tencent-weixin/openclaw-weixin-cli` 一样，安装一个本机桥接包，扫码登录自己的微信，
然后通过微信控制自己电脑上的 Codex。

> 当前实现使用 Codex CLI 暴露的 `app-server` / `remote-control` 相关实验接口作为主线。
> 这些能力由官方 Codex CLI 提供，但标记为 experimental；因此本项目会保留 CLI fallback，
> 并在版本升级时做兼容检测。

## 项目原理

整体链路如下：

```text
个人微信
  -> Weixin HTTP JSON API
  -> weixin-codex bridge daemon
  -> Codex app-server JSON-RPC
  -> 本机 Codex thread / turn
  -> 微信回复
```

微信侧参考 OpenClaw 微信插件的方式：

1. 扫码登录，拿到 bot token。
2. 使用 `getupdates` 长轮询收取新消息。
3. 将微信文本消息转成 bridge 内部的 inbound message。
4. 使用 `sendmessage` 将 Codex 回复发回微信。

Codex 侧有两种 adapter：

1. `app-server` adapter，默认方案。
   - 通过 `codex app-server --stdio` 启动本机 JSON-RPC 服务。
   - 使用 `thread/list`、`thread/start`、`thread/resume`、`turn/start` 等结构化接口。
   - 监听 `item/agentMessage/delta`、`turn/completed`、审批请求等事件。
   - 更适合让 Codex Desktop 回显/读取同一套 thread 历史。

2. `cli` adapter，备用方案。
   - 通过 `codex exec` 运行一次性任务。
   - 实现简单，但不适合实时回显，也不适合作为长期稳定主线。

## 和直接控制 Codex CLI 的对比

| 方案 | 优点 | 缺点 | 推荐用途 |
| --- | --- | --- | --- |
| 微信 -> Codex CLI | MVP 快，依赖少 | 需要解析终端输出；Desktop 回显不稳定；审批难处理 | fallback / demo |
| 微信 -> Codex app-server | 结构化协议；线程/turn/审批都可表达；更接近 Desktop | experimental，需做版本兼容 | 默认主线 |

## 前置要求

- Node.js 22 或更高版本。
- 本机已安装并可运行 Codex CLI。默认命令为 `codex`，也可以通过 `CODEX_BIN=/path/to/codex` 指定。
- 已在本机完成 Codex 登录，并能在目标工作目录正常使用 Codex。
- 可以扫码登录的个人微信。
- 如果需要 Codex Desktop 会话列表回显，请确保本机已安装 Codex Desktop，并理解该能力会写入
  `~/.codex/.codex-global-state.json` 和 `~/.codex/state_5.sqlite` 的本地索引。

## 安装

本地开发：

```bash
npm install
npm run build
node dist/cli.js help
```

发布后可以不安装，直接用 `npx`：

```bash
npx -y @zk-experiment/weixin-codex-bridge help
npx -y @zk-experiment/weixin-codex-bridge init --cwd /path/to/workspace
npx -y @zk-experiment/weixin-codex-bridge login-weixin
npx -y @zk-experiment/weixin-codex-bridge start
```

也可以全局安装后使用 `codex-weixin` 命令：

```bash
npm install -g @zk-experiment/weixin-codex-bridge
codex-weixin help
codex-weixin init --cwd /path/to/workspace
codex-weixin login-weixin
codex-weixin start
```

如果要强制使用 CLI fallback：

```bash
codex-weixin init --adapter cli --cwd /path/to/workspace
```

## 快速开始

本地开发时可以直接在项目目录运行：

```bash
cd /path/to/weixin-codex-bridge
npm install
npm run build
export CODEX_WEIXIN_STATE_DIR="$PWD/.local-state"
node dist/cli.js init --cwd /path/to/workspace --adapter app-server
node dist/cli.js login-weixin
node dist/cli.js doctor
node dist/cli.js start --foreground
```

发布后使用时：

```bash
npx -y @zk-experiment/weixin-codex-bridge init --cwd /path/to/workspace --adapter app-server
npx -y @zk-experiment/weixin-codex-bridge login-weixin
npx -y @zk-experiment/weixin-codex-bridge doctor
npx -y @zk-experiment/weixin-codex-bridge start --foreground
```

下文为了简洁统一使用 `codex-weixin`。如果没有全局安装，请把 `codex-weixin` 替换为：

```bash
npx -y @zk-experiment/weixin-codex-bridge
```

启动后，在已授权微信里发送：

```text
/status
请列出当前工作目录下的一级文件和目录
```

正常情况下，微信会先收到 `Codex is working...`，随后收到 Codex 的最终回复。

## 使用指南

### 1. 初始化配置

```bash
codex-weixin init --cwd /Users/me/project --adapter app-server
```

配置默认保存在：

```text
~/.weixin-codex/config.json
```

可通过环境变量修改状态目录：

```bash
CODEX_WEIXIN_STATE_DIR=/path/to/state codex-weixin status
```

也可以用实例名隔离多个微信账号或多个项目：

```bash
codex-weixin --instance work init --cwd /Users/me/project
codex-weixin --instance work login-weixin
codex-weixin --instance work start
```

实例状态会保存到：

```text
~/.weixin-codex/instances/work/
```

`--cwd` 会自动加入允许的工作目录根。微信端 `/new [cwd]` 只能使用这些根目录及其子目录，
避免远程消息把 Codex 切到任意本机路径。可以用本机命令维护白名单：

```bash
codex-weixin allow-cwd /Users/me/another-project
codex-weixin disallow-cwd /Users/me/another-project
```

默认情况下，微信新建的 Codex 会话会自动进入 Codex Desktop 会话列表。也可以在初始化时显式指定：

```bash
codex-weixin init --cwd /Users/me/project --adapter app-server --desktop-index auto
```

已有配置可以随时开启或关闭：

```bash
codex-weixin desktop-index auto on
codex-weixin desktop-index auto off
```

### 2. 登录微信

```bash
codex-weixin login-weixin
```

终端会显示二维码，用手机微信扫码确认。扫码用户会自动加入 allowlist。

也可以手动添加允许控制 Codex 的微信用户：

```bash
codex-weixin allow <weixin-user-id>
codex-weixin disallow <weixin-user-id>
```

默认只有对应 thread 绑定的微信用户可以审批该 thread 的 Codex 请求。需要让某个微信用户
处理无法归属到具体 thread 的审批时，可以把它设为管理员：

```bash
codex-weixin admin <weixin-user-id>
codex-weixin unadmin <weixin-user-id>
```

### 3. 启动 bridge

后台启动：

```bash
codex-weixin start
```

前台调试：

```bash
codex-weixin start --foreground
```

查看状态：

```bash
codex-weixin status
codex-weixin logs
codex-weixin doctor
codex-weixin capabilities
```

`capabilities` 会读取 Codex app-server 的 `modelProvider/capabilities/read`，显示当前 provider
是否支持 `imageGeneration`、`webSearch`、`namespaceTools`。生图能力取决于这里的
`imageGeneration=true`，不会因为主模型名是某个文本模型就自动切到某个图片模型。

建议首次启动前先运行：

```bash
codex-weixin doctor
codex-weixin capabilities
```

如果 `capabilities` 失败，通常说明当前 Codex CLI 不支持 app-server capability 接口、
Codex 未登录、`CODEX_BIN` 指向错误，或 Codex 本地状态不可写。

### 4. 可选：注册到 Codex Desktop 会话列表

Codex `app-server` 创建的 thread 会写入 `~/.codex/sessions`，但 Codex Desktop 的侧边栏
还维护了一个独立索引文件：

```text
~/.codex/.codex-global-state.json
```

因此微信创建的会话可能已经存在于 sessions 目录，却不会立即出现在 Desktop 会话列表。
本项目支持两种方式：

1. 自动注册。默认开启，daemon 在微信首次创建 Codex thread 时自动写入 Desktop 索引，
   并通过 Codex app-server 的 `thread/name/set` 刷新 Desktop/App 内部线程标题索引。
   每次微信 turn 完成后也会刷新 Desktop 本地 `state_5.sqlite` 中的
   `updated_at`、`updated_at_ms`、`title`、`preview`，并把该 thread 移到
   `pinned-thread-ids` / `projectless-thread-ids` 前面，方便 Desktop 会话列表显示最新消息。
   当前 Codex Desktop 对桥接会话的稳定可见入口是置顶列表，因此自动注册会同时写入
   `pinned-thread-ids`；取消置顶后，Desktop 可能不再在普通会话列表展示该桥接会话。
2. 手动注册。适合调试、迁移旧会话，或不希望 daemon 自动修改 Desktop 状态的用户。

自动注册默认开启，也可以手动开启：

```bash
codex-weixin desktop-index auto on
codex-weixin start
```

手动注册：

```bash
codex-weixin desktop-index status
codex-weixin desktop-index add
```

也可以指定 thread 或微信用户：

```bash
codex-weixin desktop-index status <thread-id>
codex-weixin desktop-index add --peer <weixin-user-id>
codex-weixin desktop-index add <thread-id> --title "微信 Codex 会话"
codex-weixin desktop-index remove <thread-id>
```

`status` 只读检查；`add` / `remove` 会修改 `.codex-global-state.json`，并先创建备份：

```text
~/.codex/.codex-global-state.json.weixin-codex-<timestamp>.bak
```

如果不希望 bridge 自动修改 Codex Desktop 索引或自动置顶，可以执行 `codex-weixin desktop-index auto off`。
如果 Desktop 侧边栏没有立即刷新，请重启或刷新 Codex Desktop。该索引格式属于 Codex Desktop
内部状态，未来版本可能变化。

### 5. 关闭 bridge

用户可以随时关闭本机常驻进程：

```bash
codex-weixin stop
```

重启：

```bash
codex-weixin restart
```

默认不会安装开机自启服务，也不会在用户不知情的情况下常驻。后续如增加
`daemon install` / `daemon enable`，也应保持“显式安装、显式启用、显式停止”的原则。

### 6. 微信命令

在已授权微信里发送：

```text
/help
/status
/threads
/new [cwd]
/use <thread-id>
/interrupt
/cancel
取消
/prompt-start
/prompt-done
/prompt-cancel
/approve <id>
/deny <id>
```

普通文本消息会被发送给当前微信用户绑定的 Codex thread。首次发送时会自动创建 thread。

多消息缓冲适合把多段文本合并成一次 Codex 请求：

```text
/prompt-start
第一段需求
第二段需求
/prompt-done
```

中文别名：

```text
开始输入
发送
取消输入
```

本机也可以向 daemon 注入一条文本消息，适合脚本或定时任务：

```bash
codex-weixin inject --text "请总结当前项目状态"
codex-weixin inject --peer <weixin-user-id> --text "请检查构建日志"
```

bridge 会把 Codex 回复发回对应微信用户。如果未指定 `--peer`，默认使用 allowlist 中的第一个用户。

### 7. 图片消息

bridge 支持微信图片输入。收到 `image_item` 后会：

1. 仅处理白名单用户的图片，并下载图片密文。
2. 解密后保存到 `stateDir/inbound-media/`，通过 Codex app-server 的 `localImage` 输入传给 Codex。
3. 默认不保存原始消息 JSON。

默认 daemon 日志和前台输出只记运行事件，不记录微信消息正文、用户 ID、RPC 内容、本地路径或原始报错。升级不会删除旧日志和旧抓包文件，分享诊断前请检查这些文件。

如果图片没有附带文字，默认 prompt 为：

```text
请分析这张图片。
```

只有需要排查消息结构时，才停止已有 daemon 并临时开启原始消息采集：

```bash
codex-weixin stop
CODEX_WEIXIN_CAPTURE_RAW=1 codex-weixin start --foreground
```

采集只针对白名单用户的非纯文本消息，会保存到 `stateDir/inbound-raw/`。抓包可能含身份标识、媒体参数和上下文凭据，不要上传；排查后关闭采集并按需清理。查询已有抓包：

```bash
codex-weixin raw-messages
codex-weixin download-raw-media <raw-json-file>
```

图片输入已可传给 Codex。是否能让 Codex 直接生成图片，取决于当前 Codex provider 的
`imageGeneration` capability。

### 8. 图片回复到微信

bridge 实验支持把 Codex 产生的本地图片发回微信。支持来源：

- Codex app-server 的 `imageGeneration.savedPath`
- Codex app-server 的 `imageView.path`
- 最终回复文本里的本地 Markdown 图片：`![name](/absolute/path.png)`
- 最终回复文本里的本地图片路径：`./outputs/demo.png`

发送流程：

1. 读取本地图片。
2. 使用随机 AES-128-ECB key 加密图片。
3. 调用 `ilink/bot/getuploadurl` 获取 CDN 上传参数。
4. 上传加密图片到微信 CDN。
5. 使用 `sendmessage` 的 `image_item` 发回微信。

该能力依赖微信 iLink `getuploadurl` / CDN 上传协议，字段兼容性可能随微信接口变化。
如果发送失败，daemon 日志只记录失败事件，不记录上传请求或响应。

可以直接测试本机图片发送：

```bash
codex-weixin send-image --peer <weixin-user-id> ./outputs/demo.png
```

微信端也可以直接发送本机图片路径，bridge 会绕过 Codex，直接上传图片到微信：

```text
/send-image /Users/me/Downloads/demo.png
将这张图片发送给我/Users/me/Downloads/demo.png
```

### 9. Codex Desktop 回复镜像到微信

默认开启 `desktopMirror`。当微信用户绑定的 Codex thread 在 Codex Desktop 中继续对话时，
bridge 会轮询该 thread 对应的 `~/.codex/sessions/*.jsonl`，发现新的 `task_complete`
后把最终回复推送到绑定的微信用户。

bridge 会持久保存 `threadId -> weixin peerId` 绑定。新建或 `/use` 的 thread 会自动绑定；
旧的 Codex Desktop 会话可以手动绑定：

```bash
codex-weixin bind-thread <thread-id> --peer <weixin-user-id>
```

也可以在加入 Desktop 会话列表时同时绑定：

```bash
codex-weixin desktop-index add <thread-id> --peer <weixin-user-id>
```

可以用本机命令检查 mirror 是否绑定到正确的 Codex session 文件：

```bash
codex-weixin mirror-status
```

首次验证 Desktop 镜像可以按这个顺序操作：

1. 从微信发送一条普通消息，等待 Codex 回复。
2. 打开 Codex Desktop，找到对应的置顶 `Weixin Codex: ...` 会话。
3. 在 Codex Desktop 里继续向该会话提问。
4. 保持 bridge daemon 运行，等待 Desktop 回复自动推送到微信。

注意：

- daemon 启动时会把已有历史定位到文件末尾，不会把旧回复批量补发到微信。
- mirror 只有在微信文本/图片发送成功后才推进本地 offset；如果推送失败，下次轮询会重试。
- mirror 会复用该微信用户最近一次消息的 `context_token` 推送 Desktop 回复；如果长期没有从微信端发过消息，先发一次
  `/status` 可刷新该 token。
- 从微信进入 bridge 的 turn 不会被镜像重复发送，仍由原有链路直接回微信。
- 当前实现镜像文本最终回复，并会尝试发送回复中发现的本地图片；文件仍未实现。

## 审批模型

Codex 请求执行命令、修改文件或提升权限时，bridge 会把审批请求发到微信：

```text
Approval required: 0001
Command approval requested:
npm install

Reply /approve 0001 or /deny 0001
```

用户回复：

```text
/approve 0001
```

或：

```text
/deny 0001
```

bridge 会将决定回传给 Codex app-server。CLI fallback 暂不支持结构化审批。

## 安全设计

默认策略：

- 只有 allowlist 中的微信用户可以控制 Codex。
- 微信端 `/new [cwd]` 只能使用 `security.allowedCwds` 中的目录及其子目录。
- 审批默认绑定到发起该 thread 的微信用户；无法归属到 thread 的审批只发送给 `security.adminPeers`。
- 默认使用 `app-server` adapter 和 Codex 自身审批机制。
- 默认不允许微信端远程停止 daemon；需要本机执行 `codex-weixin stop`。
- 默认不安装系统服务，不开机自启。
- 默认自动注册微信新建的 Codex 会话到 Codex Desktop 会话列表；可通过
  `codex-weixin desktop-index auto off` 关闭。
- 配置和 token 保存到 `~/.weixin-codex/config.json`，文件权限尽量使用 `0600`。

可选开启微信端停止：

```json
{
  "security": {
    "allowStopFromWeixin": true
  }
}
```

开启后可在微信发送：

```text
/stop-bridge
```

## 配置示例

配置文件默认位于 `~/.weixin-codex/config.json`。常见字段如下：

```json
{
  "adapter": "app-server",
  "codexBin": "codex",
  "defaultCwd": "/Users/me/project",
  "approvalPolicy": "on-request",
  "security": {
    "allowFrom": ["<weixin-user-id>"],
    "adminPeers": [],
    "allowedCwds": ["/Users/me/project"],
    "allowStopFromWeixin": false
  },
  "desktopIndex": {
    "autoRegister": true,
    "titlePrefix": "Weixin Codex"
  },
  "desktopMirror": {
    "enabled": true,
    "pollIntervalMs": 3000
  }
}
```

不建议手动编辑 `weixin.token`。如果微信 token 失效，请重新执行：

```bash
codex-weixin login-weixin
```

## 故障排查

### 微信没有回复

1. 查看 daemon 是否在运行：

```bash
codex-weixin status
```

2. 前台启动查看实时日志：

```bash
codex-weixin start --foreground
```

3. 查看最近日志：

```bash
codex-weixin logs
```

如果看到 `Weixin is not logged in`，重新执行 `codex-weixin login-weixin`。如果看到
`blocked unauthorized peer`，说明当前微信用户不在 allowlist，需要本机执行
`codex-weixin allow <weixin-user-id>`。

### Codex 没有开始工作

先运行：

```bash
codex-weixin doctor
codex-weixin capabilities
```

如果 `codex bin` 失败，确认 `codex --version` 是否可运行，或设置：

```bash
CODEX_BIN=/Applications/Codex.app/Contents/Resources/codex codex-weixin doctor
```

如果 `capabilities` 或 app-server 初始化失败，确认 Codex 已登录、`~/.codex` 可写，并尝试在本机终端直接运行一次 Codex。

### Codex Desktop 会话列表没有显示

先检查 Desktop 索引状态：

```bash
codex-weixin desktop-index status
codex-weixin mirror-status
```

当前 Codex Desktop 对桥接会话最稳定的入口是置顶列表。本项目自动注册时会写入
`pinned-thread-ids`；如果用户在 Desktop 里取消置顶，该会话可能不会继续出现在普通列表。
可以手动恢复：

```bash
codex-weixin desktop-index add --peer <weixin-user-id>
```

如果 Desktop 仍未刷新，重启 Codex Desktop。

### Desktop 回复没有推送到微信

确认 daemon 一直在运行，并检查绑定：

```bash
codex-weixin mirror-status
```

如果 `hasLastContextToken=false`，先从微信发送一次 `/status` 刷新上下文 token。
如果 `file=null`，说明 bridge 尚未找到该 thread 对应的 `~/.codex/sessions/*.jsonl`，
可以先在 Codex Desktop 中打开并发送一条消息后再检查。

### 图片发送失败

如果 daemon 日志显示图片发送失败，可以先验证文本链路和图片输入链路，再单独测试本机图片发送：

```bash
codex-weixin send-image --peer <weixin-user-id> /absolute/path/to/image.png
```

手动诊断命令可能显示详细报错，分享前请移除敏感参数。

### 生图请求没有产出图片

先看 capability：

```bash
codex-weixin capabilities
```

只有 `imageGeneration=true` 时，Codex app-server 才声明当前 provider 支持生图。bridge 不会根据
`model = "gpt-5.5"` 之类的主模型名自动切换到图片模型。

## 当前能力

- 微信扫码登录。
- 微信长轮询收文本消息。
- 微信文本回复。
- 微信长回复分段发送、发送重试、同一用户回复串行化，降低乱序和发送失败概率。
- Codex app-server thread 创建、恢复、列出。
- Codex Desktop 中已绑定 thread 的文本最终回复镜像到微信。
- Codex Desktop 中已绑定 thread 的本地图片输出会尝试镜像到微信。
- Codex provider capabilities 检查：`codex-weixin capabilities`。
- Codex turn 执行和回复收集。
- Codex 审批请求转发到微信。
- 本机 daemon start / stop / restart / status / logs / doctor。
- 多实例状态隔离：`--instance <name>`。
- 多消息缓冲：`/prompt-start` / `/prompt-done`。
- 本机文本注入：`codex-weixin inject --text ...`。
- CLI fallback adapter。

## 免责声明

本项目不是 OpenAI 官方项目，也不是腾讯官方项目。它基于用户本机已安装的 Codex CLI
和个人微信授权工作。Codex app-server / remote-control 当前属于 experimental 能力，
升级 Codex 后可能需要同步升级本桥接包。
