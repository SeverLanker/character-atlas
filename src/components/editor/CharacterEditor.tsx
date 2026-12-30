import type { HistoryAction } from "../../useLibraryHistory";
import { CatalogPicker } from "../LibraryPicker";
import { useContext, useEffect, useRef, useState } from "react";
import { PortraitWork } from "../portrait-activity";
import {
  Check,
  Redo2,
  RotateCcw,
  Undo2,
  X,
} from "lucide-react";
import {
  pageMeta,
  type Basics,
  type CatalogEntry,
  type Character,
  type Overrides,
  type Page,
  type Profile,
  type Secret,
  type Version,
} from "../../model";
import { CatalogPanel } from "../CatalogPanel";
import { EditorArchive } from "./EditorArchive";
import { EditorSkills } from "./EditorSkills";
import { EditorCollection } from "./EditorCollection";
import { EditorStatus } from "./EditorStatus";
import { EditorVersions } from "./EditorVersions";
import { EditorSecret } from "./EditorSecret";
import { EditorCharacter } from "./EditorCharacter";

export interface EditorProps {
  historyAction?: HistoryAction;
  characters?: Character[];
  catalog?: CatalogEntry[];
  onCatalog?: (entries: CatalogEntry[]) => void;
  character: Character;
  version: Version;
  profile: Profile;
  hidden: boolean;
  page: Page;
  onPage: (p: Page) => void;
  onClose: () => void;
  onPatch: (patch: Overrides) => void;
  onInherit: (keys: (keyof Profile)[]) => void;
  onBasicInherit: (key: keyof Basics) => void;
  onSecret: (s: Partial<Secret>) => void;
  onCharacter: (
    p: Partial<Pick<Character, "name" | "collection" | "accent">>,
  ) => void;
  onVersion: (p: Partial<Pick<Version, "name" | "date" | "note">>) => void;
  onSelectVersion: (id: string) => void;
  onDuplicate: (name: string) => void;
  onDeleteVersion: () => void;
  onDeleteCharacter: () => void;
  onOpenLooks?: () => void;
  onUpload: (f: File) => Promise<string>;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onSetDefault: () => void;
  onSetHidden: (hidden: boolean) => void;
}

export function Editor(props: EditorProps) {
  const { activity } = useContext(PortraitWork);
  const importing = activity === "importing";
  const drawer = useRef<HTMLElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const root = drawer.current;
    root?.querySelector<HTMLElement>("button")?.focus();
    return () => previous?.focus();
  }, []);
  const {
    character: c,
    version: v,
    profile: p,
    hidden,
    page,
    onPatch: patch,
  } = props;
  const [tab, setTab] = useState<
    "content" | "versions" | "secret" | "character" | "catalog"
  >("content");
  const [picker, setPicker] = useState<"skills" | "items" | null>(null);
  const [versionName, setVersionName] = useState("");
  const [section, setSection] = useState<Page>(page);
  const sectionKeys: Record<Page, (keyof Profile)[]> = {
    archive: [
      "basics",
      "portrait",
      "quote",
      "summary",
      "display",
      "appearance",
      "personality",
      "background",
      "events",
      "relationships",
      "customFields",
    ],
    skills: ["coc", "attributes", "skills"],
    collection: ["items", "gallery"],
    status: ["coc", "conditions", "statusNote", "body", "bodyImages"],
  };
  return (
    <div
      className="inline-editor-wrap"
    >
      <aside
        ref={drawer}
        className="editor-drawer inline-editor"
        role="region"
        aria-label="编辑角色档案"
      >
        <header className="drawer-header">
          <div>
            <small>EDIT YOUR CHARACTER</small>
            <h2>编辑档案</h2>
          </div>
          <button
            className="icon-button"
            onClick={props.onClose}
            title={importing ? "取消本次导入并关闭编辑" : "关闭编辑"}
            aria-label={importing ? "取消本次导入并关闭编辑" : "关闭编辑"}
          >
            <X size={21} />
          </button>
        </header>
        <div className={"editing-context " + (hidden ? "secret-context" : "")}>
          <span>{c.name}</span>
          <i>/</i>
          <span>{v.name}</span>
          <b>{hidden ? "秘密档案" : "表层档案"}</b>
        </div>
        <nav className="editor-tabs">
          {(
            [
              { id: "content", name: "资料" },
              { id: "catalog", name: "条目库" },
              { id: "versions", name: "剧情版本" },
              { id: "secret", name: "秘密身份" },
              { id: "character", name: "角色" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={tab === t.id ? "active" : ""}
            >
              {t.name}
            </button>
          ))}
        </nav>
        <div className="editor-scroll">
          {tab === "catalog" && props.onCatalog && <CatalogPanel historyAction={props.historyAction} entries={props.catalog ?? []} onChange={props.onCatalog} profile={p} onPatch={patch} />}
          {tab === "content" && (
            <>
              <div className="editor-page-select">
                <label>
                  正在编辑
                  <select
                    value={section}
                    onChange={(e) => {
                      const p = e.target.value as Page;
                      setSection(p);
                      props.onPage(p);
                    }}
                  >
                    {pageMeta.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                {hidden && (
                  <button
                    className="text-button"
                    onClick={() => props.onInherit(sectionKeys[section])}
                  >
                    <RotateCcw size={13} />
                    本页恢复沿用
                  </button>
                )}
              </div>
              {hidden && (
                <p className="editor-hint">
                  未单独设置的内容沿用表层。输入后成为秘密档案的独立内容；空文字也会保留。
                </p>
              )}
              {section === "archive" && (
                <EditorArchive
                  onOpenLooks={activity === "idle" ? props.onOpenLooks : undefined}
                  hidden={hidden}
                  version={v}
                  profile={p}
                  patch={patch}
                  onUpload={props.onUpload}
                  characters={props.characters ?? []}
                  characterId={props.character.id}
                  onBasicInherit={props.onBasicInherit}
                />
              )}
              {section === "skills" && (
                <EditorSkills
                  profile={p}
                  patch={patch}
                  onUpload={props.onUpload}
                  onPickSkills={() => setPicker("skills")}
                />
              )}
              {section === "collection" && (
                <EditorCollection
                  profile={p}
                  patch={patch}
                  onUpload={props.onUpload}
                  onPickItems={() => setPicker("items")}
                />
              )}
              {section === "status" && (
                <EditorStatus
                  hidden={hidden}
                  version={v}
                  profile={p}
                  patch={patch}
                  onUpload={props.onUpload}
                  onInherit={props.onInherit}
                  characterId={c.id}
                />
              )}
            </>
          )}
          {tab === "versions" && (
            <EditorVersions
              character={c}
              version={v}
              versionName={versionName}
              onVersionName={setVersionName}
              onSelectVersion={props.onSelectVersion}
              onSetDefault={props.onSetDefault}
              onVersion={props.onVersion}
              onDuplicate={props.onDuplicate}
              onDeleteVersion={props.onDeleteVersion}
            />
          )}
          {tab === "secret" && (
            <EditorSecret
              characterId={c.id}
              hidden={hidden}
              version={v}
              onSecret={props.onSecret}
              onSetHidden={props.onSetHidden}
              onUpload={props.onUpload}
              onInherit={props.onInherit}
              onEnterContent={() => setTab("content")}
            />
          )}
          {tab === "character" && (
            <EditorCharacter
              character={c}
              onCharacter={props.onCharacter}
              onDeleteCharacter={props.onDeleteCharacter}
            />
          )}
        </div>
        <footer className="drawer-footer">
          <span role="status">
            <Check size={13} />
            {importing ? "导入中，离开会取消" : "更改自动保存"}
          </span>
          <button
            className="icon-button"
            aria-label="撤销修改"
            disabled={!props.canUndo}
            onClick={props.onUndo}
          >
            <Undo2 size={16} />
          </button>
          <button
            className="icon-button"
            aria-label="重做修改"
            disabled={!props.canRedo}
            onClick={props.onRedo}
          >
            <Redo2 size={16} />
          </button>
          <button className="button primary small" disabled={activity !== "idle"} onClick={props.onClose}>
            完成编辑
          </button>
        </footer>
      </aside>
      {picker && <CatalogPicker mode={picker} catalog={props.catalog ?? []} profile={p} onPatch={patch} onClose={() => setPicker(null)} />}
    </div>
  );
}
