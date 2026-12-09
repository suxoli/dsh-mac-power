# 电源与睡眠

`dsh-mac-power` 在 DSH 会话标题栏右侧常显一个电源胶囊，点开后直接切换这台 Mac 的熄屏、系统睡眠与合盖行为，不必再打开「系统设置 → 电池」或手敲 `pmset`。

## 何时用

- 晚上挂机下载、跑长任务：切「常亮」——屏幕不熄、系统不睡、合盖继续跑，而且开盖不锁屏。
- 白天正常办公：切「日常」——5 分钟熄屏、10 分钟睡眠、合盖即睡。
- 想更省电：切「省电」——2 分钟熄屏、5 分钟睡眠。
- 只想临时撑一会儿：用「临时保持唤醒」30 分钟 / 1 小时 / 2 小时，不修改任何系统设置。
- 改错了或临时用一下：点「撤销上次修改」回到改动前的完整状态；也可以「存为基准」记住一套常用配置，随时「恢复基准」。

## 预设

| 预设 | 熄屏 | 系统睡眠 | 合盖 |
|---|---|---|---|
| 常亮 | 从不 | 从不 | 保持运行 |
| 日常 | 5 分钟 | 10 分钟 | 正常睡眠 |
| 省电 | 2 分钟 | 5 分钟 | 正常睡眠 |

预设同时作用于「电源适配器」和「电池」两种供电；「精细调节」里的三个下拉框分别对应熄屏时间、系统睡眠时间和合盖行为，选中立即生效。

> 早期版本的「不睡」在「合盖熄屏但不锁屏」的要求下与「常亮」完全一致，已合并。

## 合盖熄屏但不锁屏

`disablesleep 1`（合盖保持运行）只阻止系统睡眠，macOS 不会主动关掉面板背光；而让显示器休眠会触发锁屏策略，直接改亮度又会覆盖自动亮度。

因此合盖守护改用**纯黑覆盖窗口**：

- 每 1 秒读一次 `ioreg` 的 `AppleClamshellState`；
- 合盖且 `SleepDisabled 1` 时，启动一个屏幕保护层级的无边框纯黑窗口盖住内建屏；
- 显示器保持点亮，亮度和自动亮度都不动，锁屏/屏保不会触发；
- 开盖杀掉黑幕窗口，桌面立即恢复；守护退出时也会清理；
- 外接显示器在线时跳过；
- 面板的「合盖黑屏」开关关闭时（`config` 里 `shade=off`）不启动黑幕，合盖后桌面仍然可见，适合远程控制；系统与显示器都保持运行。

远程连接时如果画面已经是黑的，可在 SSH / 终端执行：

```bash
echo 'shade=off' > ~/Library/Application\ Support/DSHMacPower/config
pkill -f dsh-shade
```

守护会在 1 秒内撤掉黑幕。

守护是用户级 LaunchAgent（`com.dsh.macpower.lidwatch`），日志在 `/tmp/dsh-mac-power-lid.log`。

## 临时保持唤醒

按钮会启动一个带超时的 `caffeinate`，只阻止空闲熄屏和空闲睡眠，不写入系统设置，超时自动结束，也可以随时取消。它挡不住合盖——合盖请用「常亮」。

## 安装合盖守护

合盖黑屏由用户级 LaunchAgent 完成，不需要 root。安装插件后执行一次：

```bash
bash bin/install-user-agent.sh
```

它会编译 `bin/shade.m`、安装 `~/Library/LaunchAgents/com.dsh.macpower.lidwatch.plist` 并启动守护。卸载：

```bash
bash bin/install-user-agent.sh --uninstall
```

## 关于授权

修改 `pmset` 设置需要管理员权限。第一次点任意开关时，面板会提示「安装并授权」：

1. 点按钮，macOS 弹出系统密码窗口；
2. 输入本机管理员密码（只由 macOS 接收，插件看不到也不会保存）；
3. 安装器把受限助手放到 `/usr/local/libexec/dsh-mac-power/macpower`，并写入一条只允许该助手免密执行的 `sudoers` 规则。

之后所有切换都直接生效，不再弹窗。授权文件：

- `/etc/sudoers.d/dsh-mac-power`
- `/usr/local/libexec/dsh-mac-power/macpower`

卸载插件后可手动删除这两个文件（以及 `/Library/Application Support/DSHPower` 里的快照）。

## 接口实现备注

DSH 的 Host HTTP 服务里，`resource` 形式的命名路由只接受 `GET`/`HEAD`，其他方法会被服务器直接回 `405`。本插件的写操作全部注册为 `handler(req, res)`，自行读取 JSON body 与写响应，并用 `ctx.connection.requestRejection({ headers: req.headers })` 复用内置的主机/来源/认证围栏；`/state` 是只读 `resource`。

## 限制

- 合盖后内建屏是靠纯黑覆盖窗口变黑的，显示器与亮度保持原样，锁屏/屏保不会触发；比真正的显示器休眠略费一点电。
- 接外接显示器时守护自动跳过。
- 「日常 / 省电」会正常睡眠，按系统锁屏策略要求密码。
- 设置持久保存，重启后仍生效；用「撤销」或「日常」恢复。
- `pmset` 的「从不睡眠」会阻止系统睡眠，长时间挂机更耗电、更热，注意散热。
- 仅在 macOS 上有意义。

## 结构

| 文件 | 作用 |
|---|---|
| `index.js` | Host：状态读取、`pmset` 变更、撤销/基准、临时唤醒、一次性安装。 |
| `client.js` | Client：标题栏胶囊与控制面板，中英双语，`--dsw-alias-*` 主题 token。 |
| `bin/macpower` | 以 root 运行的受限助手。 |
| `bin/install.sh` | 安装助手与 `sudoers` 规则。 |
| `bin/shade.m` | 用户级黑幕窗口源码。 |
| `docs/DETAIL.md` | 本文件。 |
