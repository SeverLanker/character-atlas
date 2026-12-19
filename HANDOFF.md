# 叙册开发接手记录

> 当前基线（2026-12-19）：`main` 已发布 **v0.5.15**，提交 `b6bf8dd4ed90a9f4791de0eb427fa587b5b2f808`。下文描述现行接手状态。2026-10 的旧交接（0.5.0 / `fix/0.5.0-handoff`）不再作为开发输入。继续开发以最新 `main`、[CHANGELOG.md](CHANGELOG.md)、[ARCHITECTURE.md](ARCHITECTURE.md) 和 [协作规范](CONTRIBUTING.md) 为准。

## 当前基线

- 产品版本：`package.json` / `src-tauri/Cargo.toml` / `src-tauri/tauri.conf.json` 均为 `0.5.15`。
- 发布记录：[GitHub Release v0.5.15](https://github.com/SeverLanker/character-atlas/releases/tag/v0.5.15)，更新说明见 CHANGELOG 的「0.5.15 · 2026-12-19」。
- 资料格式仍为 `schemaVersion` 2；新增字段按可选规则兼容旧库。桌面资料目录仍为 `%LOCALAPPDATA%/studio.characteratlas.desktop/library/`。
- 架构、写入路径、兼容规则与回归入口见 [ARCHITECTURE.md](ARCHITECTURE.md)，本文不重复模块细节，避免与架构说明漂移。

## v0.5.15 现行能力（摘要）

完整条目以 CHANGELOG 与 README 为准。接手时优先核对下面四项，它们是相对 2026-10 文档的主要增量：

1. **KomaRig 转头 / 视线校准。** 角色包可提供可选的 `portrait-v1` 与 `portraitCalibration`，按锚点复用转头与视线；可附左右关键形，侧转时补件平滑渐显。缺失或不匹配时回退普通绑定。制作与预检步骤见 [LIVE2D.md](LIVE2D.md)。
2. **差分与循环帧。** 立绘支持可切换差分（`alt_layer_`）与 12fps 循环帧（`alt_frame_`）。差分层默认隐藏；旧包保持原有播放。
3. **分层人体图谱。** 身体状态可切换分层图谱：33 个部位、男女正背手稿，以及外观、骨骼、内脏、透视视图，并与身体状态双向定位。原图、旧分区和瓷质 3D 选择仍可回看。
4. **模块边界架构。** 档案编辑、历史、备份编解码、Agent 契约与桌面持久化已拆分；核心规则的依赖边界由 ESLint 约束。数据格式与存储位置不变。

此前已纳入主线、接手时仍需知道的能力包括：证件夹与聚焦查看、世界与外部档案、`.mavatar` 动态立绘、KomaRig 立绘制作入口、可点选人体图谱、身体图 / SVG / 瓷质 3D、资料保护与健康检查、Agent 接口与 CLI。细节分别见 README、DOCUMENTS.md、LIVE2D.md、AGENT-API.md。

## 产品与数据边界

- Windows 本地私人角色设定集，无云端角色同步服务。浏览器预览与桌面端运行同一套 React 应用；网页用 IndexedDB，桌面用 SQLite。
- 结构：角色 → 完整剧情版本 → 表层资料及可选秘密覆盖。身份切换改变整份档案，保持当前栏目。
- 秘密身份是叙事显示，不是加密。Markdown、检索、关系图和 Agent 导出须遵循各自的公开范围；完整备份包含全部秘密资料。
- 主题、关系图布局、阅读位置、证件外观等是本机偏好，不纳入角色库备份。
- 外部档案的本机绝对路径只留在桌面映射里，不进资料库和 ZIP。

## 在电脑上继续

```sh
git clone https://github.com/SeverLanker/character-atlas.git
cd character-atlas
git switch main
git pull origin main
npm ci
npm run lint
npx tsc -b
npm test
npm run build
npm run dev
```

开发预览地址：`http://localhost:1420`。桌面开发另需 Rust MSVC（最低 1.90）、Visual Studio C++ Build Tools 和 Windows SDK，然后运行 `npm run desktop:dev`；安装包用 `npm run desktop:build` 或 Windows Actions 构建。

改动走任务分支和 PR，不直接推送 `main`。用旧目录工作前先查看 `git status`，保留本地修改并同步远端；不要把早期 0.2.0 或其他过期源码整包覆盖到新版本。

Windows 检查、安装包构建和原生存储测试由 [`.github/workflows/windows.yml`](.github/workflows/windows.yml) 执行。正式发布只从 `main` 手动运行 **Publish release from main**，见 CONTRIBUTING.md。

## 已验证与后续验收

- v0.5.15 已由主线发布流程生成 Windows 安装包、SHA256、源码包和 Agent CLI。发布构建通过 GitHub Actions 完成检查、安装包编译和原生测试；这不等于本机真实 Windows 桌面的安装与视觉验收。
- 自动测试覆盖领域规则、备份、存储、界面流程和 KomaRig / 人体图谱回归。模拟 DOM / IndexedDB 与 CI 结果不能代替 WebView2 页面观感、GPU 渲染或安装后手工路径。
- 下一次桌面验收应使用隔离资料库：安装启动、连续编辑时保存状态、关闭重开、完整备份恢复、KomaRig 立绘播放与预检、分层人体图谱、四套主题和窄窗口。未完成前，不要把上述路径写成已经手工验收通过。
- 历史验证记录保留原日期与提交，见 [VERIFICATION.md](VERIFICATION.md) 与 [LOCAL-VERIFICATION.md](LOCAL-VERIFICATION.md)；它们不代表当前状态。
