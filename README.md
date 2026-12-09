# dsh-mac-power

A [DSH](https://github.com/deepseek-ai) plugin that controls a Mac's display sleep, system sleep and lid-closed behavior from the Session header. Built for the `dsh-plugin` topic: keep a laptop running for downloads or long jobs, then get normal sleep back with one click.

Features at a glance:

- Session-header capsule showing the current mode (Always-on / Daily / Not set up)
- One-click presets: **Always-on**, **Daily**, **Power saver**
- Fine control over display sleep, system sleep and lid-closed behavior
- Lid close goes dark **without locking the screen** or starting the screen saver, and without touching automatic brightness
- Independent **lid blackout** switch for remote control (Screen Sharing / VNC)
- Undo the last change, save/restore a baseline, temporary stay-awake (30 min / 1 h / 2 h)
- English and Chinese UI, light/dark theme aware

## Requirements

- macOS (tested on macOS 26 / Apple Silicon)
- DSH with the Plugin Manager
- Xcode Command Line Tools (`clang`) for the lid blackout helper: `xcode-select --install`
- One-time administrator password for the privileged `pmset` helper

## Install

Clone the repository and install it as a local bundle:

```
action: install_bundle
target: /absolute/path/to/dsh-mac-power
```

Or install the published npm package (prebuilt, no build approval):

```
action: install_bundle
target: dsh-mac-power
```

Then refresh the DSH page (⌘R). A **Power** capsule appears in the Session header.

The first time you change a setting, the panel offers **Install & authorize**. It installs:

1. `/usr/local/libexec/dsh-mac-power/macpower` — a root-owned helper that only accepts a whitelist of `pmset` changes, and
2. `/etc/sudoers.d/dsh-mac-power` — a rule that lets only that helper run without a password.

The same step also tries to install the user-level lid watcher. If it could not (for example `clang` is missing), run:

```bash
bash bin/install-user-agent.sh
```

This compiles `bin/shade.m`, installs `~/Library/LaunchAgents/com.dsh.macpower.lidwatch.plist`, and starts the watcher. It needs no root.

## DSH plugin market

This repository ships a format-1 plugin index, so it can be browsed and installed from the DSH plugin market without any additional server.

In DSH, enable the experimental custom plugin market if needed (**Plugins → Experimental**), then open **Plugins → Discover → Add index source** and paste:

```text
https://suxoli.github.io/dsh-mac-power/dsh-plugin-index.json
```

Raw fallback:

```text
https://raw.githubusercontent.com/suxoli/dsh-mac-power/main/dsh-plugin-index.json
```

The index points at the npm release (`dsh-mac-power@1.0.0`), so installing from it needs no build step. It is also submitted to the community [Open Plugin Market](https://dshopen.org/zh/).

## Presets

| Preset | Display sleep | System sleep | Lid |
|---|---|---|---|
| Always-on | Never | Never | Keep running |
| Daily | 5 min | 10 min | Sleep |
| Power saver | 2 min | 5 min | Sleep |

Presets apply to both AC and battery power. The three dropdowns under **Fine tuning** apply immediately and independently.

> Earlier versions had a separate “Stay awake” preset. After the no-lock requirement it was identical to Always-on, so the two were merged.

## How lid-close works

`disablesleep 1` stops the system from sleeping but macOS does not turn the panel off by itself. Putting the display to sleep (`pmset displaysleepnow`) triggers the screen lock; changing brightness overrides automatic brightness.

So the lid watcher uses a different mechanism:

- It reads the hardware lid state from `ioreg` (`AppleClamshellState`) every second.
- While the lid is closed and `SleepDisabled` is 1, it covers the built-in display with a borderless black window at screen-saver level (`dsh-shade`).
- The display never sleeps, so no lock screen and no screen saver appear; brightness and automatic brightness are untouched.
- Opening the lid removes the window, returning to the desktop immediately.
- External displays are detected and skipped, so clamshell setups are not covered.

The trade-off: while the lid is closed the backlight stays on behind a black frame, which uses slightly more power than real display sleep.

## Lid blackout switch and remote control

The panel has an independent **Lid blackout** switch:

- **On** (default): closing the lid covers the screen as described above.
- **Off**: closing the lid leaves the screen visible, so Screen Sharing / VNC keeps working; the Mac stays awake.

The setting is stored in `~/Library/Application Support/DSHMacPower/config` as `shade=on` or `shade=off`. If you are already remote and the screen is black, use SSH or a terminal:

```bash
echo 'shade=off' > ~/Library/Application\ Support/DSHMacPower/config
pkill -f dsh-shade
```

The watcher removes the black window within a second and leaves the screen visible.

## Undo, baseline and temporary stay-awake

- Every applied change snapshots the full previous settings (AC and battery separately) before touching `pmset`; **Undo last change** restores it.
- **Save as baseline** stores a reference configuration you can return to with **Restore baseline**.
- **Temporary stay-awake** uses `caffeinate` for 30 min / 1 h / 2 h. It is not persisted and stops when cancelled or when DSH unloads the plugin.

## Security notes

- The browser never runs shell commands. It calls DSH routes, which validate every value and call the root helper through the narrow sudoers rule.
- The helper itself range-checks every argument before calling `pmset`.
- The lid watcher is a user LaunchAgent. It does not need root; it only reads the lid state and runs a small compiled window helper.
- This plugin does **not** change your screen-lock policy. Because the display is never put to sleep while the lid is closed, the lock screen is not triggered. Daily and Power saver modes still sleep and lock normally.

## Uninstall

```
action: remove_bundle
target: dsh-mac-power
```

Then remove the system pieces if you no longer want them:

```bash
bash bin/install-user-agent.sh --uninstall
sudo rm -f /usr/local/libexec/dsh-mac-power/macpower /etc/sudoers.d/dsh-mac-power
rm -rf ~/Library/Application\ Support/DSHMacPower /Library/Application\ Support/DSHPower
```

## Development

```bash
node --check index.js && node --check client.js
node test/contract.test.mjs
node test/host.test.mjs
node test/routes.live.test.mjs   # requires the authorized root helper
```

The CI workflow (`.github/workflows/test.yml`) runs the same checks on a macOS runner and compiles the shade helper.

### Layout

| File | Purpose |
|---|---|
| `index.js` | Host: state, `pmset` changes, undo/baseline, temporary awake, one-time helper install. Write routes use `handler(req, res)` because DSH `resource` routes only accept GET/HEAD. |
| `client.js` | Client: Session-header capsule, control panel, polling, localization. |
| `bin/macpower` | Root helper: `status`, `apply`, `undo`, `baseline save|restore`. |
| `bin/install.sh` | Installs the root helper and sudoers rule. |
| `bin/lidwatch.sh` | User-level lid watcher (LaunchAgent). |
| `bin/shade.m` | Black overlay window compiled by `bin/install-user-agent.sh`. |
| `bin/install-user-agent.sh` | Installs/uninstalls the user lid watcher. |
| `docs/DETAIL.md` | Plugin detail page text. |
| `test/*.mjs` | Contract, Host and live route tests. |

## License

MIT. See [LICENSE](LICENSE).

---

## 中文简介

这是一个 DSH 插件，在会话标题栏控制 Mac 的熄屏、系统睡眠与合盖行为。

- 三个预设：常亮、日常、省电；也可以精细调节熄屏/睡眠时间与合盖行为。
- 常亮模式下合盖，用一个屏幕保护层级的黑色窗口遮住内建屏：**不锁屏、不进屏保、不影响自动亮度**，系统继续运行；开盖立即回桌面。
- 面板里可单独关闭「合盖黑屏」，关闭后合盖不遮挡画面，方便屏幕共享 / VNC 远程控制。
- 支持撤销上次修改、保存/恢复基准、临时保持唤醒。
- 修改 `pmset` 需要一次管理员授权（安装受限助手）；合盖守护是用户级 LaunchAgent，不需要 root。
- 仅在 macOS 上有意义，MIT 许可。
