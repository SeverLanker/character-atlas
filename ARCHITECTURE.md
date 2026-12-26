# 叙册架构与修改入口

叙册在浏览器和 Tauri 桌面端运行同一个 React 应用。资料库以 Library 为单位做历史记录和持久化，立绘等二进制素材通过文件名引用。更改格式前先看 [数据约定](SCHEMA.md) 和 [Agent 接口](AGENT-API.md)。

## 从操作定位代码

| 操作 | 入口和规则 | 写入位置 |
| --- | --- | --- |
| 编辑角色、版本、秘密档案、证件 | App → dossierCommands → historyReducer | useLibraryHistory 发布当前 Library，useAutosave 排队保存 |
| 选择公开或隐藏立绘 | effectiveProfile 解析继承，VisualStage 按 portrait-media 选择播放器 | 播放状态留在组件，编辑素材引用才写入版本 |
| Agent 请求 | Tauri agent.rs 或 agent-vite → useAgentBridge → agent-api | 通过 AgentContext 提交，保留锁、请求去重和提交后发布顺序 |
| 导入角色 | character-import → backup-codec → merge | storage.copyIncomingAssets 分配新引用，随后提交资料库 |
| 备份与修复 | storage.exportBackup 注入素材读取函数，backup-codec 负责 ZIP 和引用检查 | 下载或桌面保存对话框。修复先生成候选包再重新解析 |
| 本机存储 | storage 根据运行环境选择 IndexedDB 或 Tauri 命令 | persistence.rs 管理 SQLite 初始化、素材路径、快照轮换与原子文件写入 |

## 保持兼容

- 版本编辑只捕获目标编号。锁释放后从最新资料库读取，已消失的角色或版本不产生额外历史记录。历史分组、撤销和重做统一由 history.ts 处理。
- 秘密字段缺省表示继承，空字符串可明确隐藏立绘。首次编辑继承证件时以当前秘密视图为准。表层资料与秘密覆盖分别写入。
- Agent 与界面共用备份编解码。两者的导出可见范围仍由调用方决定。Agent 导出先经过 agentVisibleLibrary。ZIP 解压限制与 Agent 请求上限分别执行。
- storage.ts、agent-api.ts 和 useLibraryHistory.ts 保留原有公开导出。新增核心规则直接依赖纯模块和契约。ESLint 限制这些模块直接引入 React、存储或平台适配器。
- 桌面数据目录、SQLite 表、Tauri 命令和备份格式保持原状。外部档案根目录映射和连接文件只留在本机。

## 界面与立绘渲染

- `Editor.tsx`、`DocumentWallet.tsx` 与 `koma/engine/live2dRenderer.ts` 保留原路径和原有导出。实现按职责拆到子模块，调用方继续从原入口导入。
- 档案编辑按资料页、版本、秘密身份和角色管理拆分；证件夹把证件正反面、编辑表单和聚焦查看分开。
- 立绘渲染把网格、头部变形、顶点形变与转头路径分开。`portrait-v1` 走通用校准，浅江常 `asae-45-v1` / `asae-45-v2` 走专用路径，普通包走头部 warp cage。
- `ImageInput` 统一管理角色照片的读取、预检和提交。角色、版本、身份、继承方式或照片变化后，旧的异步结果失效。写入新照片时 `dossierCommands` 复核当前目标，若 Agent 正在提交资料则拒绝排队。在提交被拒绝时，可在预检里另存调整。
- `PortraitWorkflow` 在拆件包结构检查通过后才加载 `RigInspection`。预检的姿态和试播进度留在组件内，`koma/rehearsal.ts` 以固定步长求解动作，`koma/rig-edits.ts` 只记录需要写入 ZIP 的眼部、头发透视和图层改动。另存角色包与入册使用同一份构建结果。
- `KomaPlayer` 将同一画布移入放大窗口，沿用渲染器和差分状态。离屏、标签页不可见或预检覆盖画幅时停止排帧。减弱动效和静态模式默认使用封面。

## 回归检查

运行 npm run lint、npm run build、npm test -- --maxWorkers=3，以及 cargo test --manifest-path src-tauri/Cargo.toml --release --lib。

修改档案编辑时先运行 src/dossier.test.ts 和 src/character-flow.test.tsx。修改持久化时同时检查备份、恢复、Agent 和原生测试。在隔离资料库中导入旧备份，重载后检查公开与隐藏立绘，重新导出并解析，对比 Library 和所有引用素材字节。不要把本机备份加入测试夹具。
