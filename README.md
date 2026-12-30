<div align="center">
  <img src="build/icon.png" width="112" alt="VSIX Harbor 图标" />
  <h1>VSIX Harbor</h1>
  <p><strong>一款简洁、跨平台的 VS Code 扩展离线下载器</strong></p>
  <p>
    <img alt="Electron" src="https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=white" />
    <img alt="React" src="https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white" />
    <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white" />
    <img alt="License" src="https://img.shields.io/badge/License-MIT-3DA639" />
  </p>
  <p>在 <strong>VS Code Marketplace</strong> 与 <strong>Open VSX</strong> 之间自由切换，搜索扩展、选择任意历史版本与目标平台，把 VSIX 安装包保存到本地。</p>
</div>

![VSIX Harbor 发现扩展](docs/screenshots/discover.png)

## 功能特性

- **双扩展源自由切换**：在“发现扩展”页顶部或“设置”页中一键切换 **VS Code Marketplace（微软官方源）** 与 **Open VSX（Eclipse 基金会开源源）**。切换后当前搜索会立即按新源重新加载，默认源会持久化保存；下载队列与下载记录会分别标注来源，切换源不会影响已加入队列或已下载的任务。
- **扩展搜索与发现**：实时搜索所选扩展市场，支持按相关度、安装量、最近更新排序与分页加载；空搜索展示热门扩展与热门搜索词。
- **直达扩展**：在搜索框输入完整的 `publisher.extension`、Marketplace / Open VSX 扩展页链接（如 `https://open-vsx.org/extension/golang/Go`）或 `vscode:extension/...` 后按 Enter，直接打开扩展详情；若标识不存在会自动回退为关键词搜索。Open VSX 支持保留大小写的标识（如 `golang.Go`、`Anthropic.claude-code`）。
- **扩展详情**：展示图标、已验证发布者、来源标签、安装量、评分、分类、依赖/扩展包信息，以及安全渲染的说明文档与更新日志（Markdown / HTML 均可处理）。
- **版本与平台选择**：官方 Marketplace 一次获取全部历史版本（例如 Python 扩展的 1000+ 个版本）；Open VSX 先展示完整版本列表与最新版平台信息，切换到旧版本时按需加载该版本的平台变体，兼顾速度与完整性。支持 Universal、Windows x64/ARM64/x86、macOS Apple Silicon/Intel、Linux x64/ARM64/ARM HF、Alpine、Web 等目标平台，默认优先当前系统平台，跨平台下载时会给出提示。
- **下载队列**：支持多任务并发（1–6 个可调）、实时进度/速度/剩余时间、取消（自动清理未完成的 `.part` 临时文件）与失败重试。
- **下载记录**：完成后自动记录文件信息，支持“在文件夹中显示”“用默认应用打开”“重新下载”“移除记录”“筛选”与清空记录；重启应用后记录与设置仍会保留。
- **文件命名安全**：通用包命名为 `publisher.name-version.vsix`，平台专用包命名为 `publisher.name-version@platform.vsix`；遇到同名文件自动追加 ` (1)` 等序号，不覆盖已有安装包。
- **桌面级体验**：macOS 原生红绿灯 + 隐藏式标题栏，Windows / Linux 无边框自定义标题栏与控制按钮；支持深色、浅色与跟随系统主题；支持 `⌘/Ctrl + K` 聚焦搜索。
- **自动代理**：默认使用系统代理；从终端启动时若设置了 `HTTPS_PROXY` / `HTTP_PROXY` / `ALL_PROXY` 环境变量也会自动生效。
- **安全设计**：`contextIsolation` + `sandbox` + 禁用 `nodeIntegration`、严格 CSP、仅通过受控 IPC 访问主进程；两个源的 README/更新日志都由主进程用 `marked` + `sanitize-html` 按白名单清洗；外部链接协议校验；下载地址仅由主进程按 `source + extensionId + version + targetPlatform` 解析，渲染层无法指定任意 URL；远程页面无法在应用内导航或打开新窗口。

| Open VSX 发现页 | Open VSX 扩展详情 |
| :---: | :---: |
| ![Open VSX 发现页](docs/screenshots/discover-openvsx.png) | ![Open VSX 扩展详情](docs/screenshots/detail-openvsx.png) |
| **下载队列** | **下载记录（混合来源）** |
| ![下载队列](docs/screenshots/queue.png) | ![下载记录](docs/screenshots/library.png) |
| **VS Code Marketplace 扩展详情** | **设置（扩展源切换）** |
| ![扩展详情](docs/screenshots/detail.png) | ![设置](docs/screenshots/settings.png) |

> 浅色主题下的发现页见 [`docs/screenshots/discover-light.png`](docs/screenshots/discover-light.png)。

## 技术栈

| 层级 | 选型 |
| --- | --- |
| 桌面运行时 | Electron 45（跨平台 macOS / Windows / Linux） |
| 界面 | React 19 + TypeScript + 原生 CSS 设计系统（无 UI 框架） |
| 图标 | `lucide-react` |
| 主进程内容处理 | `marked` + `sanitize-html` |
| 扩展市场接入 | VS Code Marketplace `extensionquery` API 与 Open VSX REST API |
| 构建 | `electron-vite` 6（Vite 8，主进程/预加载脚本/渲染层统一构建） |
| 打包 | `electron-builder` 26（DMG / ZIP / NSIS / AppImage / DEB） |
| 测试 | Node.js 内置测试运行器 + `tsx` |

## 快速开始

环境要求：Node.js `>= 20.19`（推荐 22/24）与 npm。

```bash
cd vsix-harbor
npm install
npm run dev      # 开发模式（Vite 热更新 + Electron）
```

其他常用命令：

```bash
npm run build      # 类型检查 + 构建到 out/
npm start          # 预览已构建的应用（electron-vite preview）
npm test           # 运行 24 个单元测试
npm run typecheck  # 仅类型检查
npm run icons      # 由 build/icon.svg 重新生成各平台图标
```

> **网络提示**：如果 `npm install` 或打包时 Electron 二进制下载缓慢/失败，可在当前终端设置镜像后重试：
>
> ```bash
> export ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"   # Windows PowerShell: $env:ELECTRON_MIRROR="..."
> ```

## 打包发布

打包配置位于 [`electron-builder.yml`](electron-builder.yml)，产物输出到 `release/`：

```bash
npm run pack        # 当前平台免安装目录（验证构建最快）
npm run dist:mac    # macOS：dmg + zip，arm64 与 x64
npm run dist:win    # Windows：NSIS 安装包（x64 / arm64）
npm run dist:linux  # Linux：AppImage + deb（x64 / arm64）
```

- 建议在对应操作系统上执行打包（Windows 安装包在 Windows 或配置了 Wine 的 CI 中构建最稳妥；Linux 安装包建议在 Linux 或 CI 中构建）。
- macOS 本地未签名构建可使用：

  ```bash
  CSC_IDENTITY_AUTO_DISCOVERY=false npm run dist:mac
  ```

  正式分发请配置 Apple Developer ID 签名与公证。
- 应用图标与安装包资源已生成在 `build/`（`icon.icns`、`icon.ico`、`icon.png`）与 `resources/icon.png`。

## 使用说明

1. **选择扩展源**：在“发现扩展”页顶部的“扩展源”切换栏选择 **VS Code Marketplace** 或 **Open VSX**；也可以在“设置 → 扩展源”中修改。切换后当前搜索会立即按新源刷新，选择会被持久化保存。
2. **搜索扩展**：在“发现扩展”页输入关键词，或直接粘贴 `publisher.extension` / Marketplace 链接 / Open VSX 扩展页链接后按 Enter。
3. **选择版本与平台**：在详情页右侧选择历史版本与目标平台；版本没有当前系统平台时会自动回退到通用版本或同系统家族的变体，并标注平台差异。Open VSX 源下切换到旧版本时，会短暂显示“正在获取该版本的平台信息…”，随后自动填充平台列表；若加载失败可在面板内直接重试。
4. **下载 VSIX**：点击“下载 VSIX”，任务会进入下载队列并标注来源（Marketplace / Open VSX）；完成后自动进入“下载记录”。默认保存到系统下载目录下的 `VSIX Harbor` 文件夹，可在“设置”或侧边栏中修改并打开。
5. **离线安装**：把 VSIX 拷贝到目标机器后执行：

   ```bash
   code --install-extension /path/to/publisher.name-version.vsix
   ```

   也可以在 VS Code 中通过 “Extensions: Install from VSIX...” 安装。

### 数据与缓存位置

- 配置与下载记录保存在 Electron `userData` 目录下的 `state.json`（macOS：`~/Library/Application Support/VSIX Harbor/`，Windows：`%APPDATA%\VSIX Harbor\`，Linux：`~/.config/VSIX Harbor/`）；其中包含当前扩展源、下载目录、并发数、默认平台、主题以及每条下载记录的来源。
- 下载过程中的临时文件为 `<目标文件名>.part`，完成或取消后会被清理/重命名。
- 扩展详情、版本元数据与 README/更新日志内容仅在内存中缓存；旧版本的历史记录若缺少 `source` 字段会自动按 `marketplace` 兼容处理。
- 当前下载目录、历史记录与设置可在应用内查看与管理；无需手动编辑 `state.json`。

### 常见问题

- **搜索失败 / 超时**：请确认可以访问所选扩展源的域名。官方源需要 `marketplace.visualstudio.com` 与 `*.gallerycdn.vsassets.io`；Open VSX 需要 `open-vsx.org` 与文件 CDN `openvsx.eclipsecontent.org`。应用会使用系统代理；如使用终端代理，可通过 `HTTPS_PROXY=http://127.0.0.1:7890 npm run dev` 之类的方式启动。
- **某个扩展在 Open VSX 中找不到**：两个市场收录范围不同，部分扩展（尤其是微软闭源扩展）只存在于官方 Marketplace，或 Open VSX 上版本较旧。切回 VS Code Marketplace 再搜索即可；Open VSX 文件资源会重定向到其 CDN，偶发超时会在后台自动重试，README 加载失败时可点击“重新加载”。
- **扩展说明中的图片无法显示**：README 图片由各扩展作者托管在 GitHub、Shields.io 或扩展源 CDN 等站点，少数图片可能受网络或外链策略影响；不影响 VSIX 下载。
- **下载地址失效（HTTP 404）**：扩展源偶有旧版本资源不可用，可在队列中重试，或回到详情页重新选择版本加入队列。
- **权限不足**：在“设置”中更换为有写入权限的下载目录即可。

## 项目结构

```text
vsix-harbor/
├─ src/
│  ├─ main/                  # 主进程
│  │  ├─ index.ts            # 窗口、菜单、代理、IPC、安全策略
│  │  ├─ registry.ts         # 扩展源路由（VS Code Marketplace / Open VSX）
│  │  ├─ marketplace.ts      # 官方 Marketplace extensionquery 客户端与缓存
│  │  ├─ openvsx.ts          # Open VSX REST 客户端（搜索、详情、按需版本、更新日志）
│  │  ├─ openvsxMapping.ts   # Open VSX 数据到统一模型的映射与 URL 安全处理
│  │  ├─ content.ts          # README/变更日志 Markdown/HTML 白名单清洗
│  │  ├─ downloader.ts       # 下载队列、并发控制、进度/取消/重试、来源记录
│  │  └─ store.ts            # 设置与下载记录持久化（state.json）
│  ├─ preload/index.ts       # contextBridge 暴露受控 API
│  ├─ shared/                # 共享类型与纯函数（扩展源、平台、格式化、目标解析）
│  └─ renderer/
│     ├─ index.html          # 严格 CSP 入口
│     └─ src/
│        ├─ App.tsx          # 页面路由、导航栈、滚动恢复、全局状态编排
│        ├─ pages/           # 发现 / 详情 / 下载队列 / 下载记录 / 设置
│        ├─ components/      # 标题栏、侧边栏、图标、Markdown 视图、Toast、确认框
│        ├─ hooks/           # 搜索状态机（随扩展源刷新）、Toast 队列
│        ├─ lib/             # 版本分组与平台选择等纯函数
│        └─ styles.css       # 设计令牌（深色/浅色）与全部界面样式
├─ tests/                    # 单元测试（shared 工具、版本选择、Open VSX 映射、内容清洗/XSS 防护）
├─ scripts/generate-icons.mjs
├─ build/                    # 应用图标（icns / ico / png / svg）
├─ resources/icon.png        # 运行时窗口图标
├─ electron.vite.config.ts
├─ electron-builder.yml
└─ README.md
```

## 实现要点

- **双源路由与隔离**：`ExtensionRegistry` 根据 `source` 将请求分发到 `MarketplaceService` 或 `OpenVsxService`，两个服务各自维护详情、版本与内容缓存；搜索、详情、更新日志、下载入队都会携带 `source`。`DownloadTask` 持久化保存来源，因此队列与历史可以混合展示来自两个市场的任务，切换默认源不会改变已入队任务的下载地址。
- **官方 Marketplace 接口**：沿用 VS Code 自身的 `extensionquery` 接口。搜索请求使用 `flags=902`（最新版本 + 资源地址 + 统计信息 + 分类标签），详情请求使用 `flags=407`（全部版本 + 版本属性 + 资源地址），并附带自定义 `User-Agent`（Marketplace 会拒绝 Electron 默认 UA）。
- **Open VSX 接口**：搜索调用 `/api/-/search`（`size` / `offset` / `query` / `sortBy` / `sortOrder`，排序映射为 `relevance`、`downloadCount`、`timestamp`）；详情调用 `/api/{namespace}/{name}`，从 `allVersions` 提取完整版本列表（过滤 `latest`、`preRelease` 等别名），从 `downloads` 映射生成最新版的全部平台变体；切换到旧版本时再调用 `/api/{namespace}/{name}/{version}` 按需获取该版本的平台下载映射、引擎要求、依赖与更新日志入口。API 返回的规范大小写会被保留（如 `golang.Go`）。
- **多平台版本**：同一 `version` 在两个源中都可能对应多个 `targetPlatform` 变体，渲染层按版本分组并提供平台选择；下载时由主进程按 `source + extensionId + version + targetPlatform` 精确解析 VSIX 地址，渲染层无法指定任意 URL。
- **下载实现**：主进程通过 Electron `net.fetch` 流式读取并写入文件句柄，实时计算速度与 ETA；取消时中止请求、关闭句柄并移除 `.part`；重试复用原任务并重新计算唯一文件名；同名文件自动追加序号，两个来源的同一扩展同时下载也不会互相覆盖。
- **持久化与清理**：下载完成前不会写入历史记录；清空下载记录只删除记录，不删除磁盘上的 VSIX 文件。
- **内容安全与容错**：远程 README/更新日志先转换为 HTML，再由 `sanitize-html` 过滤标签、属性与协议；相对图片/链接会根据 GitHub 仓库或资源基址重写；`javascript:`、`data:text/html`、`iframe`、事件处理器等均会被移除。README/更新日志资源请求带自定义 UA 并在超时或网络错误时自动重试一次；加载失败的详情只做短暂缓存，点击“重新加载”会通过 `refresh` 标记绕过缓存强制刷新。

## 已知边界

- 支持公开的 VS Code Marketplace 与 Open VSX；暂不支持 Microsoft 私有 Marketplace、自建 Open VSX 实例或离线导入 VSIX 文件管理。
- 两个扩展源收录范围不同：部分扩展（尤其微软闭源扩展）仅在官方 Marketplace 提供，或 Open VSX 上的版本较旧、缺少说明/更新日志资源；遇到不存在的情况请切换到另一个源。
- 当前仅支持这两个内置扩展源，未提供自定义源地址配置。
- 详情页会展示扩展包与依赖扩展并可点击查看，但下载队列一次只下载当前选择的扩展，不会自动批量下载整个扩展包的所有依赖。
- 搜索、详情、说明图片与下载均需要网络连接。
- 本项目为独立工具，与 Microsoft 及 Eclipse 基金会无关联；所有扩展的知识产权归其各自作者所有，请遵守对应扩展的许可协议。

## License

[MIT](LICENSE)
