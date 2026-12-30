# 叙册角色库格式（schemaVersion 2）

当前以 `src/model.ts`、`src/coc.ts` 和对应校验函数为准。以下字段使用 JSON 类型；`?` 表示可省略。推荐所有 `id` 使用 `crypto.randomUUID()`，时间使用 ISO 8601 字符串。同名不等于同一个角色，角色身份由 `id` 区分。

## 文件与导入

- `.json`：根对象为 `Library`，支持 UTF-8 BOM。适合文字和内置照片，追加导入最大 32 MB。
- `.zip`：根目录必须有 `library.json`；上传图片放在 `assets/文件名`，格式与完整备份相同。压缩包最大 256 MB，解压检查上限 512 MB，单张引用图片最大 12 MB。
- JSON 中引用了外部图片时，追加导入要求使用包含图片的 ZIP，不会把同名本地图片当作导入图片。
- `schemaVersion: 1` 仍可读取并迁移为 2。不要省略已有 `coc` 中的必填字段；未提供整个 `coc` 时，程序会从旧自定义属性迁移或生成默认值。
- 追加导入：相同角色 ID 默认跳过，可选择整角色替换或独立副本；同名不同 ID 独立添加。副本重新生成角色、版本和内部条目 ID。
- 共享模板：同 ID 同内容跳过；同 ID 不同内容生成新编号并保留双方。替换角色不会自动替换共享模板。

## 根对象、角色和版本

```ts
interface Library {
  schemaVersion: 1 | 2;
  characters: Character[]; // 最多 10000 个，角色 ID 不可重复
  catalog?: CatalogEntry[]; // 最多 10000 项，模板 ID 不可重复
  worlds?: World[]; // 省略表示没有世界；迁移不生成记录，也不改 collection
  archiveRoots?: ArchiveRoot[];
  externalArchives?: ExternalArchiveRef[];
}
interface Character {
  id: string;
  name: string; // 管理名，与档案姓名分别维护
  collection: string; // 分组原文字符串，不是世界 id；同名不合并
  worldId?: string; // 显式世界 id；省略表示未编入，不会按 collection 推断
  favorite: boolean;
  accent: string; // 建议使用 #RRGGBB
  looks?: CharacterLook[]; // 角色造型库，省略时为空
  versions: Version[]; // 至少一个，角色内的版本 ID 不可重复
  defaultVersionId?: string; // 如填写必须指向该角色的现有版本
  createdAt: string;
  updatedAt: string;
}
interface LookDetails {
  name: string;
  occasion: string;
  outfit: string;
  hair: string;
  accessories: string;
}
interface CharacterLook extends LookDetails {
  id: string;
  secret: boolean;
  favorite: boolean;
  portrait: string;
}
interface Version {
  id: string;
  name: string;
  date: string; // 可使用叙事时间文字
  note: string;
  profile: Profile;
  secret: Secret;
  createdAt: string;
  updatedAt: string;
}
```

从 0.6.1 起，角色最多保存 500 套造型，编号在角色内唯一。名称必填，名称和场合各不超过 100 字，其余三项各不超过 2000 字。造型图片采用立绘引用，空字符串表示仅应用说明。没有被任何版本使用的图片仍随备份保存，恢复和追加导入时重新分配文件名。

应用到表层时，`Profile.look?: LookDetails` 保存说明快照，`portrait` 保存应用后的立绘。秘密身份写入 `secret.overrides`，只改造型文字时保留原来的立绘继承状态。未设置单独立绘和说明时沿用表层造型。库中的修改不追溯历史版本。旧资料不自动创建造型。0.6.1 之前的版本不支持造型库。

版本是完整快照，编辑某个版本不会自动更新其他版本。版本列表保持原顺序，`name` 与 `date` 可以重复。世界编年单独解析 `date` 排序。

`collection` 继续是角色上的分组原文字符串。改分组、分组重名、空字符串分组，都不会创建、改名或合并世界。关系图里的「世界观」筛选、Markdown 前言里的 `world` / `group`、条目的 `world` 字段、Agent 角色列表里的 `collection`，说的仍是这个字符串或条目自由文本，不是下面的世界实体。Markdown 另有可选字段 `public_world`：只在角色编入公开世界时写出该世界的名称。私有世界名不写。`world` 仍是分组原文，避免把旧导出里的 `world` 理解成世界实体。

## 世界与外部档案（可选，schemaVersion 仍为 2）

旧资料没有这些字段。缺省保持省略，界面按空列表处理，不按分组名称生成世界，也不改写 `collection`。只有真正新增世界或档案时，保存才会写入对应数组。0.5.7 及更早的安装包不保证识别这些字段；回到旧版本要用升级前导出的完整 ZIP，不能指望旧安装包直接理解新字段。

```ts
interface World {
  id: string; // 稳定 id，1–80 位字母、数字、下划线或连字符
  name: string; // 可空，可与其他世界重名；重名不合并
  summary: string; // 简介，最长 20000，按空行分段阅读
  visibility: "private" | "public"; // 缺省不允许；新建默认 private
  events?: WorldEvent[]; // 0.6.0 起可选，省略视为空数组
  links: { id: string; targetWorldId: string; note: string }[]; // 目标可以缺失，不按名称猜测
  createdAt: string;
  updatedAt: string;
}
interface WorldEvent {
  id: string; // 世界内唯一的稳定编号
  title: string;
  date: string;
  order?: number; // 有限数，优先于 date 的自动排序值
  text: string;
  visibility: "private" | "public";
  participants: { characterId: string; versionId?: string; perspective: string; secretNote?: string }[];
  changes: { from: string; to: string; action: "set" | "end" | "inherit"; label: string; mutual: boolean }[];
}
interface ArchiveRoot {
  id: string;
  label: string; // 用户起的根目录名，不是绝对路径
  createdAt: string;
  updatedAt: string;
}
interface ExternalArchiveRef {
  id: string; // 重新选择文件或根目录时保持不变
  title: string;
  rootId: string; // 根目录记录缺失时保留，供重新定位
  relativePath: string; // 相对根目录，用 / 分隔；拒绝绝对路径、盘符和 ..
  worldId?: string; // 显式归入某个世界；省略或目标缺失都不按标题猜测
  visibility: "private" | "public";
  note: string; // 来源维护附注，不进入正文
  createdAt: string;
  updatedAt: string;
}
```

- 世界可以没有角色、没有档案。未填写 `worldId` 的角色留在「未编入世界」，书架分组照常显示。
- 同一 `collection` 的多个角色不会合成一个世界。两个世界可以同名，界面用 id 前八位区分。
- 一个角色可以编入世界 B，同时分组文字仍是 A。这不是合并。
- 外部档案默认不复制正文、不双写、不自动同步。资料库只保存上面的引用。本机绝对路径写在桌面应用数据目录的 `archive-roots.json`，不在 `library.sqlite`，也不在 ZIP 里。换电脑或恢复备份后要重新选择根目录；文件被移动不会自动跟上。
- 网页预览不能核对、阅读或打开本机文件，只能编辑引用记录。
- 每个世界最多 10000 条事件。每条最多 1000 位不重复的参与者、2000 条关系变化。关系双方必须是不同的参与者，每个方向只能设置一次。双向变化占用两个方向。set 要求非空标签，end 清除该方向，inherit 恢复跟随对应版本。
- 时间线和关系快照即时计算，不写回角色。角色移出或版本删除后保留原引用，不按名称恢复关联。重新编辑涉及失效引用的事件时需先修正。排序和初始状态见[世界编年](QUICKSTART.zh-CN.md#世界编年)。
- 追加导入同编号世界时仅补充新编号的事件。复制冲突角色时一起调整参与者、版本和关系引用。书架多选导出省略世界事件。完整 ZIP 保留全部事件和秘密记录，0.6.0 之前的版本不支持世界事件。
- 删除世界会一起删除它的事件，卸下角色的 `worldId`、去掉其他世界指向它的引用，并把归在该世界的档案引用改为未编入。不删除角色，不改 `collection`，不删除原文件。删除档案引用只去掉这条引用；根目录名称留下。若没有别的引用再用这个根，桌面版会从 `archive-roots.json` 清掉对应的本机路径，撤销时写回。两条路径都不进入资料库或 ZIP。
- 公开范围、检索、全库关系图、Markdown、操作记录和 Agent 不输出私有世界的名称与简介，也不输出外部档案的标题、相对路径、根目录名或附注。公开编年只回放公开世界中的公开事件。Agent `GET /backup` 去除私有世界、私有事件、参与者的秘密记录和外部档案信息。完整恢复请用界面导出的完整 ZIP。
- 秘密身份仍不是加密。完整 ZIP 继续包含秘密覆盖。

条目库的 `world` 字符串不参与世界合并。追加导入按稳定 id 带上新的世界、根目录和档案引用；id 已存在则保留当前记录，不按名称覆盖。

## 基础身份 Basics

以下字段值均为字符串。除两个新字段可省略外，其余均必填，未填写用 `""`，不要用 `null` 或数字。

| 键 | 界面名称 | 说明 |
|---|---|---|
| name | 姓名 | 角色在该档案中的姓名 |
| alias | 别名 | 自由文本 |
| age | 年龄 | 如 `"24"`；数字年龄参与 CoC 移动率计算 |
| gender | 性别 | 自由文本 |
| species | 族裔 | 保留历史键名 species，界面已改称族裔 |
| occupation | 身份 / 职业 | 自由文本 |
| affiliation | 所属 | 组织等 |
| height | 身高 | 如 `"167 cm"` |
| weight | 体重 | 如 `"49 kg"` |
| blood | 血型 | 自由文本 |
| birthday | 生日 | 自由文本 |
| birthplace | 出生地 | 自由文本 |
| residence? | 居住地 | 省略时迁移补空字符串 |
| measurements? | 三围 | 建议“胸围 / 腰围 / 臀围（cm）”，自由文本 |
| code | 身份编号 | 自由文本 |

## 档案 Profile

| 字段 | 类型 | 必填与用途 |
|---|---|---|
| basics | Basics | 必填，见上表 |
| portrait | string | 必填，图片引用或空字符串 |
| quote | string | 必填，引言 |
| summary | string | 必填，建议简短、约 2–3 行 |
| personality | string | 必填，性格 |
| appearance | string | 必填，外貌 |
| background | string | 必填，背景 |
| statusNote | string | 必填，当前版本状态备注 |
| events | Entry[] | 必填，经历；建议标题“年份 · 事件名” |
| relationships | Relationship[] | 必填，关系；建议标题“对象 · 关系” |
| customFields | Entry[] | 必填，自由主题 |
| attributes | Attribute[] | 必填，自定义属性 |
| skills | Skill[] | 必填，文字技能、法术、专长 |
| items | Item[] | 必填，角色物品 |
| gallery | Photo[] | 必填，影像 |
| conditions | Condition[] | 必填，身体状态 |
| coc? | CocSheet | 可省略整个字段；若填写则完整字段必填 |
| display? | Display | 可省略 |
| body? | BodyProfile | 可省略；body-validator 体型数据与人体图，见下文 |
| bodyImages? | BodyImages | 可省略；独立正背面图片和展示样式，见下文 |

所有必填列表无内容时用 `[]`。长文可使用换行，应用不将正文作为 HTML 执行；不需要嵌入 `<p>` 等标签。文字没有业务字数上限，但受文件与浏览器存储容量约束。

```ts
interface Entry { id: string; title: string; text: string }
interface Attribute { id: string; name: string; value: number } // 有限数值 0–9999
interface Skill extends Entry {
  rank: string;
  kind?: "skill" | "spell" | "specialty"; // 省略按技能展示
  common?: boolean; // 通用能力，精选阅读默认收起
  featured?: boolean; // 重点能力，覆盖默认收起规则
}
interface Item extends Entry { image: string }
interface Photo { id: string; image: string; caption: string }
interface Condition extends Entry {
  area: string; // 自由文本，保留既有部位与系统名称
  severity: "stable" | "notice" | "danger";
  // 以下为 v0.5.15 起可选字段
  partId?: PartId;
  category?: "injury" | "pathology" | "implant" | "mark" | "trait";
  summary?: string;
  tags?: string[];
  recordedAt?: string;
  integrity?: { current: number; max: number; label?: string };
  pinOffset?: { x: number; y: number };
  preferredSide?: "front" | "back";
}
interface Display { hideEmpty: boolean; hiddenBasics: (keyof Basics)[] }
interface CatalogEntry extends Entry {
  kind: "skill" | "spell" | "specialty" | "item";
  rank: string;
  common: boolean;
  tags?: string[]; // 最多 50 个，每个最多 100 字；编辑器保存时去空白、去重
  favorite?: boolean; // 条目库收藏，不影响角色中的精选能力
  source?: string; // 下一版起：来源（自由文本，如文档路径），最多 500 字
  sourceId?: string; // 下一版起：外部体系中的编号（如 D-32），最多 200 字
  extra?: Record<string, string>; // 下一版起：导入时未识别的列，原样保存并在导出时带回；最多 50 项，键 ≤100 字，值 ≤5000 字
}
```

`Relationship` 继承 `Entry`，增加可选 `targetCharacterId?: string`，指向资料库角色 ID。旧文字关系无需添加此字段。目标缺失时保留原描述，不按名称猜测目标。关联属于当前版本及当前身份；跳转目标使用默认公开版本。反向关联只检查其他角色的默认公开版本，不读取后期版本或秘密覆盖。

追加导入为副本时，同批导入角色之间的公开与秘密关联会重映射到新 ID。跳过的角色如果已存在则继续指向原角色；目标不在资料库时显示不可用。

`catalog` 保存共享文字模板，不保存角色物品图片。角色中的 `skills`、`items` 是独立副本。模板修改不联动已有角色。

`source`、`sourceId`、`extra` 均为可选字段，旧资料无需迁移，schemaVersion 仍为 2；旧版本打开含这些字段的资料库时会忽略它们。CSV / TSV 导入导出中对应列为「来源」（别名：出处、source）和「来源编号」（别名：来源id、sourceId、source_id）；其他未识别列存入 `extra`，导出时作为额外列写回。

## 体型 Body（可选，0.4.x 起）

独立图片不要求 `body` 参数。0.5.10 起可使用下列 `bodyImages`；`model` 为 0.5.11 起 3D 功能的可选字段：

```ts
interface BodyImages {
  front: string; // 本机图片引用或 ""
  back: string;  // 本机图片引用或 ""
  display?: "image" | "diagram"; // 省略按图片；diagram 为备用 SVG
  model?: "porcelain"; // 启用原创瓷质 3D；省略不启用
  layered?: boolean; // 优先显示分层手稿，保留其余回退字段
  template?: "female" | "male";
  heartRateBpm?: number; // 0–300，仅用于动画
}
```

分层图谱沿用当前剧情版本的 `conditions` 及整组秘密覆盖。部位 ID 以 [src/anatomy.ts](src/anatomy.ts) 的 33 项注册表为准，包含 18 个外观、8 个骨骼及 7 个内脏部位。左右按角色自身划分。明确的 `partId` 在分层手稿中优先，缺省时按 `area` 匹配外观层。无定位的全身或系统记录保留在原列表。原图分区编号和资料版本 2 不变。

数值条要求有限数，且 `0 ≤ current ≤ max`、`max > 0`。偏移两轴各限于 [-1, 1]。定位面仅在部位支持正背两面时生效。手稿模板、动画和部位图形均不产生额外外部资源引用。导出 Markdown 及搜索沿用当前公开或秘密档案范围。

开发版可选 `frontMap`、`backMap` 为相应原图同尺寸的 PNG 资源引用，必须同时保留该面原图。透明像素不参与点选。红色通道 1–13 依次表示头部、颈部、胸部、腹部、背部、右臂、左臂、右手、左手、右腿、左腿、右脚、左脚。完整备份收集并重映射分区引用。早期版本忽略分区，无法保证再次导出的备份保留它们。

启用 `model` 不删除图片，`display` 继续指定 3D 不可用时的回退。切换回图片 / SVG 时移除 `model`。秘密档案整体覆盖 `bodyImages`，未覆盖时沿用公开设置；完整 ZIP 收集保留的图片，迁移及恢复换名保留样式字段。0.5.10 忽略未知的 `model` 并按原图片 / SVG 展示；0.5.9 及更早版本的备份不识别 `bodyImages` 图片引用。3D 不产生外部模型路径，不写入虚构体型参数，schemaVersion 保持 2。

保存 [body-validator](https://github.com/SeverLanker/body-validator) 的角色参数和导出的正 / 背面图。旧资料没有此字段，无需迁移；schemaVersion 仍为 2。

```ts
interface BodyProfile {
  schema: "bodyval.character/1"; // 叙册内固定此值
  name: string;
  body_type: "adult_female" | "adult_male" | "teen_female" | "teen_male" | "child";
  height_cm: number;   // 30–300
  leg_length: number;  // -1–1
  head_scale: number;  // 0.5–2
  morphs: Record<string, number>; // 每项 -10–10，最多 200 项
  notes: string;
  front: string; // 正面图引用，规则同「图片引用」；"" 表示无图
  back: string;  // 背面图引用
}
```

- 导入时接受 `bodyval.character/1`、`/2`、`/3` 文件，只保留上面的通用字段；`hair_preset`、`outfit`、`brow_preset`、`hide_hair` 等 Godot 专用字段会被忽略。
- `front` / `back` 和照片一样计入完整备份 ZIP 的 `assets/`，追加导入与恢复时重新编号。
- 秘密档案可在 `overrides.body` 中整体覆盖体型（不按字段合并）；省略则沿用表层。
- 身体状态页的热区与 `Condition.area` 对应：头部、颈部、胸部、腹部、背部（仅背面）、左臂、右臂、左手、右手、左腿、右腿、左脚、右脚。为兼容旧资料，「躯干」记录会显示在胸部 / 腹部 / 背部上，「左臂」记录也会显示在左手上，依此类推；在筛选里选「躯干」时也会列出胸部、腹部等细分部位的记录。完整映射见 `src/body.ts` 的 `regionAliases`。

## 秘密档案 Secret

```ts
interface Secret {
  enabled: boolean;
  label: string;
  trigger: "portrait" | "name" | "emblem";
  theme: "prison" | "noir" | "clinical";
  overrides: Partial<Omit<Profile, "basics" | "coc">> & {
    basics?: Partial<Basics>;
    coc?: CocPatch;
  };
}
```

- 省略键表示沿用明档，填写 `""` 或 `[]` 表示明确清空，含义不同。
- `basics` 按单字段合并；`coc` 的 characteristics/state/overrides 按内部键合并。
- `skills`、`items`、`conditions` 等列表整体覆盖，不按条目 ID 合并。
- `enabled: false` 不会删除 overrides；备份仍包含这些内容。
- 秘密档案是叙事展示功能，不是加密。全文检索默认不搜索秘密；主动包含时只搜索已启用秘密档案的标题和显式覆盖字段。

## CoC 数值

```ts
interface CocSheet {
  characteristics: {
    STR: number; CON: number; SIZ: number; DEX: number;
    APP: number; INT: number; POW: number; EDU: number;
  };
  skills: CocSkill[];
  state: { hp: number; mp: number; san: number; luck: number };
  overrides: {
    hp: number | null; mp: number | null; san: number | null;
    mov: number | null; db: string | null; build: number | null;
  };
}
interface CocSkill {
  id: string; key: string; name: string; specialization: string; notes: string;
  base: number | null; value: number | null; featured: boolean;
  selected?: boolean; common?: boolean;
}
interface CocPatch {
  characteristics?: Partial<CocSheet["characteristics"]>;
  skills?: CocSkill[];
  state?: Partial<CocSheet["state"]>;
  overrides?: Partial<CocSheet["overrides"]>;
}
```

- 所有 CoC 数字必须为整数 0–9999；`build` 额外允许负整数，最低 −9999。不要把数值写成字符串。
- `state` 的四项都必填，尤其 `luck`。读取或 ZIP 恢复失败时可以预览补 50 的方案，但不会未经确认自动补值。追加导入仍严格校验，需先修正文件。
- `overrides` 对象必填；允许内部值为 `null` 表示自动计算。`db` 是不超过 80 字符的字符串或 `null`，其他覆盖值为整数或 `null`。
- `base: null` 跟随规则基础，`value: null` 跟随有效基础。闪避基础随 DEX，母语随 EDU。
- `skills` 最多 2000 项，同一张 CoC 表中技能 ID 不可重复。可用 `key: "custom"` 创建自定义数值技能，其他标准 key 可见 `src/coc.ts` 的 `skillCatalog`。
- HP/MP/SAN 当前值独立保存，不因上限变化自动恢复。
- 精选阅读显示重点技能，或值至少 50、超过基础且非通用的已选技能；可查看全部已选。

## 图片引用

- 空字符串：无图。
- `builtin:0`、`builtin:1`、`builtin:2`：应用内置演示图。
- 外部图片：仅文件名，可用字母、数字、下划线、连字符，扩展名为 png/jpg/jpeg/webp/gif；例如 `a12f_photo.png`，对应 ZIP 的 `assets/a12f_photo.png`。
- 不支持绝对路径、URL、`../` 或 data URL 作为角色图片字段。

## 最小可导入例子

此例不填写整个可选 `coc`，导入时会生成默认 CoC 表。以下 ID 仅作示例，实际生成时建议用 UUID。

```json
{
  "schemaVersion": 2,
  "characters": [{
    "id": "sample-character", "name": "示例角色", "collection": "示例世界",
    "favorite": false, "accent": "#53695c", "defaultVersionId": "sample-version",
    "createdAt": "2026-10-19T00:00:00.000Z", "updatedAt": "2026-10-19T00:00:00.000Z",
    "versions": [{
      "id": "sample-version", "name": "初始设定", "date": "", "note": "",
      "createdAt": "2026-10-19T00:00:00.000Z", "updatedAt": "2026-10-19T00:00:00.000Z",
      "profile": {
        "basics": {
          "name": "示例角色", "alias": "", "age": "24", "gender": "", "species": "",
          "occupation": "", "affiliation": "", "height": "", "weight": "", "blood": "",
          "birthday": "", "birthplace": "", "residence": "", "measurements": "", "code": "OC-001"
        },
        "portrait": "", "quote": "", "summary": "", "personality": "", "appearance": "",
        "background": "", "statusNote": "", "events": [], "relationships": [], "customFields": [],
        "attributes": [], "skills": [], "items": [], "gallery": [], "conditions": []
      },
      "secret": { "enabled": false, "label": "秘密档案", "trigger": "portrait", "theme": "prison", "overrides": {} }
    }]
  }],
  "catalog": []
}
```

提交前建议用应用的追加导入预览检查；源码环境也可调用 `validateLibrary()` 检查、`migrateLibrary()` 验证并生成迁移后的独立副本。不要直接修改正在运行的应用的 IndexedDB。
