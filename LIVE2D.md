# 叙册动态立绘制作与预检

在「编辑档案 → 角色照片 → 制作 Live2D 立绘」操作。秘密身份照片也有同一入口。已有 KomaRig v1 单角色 ZIP 时直接从预检开始。可用仓库 examples/komarig 中的 asae.zip 和 botanist.zip 练习。

## 从母图到拆件

1. 保留一张正面、睁眼、闭口的定稿。入口可导出 ComfyUI 原画工作流，也有原画和补绘提示词。若用外部工坊拆件，先确认素材可上传、模型可用和计费方式。预检本身离线运行，无需 API 密钥、相机或麦克风。
2. 按运动关系分层。后发、颈肩、脸底先叠好，补全刘海下的额头、下颌后的脖颈、侧发后的衣领。前发、侧发、饰品和遮挡头发的手臂独立。每层沿用定稿的画幅和坐标。避免把裁成小块的五官直接作为全画布输入。
3. 画面左、右眼分别准备眼白和虹膜，另备睫毛、眉和闭眼线。虹膜需要同侧裁剪层。叙册使用绘制顺序中该侧最后一个 eye_l 或 eye_r 的透明度作为遮罩，包括隐藏层。嘴巴准备闭口和张嘴两张差分。检查前后遮挡后，从 KomaRig 导出带 rig.model.json 的单角色 ZIP。
4. 保留母图、分层工程和首次导出的 ZIP。叙册预检沿用导入限制，单包最多 12 MB、64 个部件，部件纹理累计最多 8000 万像素。超限优先降低全画布分辨率，保持所有部件的相对位置。

## 预检、返修、入册

| 操作 | 观察与处理 |
| --- | --- |
| 预检单角色 ZIP / 预检当前立绘 | 加载本机文件或当前照片。核对层数和提示。结构提示只检查清单，无法自动判定画面是否穿帮。 |
| 连续试播 | 12 秒一轮。0、2、4、6、8、10 秒依次经过正面、左上、右上、右下、左下、正面。观察头发惯性、饰品、衣领，最后两秒看双眨眼和口型。口型由计时器驱动。 |
| 5×5 定姿 | 点格子停止试播，中心回正。X 从 −18 到 18，Y 从上到下为 12 到 −12，代表画幅台的跟随参数。特写检查瞳孔边缘、睫毛、嘴角和下颌。切换深浅背景检查白边。 |
| 网格 / 单层 | 网格高亮选中部件的可见网格。单层显示未变形的原位纹理，可查看隐藏眼眶蒙版。隐藏差分与循环帧保留，合成试播只检查默认造型。 |
| 方向键按钮 / 换 PNG | 每次移动一个纹理像素，向右、向下为正。仅改纹理，越界部分会裁掉。需要补画时从原包按界面路径取出 PNG，保持实际纹理尺寸与透明背景，修好后换回，偏移归零。共享同一 PNG 的部件一起变化。「复位」恢复本次打开时的该张纹理。 |
| 导出 5×5 对照包 | 解压查看 poses.png、inspection.json 和 review.txt。25 格由叙册渲染器按当前纹理生成，固定特写、睁眼、闭口、无风、物理初态。记录可疑格子的 X、Y 与图层文件名，再回到预检定位。对照包不能当角色包导入。 |
| 另存角色包 / 用作立绘 | 另存供下一轮制作的 KomaRig ZIP，或直接把结果写入当前编辑中的照片。未调整时沿用原始字节。调整后的副本包含原清单、parts 内受支持的 PNG 和原有 source.png，其他附加文件不随副本输出。静态封面和绑定锚点保持原样。 |

完成编辑，重新打开档案，复核灵动、静态封面和放大口型。若各方向都偏同一距离，可在预检里平移。若只有斜向露缝，优先补绘遮挡区或返回工坊校准锚点。预检不推断侧脸，也不生成新的绑定。

## 参考与选型

- [5×5 朝向参考](https://x.com/shino_ojisan/status/2131231671152468468)、[网格与物理示范](https://x.com/makeryinc/status/2131618364045074517)、[虹膜示范](https://x.com/vv_sredu/status/2131225500144066699) 和 [拆层经验](https://x.com/MarkBaii/status/2131235728877322510) 用于设计定姿、网格和动态检查。这里的矩阵来自实际模型，不能当作新绘制的侧面设定。
- [NanoLive2D Studio](https://github.com/Return7-T/nano-live2d-studio) 的单层查看和像素调整、[Parts Splitter](https://github.com/sayaka-aiart/Live2D-Parts-Splitter) 的小部件补绘适合返修。预检沿用叙册的 KomaRig 渲染器。
- [Live2D Forge](https://github.com/pengx17/live2d-forge) 可单独用于 PSD 质检和 .k2d。命令示例为 `live2d-forge run master.png -o avatar.k2d --backend nb3 --work-dir work`。按当前项目说明选后端。早期演示不作为当前 Cubism 或 VTube Studio 兼容依据。
- [Mesh Avatar Studio](https://github.com/shinshin86/mesh-avatar-studio) 继续走「导入 Studio 文件夹」或 .mavatar。[nijigenerate](https://github.com/nijigenerate/nijigenerate) 使用 nijilive。[LivLiv Player](https://github.com/livliv-dev/player) 和 [Mixel](https://github.com/mixel-games/mixel-toolbox) 可单独评估 PSD、面捕等需求。预检不直接读取这些工程。
- [Kawaii Shorts](https://x.com/momotomo1/status/2130992458209038545) 偏向台本成片，[动态场景示例](https://x.com/zaramentic/status/2130656454382358678) 适合演出参考。上述工具均未作为新增依赖接入叙册。
