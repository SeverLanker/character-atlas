import { templateFor } from "./anatomy";
import { AtlasProvider } from "./components/AtlasContext";
import { PortraitWork, type PortraitActivity } from "./components/portrait-activity";
import { syncReleasedArchiveRoots } from "./archive-machine";
import { useAgentBridge } from "./hooks/useAgentBridge";
import { DirectoryCoverStage, DossierVisualStage, type VisualPlateMode } from "./components/VisualStage";
import { isMavatarAsset, portraitMediaKind, readPortraitAmbientMode } from "./portrait-media";
import { APP_THEMES } from "./theme";
import { reducedMotion } from "./motion";
import { dossierCommands, walletDocuments } from "./dossier";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  ContactRound,
  Copy,
  Undo2,
  Redo2,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Clock3,
  Globe,
  HardDrive,
  Info,
  LibraryBig,
  Network,
  LoaderCircle,
  LockKeyhole,
  PencilLine,
  Plus,
  Settings2,
  ShieldCheck,
  Star,
  X,
} from "lucide-react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  createCharacter,
  defaultVersion,
  duplicateVersion,
  effectiveProfile,
  pageMeta,
  type Character,
  type Library,
  type Page,
  assetRefs,
  migrateLibrary,
} from "./model";
import { seedLibrary } from "./seed";
import {
  desktop,
  downloadBytes,
  exportBackup,
  libraryLocation,
  loadLibrary,
  parseBackup,
  putImage,
  restoreBackup,
  relocateLibrary,
  readAsset,
  recordBackupExport,
  prepareBackupRecovery,
  preserveOriginal,
  readRawLibrary,
  appendLibraryImport,
} from "./storage";
import { useLibraryHistory } from "./useLibraryHistory";
import { catalogDraftNeedsAttention } from "./hooks/useCatalogDraft";
import { BookPages } from "./components/BookPages";
import { RecoveryPanel } from "./components/RecoveryPanel";
import type { SearchHit } from "./search";
import { ReadingView } from "./components/ReadingView";
import { VersionCompare } from "./components/VersionCompare";
import { Portrait } from "./components/Portrait";
import { Modal, type Confirm } from "./views/Modal";
import { ShelfView } from "./views/ShelfView";
import type { MarkdownScope } from "./views/ExportMarkdownModal";
import { worldsInScope, worldLabelMap, type WorldScope } from "./worlds";
import type { ChronicleLocation } from "./views/WorldChronicle";
import { useAppKeyboard } from "./hooks/useAppKeyboard";
import { queueSave, useAutosave } from "./hooks/useAutosave";
import { useAppTheme } from "./hooks/useAppTheme";
import { useShelfSelection } from "./hooks/useShelfSelection";
import { countAffectedRelationships, deleteCharacters, moveToCollection, setFavorite, subsetLibrary } from "./batch";

const Lookbook = lazy(() => import("./views/Lookbook"));
const Editor = lazy(() => import("./components/Editor").then((module) => ({ default: module.Editor })));
const DocumentWallet = lazy(() => import("./components/DocumentWallet").then((module) => ({ default: module.DocumentWallet })));
const CatalogPanel = lazy(() => import("./components/CatalogPanel").then((module) => ({ default: module.CatalogPanel })));
const WorldOverview = lazy(() => import("./views/WorldOverview").then((module) => ({ default: module.WorldOverview })));
const RelationshipGraphView = lazy(() => import("./views/RelationshipGraphView").then((module) => ({ default: module.RelationshipGraphView })));
const LibrarySettingsModal = lazy(() => import("./views/LibrarySettingsModal").then((module) => ({ default: module.LibrarySettingsModal })));
const ExportMarkdownModal = lazy(() => import("./views/ExportMarkdownModal").then((module) => ({ default: module.ExportMarkdownModal })));
const KomaPlayer = lazy(() => import("./components/KomaPlayer").then((module) => ({ default: module.KomaPlayer })));
const MavatarLightbox = lazy(() => import("./components/MavatarPlayer").then((module) => ({ default: module.MavatarLightbox })));
const DocumentPickupOverlay = lazy(() => import("./components/DocumentPickupOverlay").then((module) => ({ default: module.DocumentPickupOverlay })));

function ChunkFallback({ label }: { label: string }) {
  return <p role="status">{label}</p>;
}
/** 书架的筛选 / 搜索 / 排序（多选需要在 Hook 里提前拿到可见结果，所以提出为函数）。 */
function filterCharacters(library: Library | null, filter: string, search: string, sort: string): Character[] {
  if (!library) return [];
  return library.characters
    .filter(
      (c) =>
        (filter === "全部角色" ||
          (filter === "特别收藏" && c.favorite) ||
          c.collection === filter) &&
        [
          c.name,
          c.collection,
          ...c.versions.map((v) => v.profile.basics.name),
        ].some((s) => s.toLowerCase().includes(search.toLowerCase())),
    )
    .sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name, "zh-CN")
        : b.updatedAt.localeCompare(a.updatedAt),
    );
}
export default function App() {
  const [themePref, setThemePref] = useAppTheme();
  const history = useLibraryHistory();
  const { library, setLibrary, undo, redo, canUndo, canRedo, lastAction, getState: getHistoryState, lock: lockHistory } = history;
  const [loadError, setLoadError] = useState("");
  const [activeId, setActiveId] = useState(""),
    [versionId, setVersionId] = useState(""),
    [page, setPage] = useState<Page>("archive"),
    [hidden, setHidden] = useState(false),
    // Bumped on each identity switch; drives the brief glitch, cleared after it plays.
    [glitch, setGlitch] = useState(0),
    [catalogOpen, setCatalogOpen] = useState(false),
    [graphOpen, setGraphOpen] = useState(false),
    [worldOpen, setWorldOpen] = useState(false),
    [openWorldId, setOpenWorldId] = useState<string | null>(null),
    [worldScope, setWorldScope] = useState<WorldScope>("owner"),
    [shelf, setShelf] = useState(true),
    [editing, setEditing] = useState(false);
  const [chronicle, setChronicle] = useState<ChronicleLocation>();
  const [filter, setFilter] = useState("全部角色"),
    [search, setSearch] = useState(""),
    [sort, setSort] = useState("recent"),
    [layout, setLayout] = useState<"grid" | "list">("grid");
  const [modal, setModal] = useState<
      "library" | "new" | "identity" | "looks" | "copyVersion" | "batchMove" | null
    >(null),
    [confirm, setConfirm] = useState<Confirm | null>(null),
    [preview, setPreview] = useState<{ ref: string; caption: string } | null>(
      null,
    );
  const [copyName, setCopyName] = useState("");
  const [markdownScope, setMarkdownScope] = useState<MarkdownScope | null>(null);
  const [backupRevision, setBackupRevision] = useState(0);
  const [comparing, setComparing] = useState(false);
  const [relationTrail, setRelationTrail] = useState<{ characterId: string; versionId: string; page: Page; hidden: boolean }[]>([]);
  const [searchHit, setSearchHit] = useState<SearchHit | null>(null);
  const [walletFocus, setWalletFocus] = useState<string | null>(null);
  const [previewCharId, setPreviewCharId] = useState("");
  const [komaPreview, setKomaPreview] = useState<HTMLDivElement | null>(null);
  const [portraitActivity, setPortraitActivity] = useState<PortraitActivity>("idle");
  const [plateMode, setPlateMode] = useState<VisualPlateMode>("portrait");
  const [pickedDocId, setPickedDocId] = useState<string | null>(null);
  const [inlineEdit, setInlineEdit] = useState(false);
  const [bodyFilter, setBodyFilter] = useState({ scope: "", area: "全部" });
  const [newName, setNewName] = useState(""),
    [newCollection, setNewCollection] = useState(""),
    [busy, setBusy] = useState(false),
    [toast, setToast] = useState(""),
    [location, setLocation] = useState("");
  const shelfVisible = shelf && !catalogOpen && !graphOpen && !worldOpen;
  const selection = useShelfSelection(
    shelfVisible ? filterCharacters(library, filter, search, sort).map((x) => x.id) : [],
  );
  const [moveTarget, setMoveTarget] = useState("");
  const latest = useRef<Library | null>(null),
    toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  latest.current = library;
  function closePanels() {
    setCatalogOpen(false);
    setGraphOpen(false);
    setWorldOpen(false);
  }
  function openWorlds() {
    setChronicle(undefined);
    setShelf(true);
    setCatalogOpen(false);
    setGraphOpen(false);
    setWorldOpen(true);
    setOpenWorldId(null);
    setEditing(false);
    setHidden(false);
  }
  const notify = useCallback((text: string) => {
    setToast(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 4200);
  }, []);
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  const seenLibrary = useRef<Library | null>(null);
  useEffect(() => {
    const previous = seenLibrary.current;
    seenLibrary.current = library;
    if (!previous || !library || previous === library) return;
    void syncReleasedArchiveRoots(previous, library).catch(() => notify("本机根目录映射没有更新，原文件没有改动"));
  }, [library, notify]);
  useEffect(() => {
    if (!glitch) return;
    const timer = setTimeout(() => setGlitch(0), 450);
    return () => clearTimeout(timer);
  }, [glitch]);
  useEffect(() => {
    let live = true;
    loadLibrary()
      .then((value) => {
        if (live) setLibrary(value ?? migrateLibrary(seedLibrary()));
      })
      .catch((error) => {
        if (live) setLoadError(String(error));
      });
    libraryLocation()
      .then(setLocation)
      .catch(() => setLocation("无法读取资料库路径"));
    return () => {
      live = false;
    };
  }, []);
  const { saveState, saveError, flush } = useAutosave(library);
  const agentBusy = useAgentBridge(history, flush, busy);
  useEffect(() => {
    if (!desktop) return;
    let cleanup: (() => void) | undefined;
    let disposed = false;
    getCurrentWindow()
      .onCloseRequested(async (event) => {
        event.preventDefault();
        if (catalogDraftNeedsAttention()) { notify("模板草稿尚未保存到本机，请先保存模板或复制内容，再关闭程序"); return; }
        let release: () => void;
        try { release = lockHistory(); }
        catch { notify("资料正在处理，请完成后再关闭窗口"); return; }
        try {
          await flush(true);
          const current = getHistoryState().current;
          if (current) await queueSave(current, true);
          await getCurrentWindow().destroy();
        } catch (error) {
          notify("保存失败，窗口保持打开：" + String(error));
        } finally { release(); }
      })
      .then((fn) => {
        if (disposed) fn();
        else cleanup = fn;
      });
    return () => {
      disposed = true;
      cleanup?.();
    };
  }, [notify, flush, getHistoryState, lockHistory]);
  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => { if (catalogDraftNeedsAttention()) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, []);
  useEffect(() => {
    if (!(modal || confirm || preview)) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [modal, confirm, preview]);
  const c = library?.characters.find((c) => c.id === activeId),
    v = c?.versions.find((v) => v.id === versionId) ?? c?.versions[0],
    p = v ? effectiveProfile(v, hidden) : undefined;
  const readingHit = searchHit && searchHit.characterId === c?.id && searchHit.versionId === v?.id &&
    searchHit.hidden === hidden && searchHit.page === page && !inlineEdit && !editing ? searchHit : null;
  useEffect(() => {
    if (shelf || !readingHit) setSearchHit(null);
  }, [shelf, readingHit]);
  const pageIndex = pageMeta.findIndex((item) => item.id === page);
  function goPage(direction: number) {
    setPage(
      pageMeta[
        Math.max(0, Math.min(pageMeta.length - 1, pageIndex + direction))
      ].id,
    );
  }
  useAppKeyboard({ editing, modal, confirm, preview, shelf, busy: busy || agentBusy || portraitActivity === "importing", undo, redo, setConfirm, setPreview, setModal, setEditing, setPage, selecting: selection.selecting, exitSelecting: selection.exit });
  useEffect(() => {
    if (!library || !activeId) return;
    const active = library.characters.find((item) => item.id === activeId);
    if (!active) {
      setShelf(true);
            closePanels();
      setEditing(false);
      setModal(null);
      setHidden(false);
    } else if (!active.versions.some((item) => item.id === versionId)) {
      setVersionId(defaultVersion(active).id);
      setHidden(false);
    } else if (
      !active.versions.find((item) => item.id === versionId)?.secret.enabled
    )
      setHidden(false);
  }, [library, activeId, versionId]);
  function enter(character: Character) {
    setChronicle(undefined);
    setRelationTrail([]);
    setSearchHit(null);
    setActiveId(character.id);
    setVersionId(defaultVersion(character).id);
    setPage("archive");
    setHidden(false);
    setShelf(false);
    closePanels();
    setEditing(false);
  }
  const { updateCharacter, updateVersion, updateDocuments, patchProfile, inherit, basicInherit, patchSecret } =
    dossierCommands(setLibrary, c?.id, v?.id, hidden, v);
  function openLooks() {
    setToast("");
    setModal("looks");
  }
  function selectVersion(id: string) {
    setVersionId(id);
    setHidden(false);
  }
  function openRelated(character: Character) {
    if (!c || !v) return;
    const trail = [...relationTrail, { characterId: c.id, versionId: v.id, page, hidden }];
    enter(character);
    setRelationTrail(trail);
  }
  function returnRelated() {
    const previous = relationTrail.at(-1);
    if (!previous || !library?.characters.some(role => role.id === previous.characterId)) return;
    setActiveId(previous.characterId); setVersionId(previous.versionId); setPage(previous.page);
    setHidden(previous.hidden); setEditing(false); setSearchHit(null);
    setRelationTrail(relationTrail.slice(0, -1));
  }
  function duplicate(name: string) {
    if (!v || !c) return;
    const copy = duplicateVersion(v, name);
    updateCharacter({ versions: [...c.versions, copy] }, true);
    setVersionId(copy.id);
    setHidden(false);
    notify("已复制为独立的剧情版本");
  }
  function reveal() {
    if (!v?.secret.enabled) return;
    setHidden((value) => !value);
    if (!reducedMotion()) setGlitch((n) => n + 1);
  }
  async function runExport() {
    if (!library) return;
    setBusy(true);
    try {
      await flush().catch(() => {});
      const bytes = await exportBackup(library);
      const dispatched = await downloadBytes(
        bytes,
        "叙册备份-" + new Date().toISOString().slice(0, 10) + ".zip",
      );
      if (!dispatched) return;
      await recordBackupExport();
      setBackupRevision((value) => value + 1);
      notify("完整备份已准备好");
    } catch (error) {
      notify("备份失败：" + String(error));
    } finally {
      setBusy(false);
    }
  }
  async function moveLibrary() {
    setBusy(true);
    try {
      await flush();
      const path = await relocateLibrary();
      if (path) {
        setLocation(path);
        notify("资料库已复制到新位置，原位置保留");
      }
    } catch (error) {
      notify("迁移失败：" + String(error));
    } finally {
      setBusy(false);
    }
  }
  async function beforeRecovery() {
    const release = history.lock();
    setBusy(true);
    try { await flush(true); }
    catch (error) { release(); setBusy(false); throw error; }
    return () => { release(); setBusy(false); };
  }
  async function applyRecoveredLibrary(candidate: Library) {
    for (const ref of assetRefs(candidate)) await readAsset(ref);
    await flush();
    await queueSave(candidate, true);
    setLibrary(candidate, true);
    setLoadError(""); setActiveId(""); setShelf(true); closePanels();
    setEditing(false); setHidden(false); setModal(null);
    notify("资料已恢复，原件已保留");
  }
  async function pickRestore(file: File) {
    try {
      if (file.size > 256 * 1024 * 1024) throw new Error("备份文件超过 256 MB");
      const bytes = new Uint8Array(await file.arrayBuffer());
      let importBytes = bytes;
      let rawOriginal: unknown = null;
      let changes: string[] = [];
      let data;
      try { data = parseBackup(bytes); }
      catch (originalError) {
        try {
          const proposal = prepareBackupRecovery(bytes);
          data = proposal; importBytes = proposal.repairedBytes;
          rawOriginal = proposal.raw; changes = proposal.changes;
        } catch { throw originalError; }
      }
      setConfirm({
        title: changes.length ? "预览修复并恢复备份？" : "恢复资料库备份？",
        message: `备份包含 ${data.library.characters.length} 个可加载角色。恢复后将替换当前资料库。${changes.length ? "以下改动需要你确认，修复前原件会保留：\n" + changes.join("\n") : "建议先导出当前资料。"}`,
        label: changes.length ? "保留原件并修复导入" : "恢复并替换",
        danger: true,
        action: async () => {
          await flush();
          if (rawOriginal !== null) {
            await preserveOriginal(rawOriginal);
            await preserveOriginal(await readRawLibrary());
          }
          const result = await restoreBackup(importBytes);
          setLibrary(result, true);
          setActiveId("");
          setShelf(true);
            closePanels();
          setEditing(false);
          setHidden(false);
          setModal(null);
          notify("资料库已恢复，图片已一并导入");
        },
      });
    } catch (error) {
      notify("无法恢复：" + String(error));
    }
  }
  async function performConfirm() {
    if (!confirm) return;
    setBusy(true);
    try {
      await confirm.action();
      setConfirm(null);
    } catch (error) {
      notify("操作失败：" + String(error));
    } finally {
      setBusy(false);
    }
  }
  function toggleFavorite(character: Character) {
    setLibrary(
      (lib) =>
        lib
          ? {
              ...lib,
              characters: lib.characters.map((item) =>
                item.id === character.id
                  ? { ...item, favorite: !item.favorite }
                  : item,
              ),
            }
          : lib,
      true,
    );
  }
  /** 批量修改：走 batch.ts 的纯函数（含 validateLibrary），一次 setLibrary checkpoint = 撤销栈一步。 */
  function applyBatch(update: (lib: Library) => Library, message: string) {
    const current = latest.current;
    if (!current) return;
    try {
      const next = update(current); // 校验失败会在这里抛出，资料库保持不变
      if (next === current) return notify("所选角色已经是这个状态");
      setLibrary(next, true);
      notify(message);
    } catch (error) {
      notify("批量操作失败：" + String(error));
    }
  }
  function namesOf(ids: string[]) {
    const names = (library?.characters ?? []).filter((x) => ids.includes(x.id)).map((x) => "“" + x.name + "”");
    return names.slice(0, 5).join("、") + (names.length > 5 ? ` 等 ${names.length} 位` : "");
  }
  async function exportSelectedBackup() {
    if (!library || !selection.selectedIds.length) return;
    setBusy(true);
    try {
      await flush().catch(() => {});
      const bytes = await exportBackup(subsetLibrary(latest.current ?? library, selection.selectedIds));
      const ok = await downloadBytes(bytes, `叙册备份-所选${selection.selectedIds.length}位-${new Date().toISOString().slice(0, 10)}.zip`);
      if (ok) notify("所选角色的备份已导出（含秘密档案，可用于恢复或追加导入）");
    } catch (error) {
      notify("备份失败：" + String(error));
    } finally {
      setBusy(false);
    }
  }
  function confirmBatchDelete() {
    if (!library) return;
    const ids = [...selection.selectedIds];
    if (!ids.length) return;
    const affected = countAffectedRelationships(library, ids);
    setConfirm({
      title: `删除所选的 ${ids.length} 位角色？`,
      message:
        `将删除 ${namesOf(ids)}，包括它们的全部剧情版本和秘密档案。` +
        (affected ? `其他角色中有 ${affected} 条关系指向这些角色，关系条目会保留，但不再关联到角色。` : "") +
        "可以用「撤销」一次恢复。",
      label: `删除 ${ids.length} 位角色`,
      danger: true,
      action: async () => {
        await flush().catch(() => {});
        applyBatch((lib) => deleteCharacters(lib, ids), `已删除 ${ids.length} 位角色，可撤销`);
        selection.clear();
      },
    });
  }
  function newCharacter() {
    const name = newName.trim();
    if (!name) return;
    const character = createCharacter(name, newCollection.trim() || "未分类");
    setLibrary(
      (lib) =>
        lib ? { ...lib, characters: [...lib.characters, character] } : lib,
      true,
    );
    setModal(null);
    setNewName("");
    setNewCollection("");
    enter(character);
    setEditing(true);
    notify("新的故事，已经翻开");
  }
  if (loadError)
    return (
      <div className="load-screen">
        <CircleAlert size={35} />
        <h1>资料库暂时无法读取</h1>
        <p>原有资料没有被覆盖。请重试，或检查桌面资料库文件。</p>
        <code>{loadError}</code>
        <RecoveryPanel failed onApply={applyRecoveredLibrary} beforeApply={beforeRecovery} />
        <button
          className="button primary"
          onClick={() => window.location.reload()}
        >
          重新读取
        </button>
      </div>
    );
  if (!library)
    return (
      <div className="load-screen">
        <BookOpen size={35} />
        <h1>正在翻开你的设定集…</h1>
        <LoaderCircle size={20} className="spin" />
      </div>
    );
  const groups = [...new Set(library.characters.map((c) => c.collection))];
  const filtered = filterCharacters(library, filter, search, sort);
  const previewCharacter =
    filtered.find((item) => item.id === previewCharId) ?? filtered[0];
  const previewIndex = previewCharacter
    ? filtered.findIndex((item) => item.id === previewCharacter.id)
    : 0;
  const atlasScope = JSON.stringify([c?.id, v?.id, hidden, p?.bodyImages?.layered, p && templateFor(p)]);
  const selectedBodyArea = bodyFilter.scope === atlasScope ? bodyFilter.area : "全部";
  const setSelectedBodyArea = (area: string) => setBodyFilter({ scope: atlasScope, area });
  const activeWallet = c && v ? walletDocuments(v, hidden) : { documents: [], inherited: false };
  const reuseKoma = !shelf && !catalogOpen && !worldOpen && !graphOpen &&
    plateMode === "portrait" && !!preview && preview.ref === p?.portrait && portraitMediaKind(preview.ref) === "komarig";

  function handleSelectPage(nextPage: Page) {
    setPage(nextPage);
    if (nextPage === "status") setPlateMode("body");
    else if (nextPage === "collection") setPlateMode("gallery");
    else if (plateMode === "body" || plateMode === "gallery") setPlateMode("portrait");
  }

  return (
    <div
      className={"app artbook-app " + (hidden && !shelf ? "revealed-app" : "")}
      style={{ "--character-accent": c?.accent ?? "#53695c" } as CSSProperties}
    >
      <aside className="sidebar binding-rail">
        <button
          className="brand"
          aria-label="叙册"
          data-label="叙册"
          data-mark="叙"
          onClick={() => {
            setShelf(true);
            closePanels();
            setHidden(false);
            setEditing(false);
            setInlineEdit(false);
            setPickedDocId(null);
          }}
        >
          <span className="brand-mark">
            <BookOpen size={20} strokeWidth={1.4} />
          </span>
          <span>
            <b>
              叙册<span>·</span>
            </b>
            <small>CHARACTER ATLAS</small>
          </span>
        </button>
        <div className="sidebar-section-label">我的创作空间</div>
        <button
          className={
            "sidebar-link " + (!catalogOpen && !graphOpen && !worldOpen && shelf && filter === "全部角色" ? "active" : "")
          }
          aria-label={`角色书架，${library.characters.length} 位`}
          data-label="角色书架"
          data-mark="架"
          onClick={() => {
            setShelf(true);
            closePanels();
            setFilter("全部角色");
            setEditing(false);
            setInlineEdit(false);
            setPickedDocId(null);
          }}
        >
          <LibraryBig size={18} />
          <span>角色书架</span>
          <small>{library.characters.length.toString().padStart(2, "0")}</small>
        </button>
        <button
          className={
            "sidebar-link " + (!catalogOpen && !graphOpen && !worldOpen && shelf && filter === "特别收藏" ? "active" : "")
          }
          aria-label="特别收藏"
          data-label="特别收藏"
          data-mark="藏"
          onClick={() => {
            setShelf(true);
            closePanels();
            setFilter("特别收藏");
            setEditing(false);
            setInlineEdit(false);
            setPickedDocId(null);
          }}
        >
          <Star size={18} />
          <span>特别收藏</span>
        </button>
        <button className={"sidebar-link " + (catalogOpen ? "active" : "")} aria-label={`条目库管理，${library.catalog?.length ?? 0} 条`} data-label="条目库管理" data-mark="条" onClick={() => {
          setShelf(true); setGraphOpen(false); setWorldOpen(false); setCatalogOpen(true); setEditing(false); setHidden(false); setPickedDocId(null);
        }}><LibraryBig size={18} /><span>条目库管理</span><small>{library.catalog?.length ?? 0}</small></button>
        <button className={"sidebar-link " + (graphOpen ? "active" : "")} aria-label="关系图" data-label="关系图" data-mark="图" onClick={() => {
          setShelf(true); setCatalogOpen(false); setGraphOpen(true); setWorldOpen(false); setEditing(false); setHidden(false); setPickedDocId(null);
        }}><Network size={18} /><span>关系图</span></button>
        <button className={"sidebar-link " + (worldOpen && !catalogOpen && !graphOpen ? "active" : "")} aria-label={`世界，${(library.worlds ?? []).length} 个`} data-label="世界" data-mark="世" onClick={openWorlds}>
          <Globe size={18} /><span>世界</span><small>{(library.worlds ?? []).length.toString().padStart(2, "0")}</small>
        </button>
        <div className="sidebar-section-label series-label">
          分组<span>{groups.length}</span>
        </div>
        {groups.map((group) => (
          <button
            key={group}
            className={
              "sidebar-link series-link " +
              (!catalogOpen && !graphOpen && !worldOpen && shelf && filter === group ? "active" : "")
            }
            onClick={() => {
              setShelf(true);
              closePanels();
              setFilter(group);
              setEditing(false);
            }}
          >
            <span className="series-dot" />
            <span>{group || "未分类"}</span>
            <small>
              {library.characters.filter((c) => c.collection === group).length}
            </small>
          </button>
        ))}
        <div className="sidebar-section-label recent-label">角色速览</div>
        <div className="recent-characters">
          {library.characters.slice(0, 6).map((character) => (
            <button
              key={character.id}
              className={!shelf && activeId === character.id ? "active" : ""}
              onClick={() => enter(character)}
            >
              <Portrait image={defaultVersion(character).profile.portrait} />
              <span>
                <b className="recent-name">{character.name}</b>
                <small>
                  {defaultVersion(character).profile.basics.occupation ||
                    "故事待续"}
                </small>
              </span>
              {character.id === activeId && !shelf && (
                <span className="reading-dot" />
              )}
            </button>
          ))}
        </div>
        <div className="rail-theme-dots" role="group" aria-label="快捷切换主题">
          {APP_THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`rail-theme-dot${themePref.theme === t.id && !themePref.followSystem ? " active" : ""}`}
              style={{ background: t.swatches[3] }}
              title={`切换主题：${t.name}`}
              aria-label={`快捷切换主题：${t.name}`}
              onClick={() => setThemePref({ theme: t.id, followSystem: false })}
            />
          ))}
        </div>
        <div className="sidebar-bottom">
          <div className="private-note">
            <ShieldCheck size={16} />
            <span>你的世界，只属于你。</span>
          </div>
          <button
            className="library-button"
            aria-label={saveState === "error" ? "本地资料库，保存需要处理" : "本地资料库"}
            data-label="本地资料库"
            data-mark="库"
            onClick={() => setModal("library")}
          >
            <span className="library-icon">
              <HardDrive size={17} />
            </span>
            <span>
              本地资料库
              <small>
                {saveState === "error" ? "保存需要处理" : "所有故事，妥善收存"}
              </small>
            </span>
            <Settings2 size={16} />
          </button>
        </div>
      </aside>
      <div className="app-main">
        <header className="app-header">
          <div className="breadcrumb">
            <span>私人设定集</span>
            <ChevronRight size={13} />
            <strong>{catalogOpen ? "条目库管理" : graphOpen ? "关系图" : worldOpen ? "世界概览" : shelf ? "角色书架" : c?.name}</strong>
            {!shelf && (
              <>
                <ChevronRight size={13} />
                <span>{pageMeta[pageIndex].name}</span>
              </>
            )}
          </div>
          <div className="header-actions">
            <button
              className={"save-indicator " + saveState}
              onClick={() =>
                saveState === "error"
                  ? setModal("library")
                  : notify("资料保存在本机，不会上传到云端")
              }
              title={saveError || "资料保存在本机"}
            >
              {saveState === "saving" ? (
                <LoaderCircle className="spin" size={13} />
              ) : saveState === "error" ? (
                <CircleAlert size={13} />
              ) : (
                <CheckCheck size={14} />
              )}
              <span>
                {saveState === "saving"
                  ? "正在保存"
                  : saveState === "error"
                    ? "保存失败"
                    : "已在本地保存"}
              </span>
            </button>
            <span className="header-divider" />
            <button
              className="icon-button"
              aria-label="打开资料库设置"
              onClick={() => setModal("library")}
            >
              <Settings2 size={17} />
            </button>
          </div>
        </header>
        <PortraitWork.Provider value={{ activity: portraitActivity, report: setPortraitActivity }}>
        <main className={shelf ? "shelf-main" : "dossier-main"}>
          {catalogOpen ? (
            <section className="catalog-management">
              <div className="shelf-heading">
                <div><span className="eyebrow">SHARED COLLECTION</span><h1>条目库管理</h1><p>整理可复用的技能、法术、专长与物品设定。</p></div>
                <div className="coc-edit-actions">
                  <button className="button small" disabled={!canUndo} onClick={undo}>撤销</button>
                  <button className="button small" disabled={!canRedo} onClick={redo}>重做</button>
                </div>
              </div>
              <Suspense fallback={<ChunkFallback label="正在打开条目库…" />}>
                <CatalogPanel historyAction={lastAction} entries={library.catalog ?? []} onChange={(catalog) => setLibrary((lib) => lib ? { ...lib, catalog } : lib, true)} />
              </Suspense>
            </section>
          ) : worldOpen ? (
            <Suspense fallback={<ChunkFallback label="正在打开世界概览…" />}>
              <WorldOverview
                library={library}
                scope={worldScope}
                onScope={scope => { setWorldScope(scope); setChronicle(undefined); }}
                openWorldId={openWorldId}
                onOpenWorld={setOpenWorldId}
                onBack={() => { setOpenWorldId(null); setChronicle(undefined); }}
                start={chronicle}
                onStage={(character, stageId, secret, location) => {
                  enter(character);
                  setInlineEdit(false); setComparing(false); setPlateMode("portrait"); setPickedDocId(null);
                  if (stageId) setVersionId(stageId);
                  setHidden(secret && worldScope === "owner");
                  setChronicle(location);
                }}
                onChange={(next, expected) => {
                  const release = history.lock();
                  try {
                    if (expected && history.getState().current !== expected) throw new Error("资料库已变化，未覆盖新修改。表单已保留，请核对后重新保存。");
                    setLibrary(next, true);
                  } finally { release(); }
                }}
                onEnterCharacter={enter}
                canUndo={canUndo}
                canRedo={canRedo}
                undo={undo}
                redo={redo}
              />
            </Suspense>
          ) : graphOpen ? (
            <section className="graph-page">
              <div className="shelf-heading">
                <div><span className="eyebrow">CONNECTIONS</span><h1>关系图</h1><p>角色之间的关联，来自各角色默认公开版本的人际关系。</p></div>
              </div>
              <div className="world-form inline">
                <label>按剧情回看人物关系
                  <select aria-label="选择关系图世界" value="" onChange={e => {
                    const worldId = e.target.value;
                    if (!worldId) return;
                    openWorlds(); setOpenWorldId(worldId); setChronicle({ worldId, graph: true });
                  }}>
                    <option value="">选择公开世界，打开动态关系图</option>
                    {[...worldLabelMap(worldsInScope(library, "public"))].map(([id, label]) => <option value={id} key={id}>{label}</option>)}
                  </select>
                </label>
                <button className="button" onClick={openWorlds}>管理世界事件</button>
              </div>
              <Suspense fallback={<ChunkFallback label="正在打开关系图…" />}>
                <RelationshipGraphView library={library} onOpen={enter} />
              </Suspense>
            </section>
          ) : shelf ? (
            <div className="artbook-split-stage is-directory">
              <DirectoryCoverStage
                character={previewCharacter}
                index={Math.max(0, previewIndex)}
                total={filtered.length}
                onEnter={(character) => {
                  selection.exit();
                  setPlateMode("portrait");
                  setInlineEdit(false);
                  setPickedDocId(null);
                  enter(character);
                }}
              />
              <section className="folio-stage directory-folio-stage">
                <div className="folio-scroll">
                  <ShelfView
                    library={library}
                    filter={filter}
                    groups={groups}
                    onSelectFilter={(next) => {
                      setFilter(next);
                      setEditing(false);
                    }}
                    filtered={filtered}
                    search={search}
                    setSearch={setSearch}
                    sort={sort}
                    setSort={setSort}
                    layout={layout}
                    setLayout={setLayout}
                    canUndo={canUndo}
                    canRedo={canRedo}
                    undo={undo}
                    redo={redo}
                    onNewCharacter={() => setModal("new")}
                    onOpenGraph={() => { setCatalogOpen(false); setWorldOpen(false); setGraphOpen(true); }}
                    onOpenWorlds={openWorlds}
                    previewId={previewCharacter?.id}
                    onPreviewCharacter={setPreviewCharId}
                    enter={(character) => {
                      selection.exit();
                      setPlateMode("portrait");
                      setInlineEdit(false);
                      setPickedDocId(null);
                      enter(character);
                    }}
                    toggleFavorite={toggleFavorite}
                    selecting={selection.selecting}
                    selectedIds={selection.selectedIds}
                    onToggleSelecting={selection.toggleMode}
                    onCardSelect={selection.select}
                    onSelectAll={selection.selectAll}
                    onClearSelection={selection.clear}
                    batch={{
                      favorite: (value) => {
                        const ids = selection.selectedIds;
                        applyBatch((lib) => setFavorite(lib, ids, value), value ? `已收藏 ${ids.length} 位角色` : `已取消收藏 ${ids.length} 位角色`);
                      },
                      move: () => { setMoveTarget(""); setModal("batchMove"); },
                      exportMarkdown: () => setMarkdownScope({ kind: "selection", ids: [...selection.selectedIds] }),
                      exportBackup: () => void exportSelectedBackup(),
                      remove: confirmBatchDelete,
                    }}
                    onSearchHit={(hit) => {
                      setActiveId(hit.characterId); setVersionId(hit.versionId); handleSelectPage(hit.page);
                      setRelationTrail([]); setChronicle(undefined); setComparing(false); setInlineEdit(false);
                      setBodyFilter({ scope: "", area: "全部" });
                      setHidden(hit.hidden); setShelf(false); closePanels(); setEditing(false); setSearchHit(hit);
                      if (hit.field === "证件") { setWalletFocus(hit.ref ?? null); setModal("identity"); } else setWalletFocus(null);
                    }}
                  />
                </div>
              </section>
            </div>
          ) : c && v && p ? (
            <div
              className={
                "artbook-split-stage is-dossier " +
                (hidden ? "secret-" + v.secret.theme : "") +
                (glitch ? " identity-glitch" : "")
              }
            >
              <AtlasProvider key={atlasScope} profile={p} onLocate={() => setPlateMode("body")}
                onFilter={() => { setSelectedBodyArea("全部"); handleSelectPage("status"); }}>
              <DossierVisualStage
                character={c}
                version={v}
                profile={p}
                secret={v.secret}
                hidden={hidden}
                mode={plateMode}
                onModeChange={setPlateMode}
                documents={activeWallet.documents}
                pickedDocId={pickedDocId}
                onPickupDoc={(id) => setPickedDocId(id)}
                onOpenLooks={openLooks}
                onOpenWalletManager={() => setModal("identity")}
                onReveal={v.secret.enabled ? reveal : undefined}
                onPreview={(ref, caption) => setPreview({ ref, caption })}
                komaPreview={reuseKoma ? komaPreview : null}
                selectedBodyArea={selectedBodyArea}
                onSelectBodyArea={(area) => {
                  setSelectedBodyArea(area);
                  if (page !== "status") setPage("status");
                }}
              />
              <section className="folio-stage dossier-folio-stage">
                <div className="folio-scroll">
              <div className="dossier-heading">
                <button
                  className="back-button"
                  onClick={() => {
                    setShelf(true);
                    closePanels();
                    setHidden(false);
                    setEditing(false);
                    setInlineEdit(false);
                    setPickedDocId(null);
                  }}
                >
                  <ArrowLeft size={15} />
                  返回书架
                </button>
                <div className="dossier-actions">
                  {chronicle && library.worlds?.some(w => w.id === chronicle.worldId) && <button className="button small" onClick={() => {
                    openWorlds(); setOpenWorldId(chronicle.worldId); setChronicle(chronicle);
                    setInlineEdit(false); setPickedDocId(null);
                  }}>返回世界编年</button>}
                  {!!relationTrail.length && library.characters.some(role => role.id === relationTrail.at(-1)!.characterId) && <button className="button small" onClick={returnRelated}>返回 {library.characters.find(role => role.id === relationTrail.at(-1)!.characterId)?.name}</button>}
                  <button
                    className="icon-button"
                    aria-label="撤销修改"
                    disabled={!canUndo}
                    onClick={undo}
                  >
                    <Undo2 size={17} />
                  </button>
                  <button
                    className="icon-button"
                    aria-label="重做修改"
                    disabled={!canRedo}
                    onClick={redo}
                  >
                    <Redo2 size={17} />
                  </button>
                  <button
                    className="button small"
                    onClick={() => setModal("identity")}
                  >
                    <ContactRound size={15} />
                    证件夹
                  </button>
                  <button className="button small" onClick={() => setMarkdownScope({ kind: "character", character: c, versionId: v.id })}>导出 Markdown</button>
                  <button className="button small" aria-expanded={comparing} onClick={() => setComparing(!comparing)}>版本对比</button>
                  <label className="version-picker">
                    <Clock3 size={14} />
                    <select
                      aria-label="当前剧情版本"
                      value={v.id}
                      onChange={(e) => selectVersion(e.target.value)}
                    >
                      {c.versions.map((ver) => (
                        <option key={ver.id} value={ver.id}>
                          {ver.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={12} />
                  </label>
                  <button
                    className="icon-button"
                    aria-label="复制为新阶段"
                    onClick={() => {
                      setCopyName(v.name + " · 下一阶段");
                      setModal("copyVersion");
                    }}
                  >
                    <Copy size={16} />
                  </button>
                  <button
                    className="icon-button favorite-toggle"
                    aria-label={c.favorite ? "取消收藏" : "收藏角色"}
                    onClick={() => toggleFavorite(c)}
                  >
                    <Star
                      size={17}
                      fill={c.favorite ? "currentColor" : "none"}
                    />
                  </button>
                  <button
                    className={"button small" + (inlineEdit ? " active-toggle" : "")}
                    aria-pressed={inlineEdit}
                    onClick={() => {
                      setInlineEdit((on) => !on);
                      if (!inlineEdit) {
                        setEditing(false);
                        setPage("archive");
                      }
                    }}
                  >
                    {inlineEdit ? "完成轻编辑" : "页内轻编辑"}
                  </button>
                  <button
                    className="button primary small"
                    onClick={() => {
                      setInlineEdit(false);
                      setEditing(true);
                    }}
                  >
                    <PencilLine size={14} />
                    编辑档案
                  </button>
                </div>
              </div>
              {comparing && <VersionCompare key={JSON.stringify([c.id, v.id, hidden])} character={c} currentId={v.id} characters={library.characters} />}
              <div className="dossier-title-row">
                <div>
                  <span className="eyebrow">
                    {hidden
                      ? "ANOTHER SIDE OF THE STORY"
                      : "A PERSONAL CHARACTER DOSSIER"}
                  </span>
                  <h1>
                    <b className="dossier-name">
                      {hidden
                        ? v.secret.label || "秘密档案"
                        : c.name + "的设定册"}
                    </b>
                    <span>{hidden ? "RESTRICTED" : "PERSONAL ARCHIVE"}</span>
                  </h1>
                </div>
                <div className="chapter-note">
                  <span>{v.date || "剧情时间未填写"}</span>
                  <p>{v.note || v.name}</p>
                </div>
              </div>
              {readingHit && <div className="search-landing" role="note">
                <strong>搜索命中 · {readingHit.field}</strong><p>{readingHit.snippet}</p>
                <button className="text-button" onClick={() => setSearchHit(null)}>收起命中提示</button>
              </div>}
              <div
                className={
                  "book-shell " +
                  (hidden ? "theme-" + v.secret.theme : "theme-ivory") +
                  (glitch ? " identity-glitch" : "")
                }
              >
                <nav className="book-tabs thumb-index-rail" aria-label="档案目录">
                  {pageMeta.map((item, i) => (
                    <button
                      key={item.id}
                      className={page === item.id ? "active" : ""}
                      onClick={() => handleSelectPage(item.id)}
                    >
                      <span>{String(i + 1).padStart(2, "0")}</span>
                      {hidden
                        ? ((
                            {
                              archive: "人员档案",
                              skills: "能力评估",
                              collection: "物品与影像",
                              status: "医疗记录",
                            } as Partial<Record<Page, string>>
                          )[item.id] ?? item.name)
                        : item.name}
                    </button>
                  ))}
                </nav>
                {hidden && (
                  <div className="restricted-ribbon">
                    <LockKeyhole size={12} />
                    <span>
                      {v.secret.theme === "prison"
                        ? "收容管理 / 人员档案 · 授权查阅"
                        : v.secret.theme === "clinical"
                          ? "研究记录 / 特殊观察对象"
                          : "机密档案 / 限定查阅"}
                    </span>
                    <b>RESTRICTED ACCESS</b>
                  </div>
                )}
                {!editing && (<>
                <ReadingView
                  key={JSON.stringify([c.id, v.id, hidden])}
                  hit={readingHit?.field === "证件" ? null : readingHit}
                  storageKey={JSON.stringify([c.id, v.id, hidden])}
                  page={page} onPage={handleSelectPage} revision={v.updatedAt}
                >
                  <BookPages
                    characters={library.characters} currentId={c.id} onOpenCharacter={openRelated}
                    onToggleSecret={v.secret.enabled ? reveal : undefined}
                    page={page}
                    profile={p}
                    hidden={hidden}
                    onPreview={(ref, caption) => setPreview({ ref, caption })}
                    inlineEdit={inlineEdit}
                    onPatch={patchProfile}
                    documents={activeWallet.documents}
                    onPickupDoc={(id) => setPickedDocId(id)}
                    selectedBodyArea={selectedBodyArea}
                    onSelectBodyArea={setSelectedBodyArea}
                    hideBodyFigure={plateMode === "body"}
                  />
                  {hidden && v.secret.theme === "prison" && (
                    <div className="prison-stamp" aria-hidden="true">
                      收押登记<span>REGISTERED</span>
                    </div>
                  )}
                </ReadingView>
                </>)}
                <div className="book-edge" />
              </div>
              <div className="book-navigation">
                <button
                  className="page-arrow"
                  disabled={pageIndex === 0}
                  onClick={() => goPage(-1)}
                >
                  <ChevronLeft size={16} />
                  上一页
                </button>
                <div className="page-dots">
                  {pageMeta.map((item) => (
                    <button
                      key={item.id}
                      aria-label={"跳转" + item.name}
                      className={page === item.id ? "active" : ""}
                      onClick={() => handleSelectPage(item.id)}
                    />
                  ))}
                  <span>
                    {String(pageIndex + 1).padStart(2, "0")} /{" "}
                    {String(pageMeta.length).padStart(2, "0")}
                  </span>
                </div>
                <button
                  className="page-arrow"
                  disabled={pageIndex === pageMeta.length - 1}
                  onClick={() => goPage(1)}
                >
                  下一页
                  <ChevronRight size={16} />
                </button>
              </div>
              <div className="reader-footnote">
                <span>
                  {hidden ? (
                    <>
                      <LockKeyhole size={12} />
                      秘密档案 · 再次点击触发元素可返回
                    </>
                  ) : v.secret.enabled ? (
                    <>
                      <Info size={12} />
                      {
                        (
                          {
                            portrait: "照片",
                            name: "姓名",
                            emblem: "徽记",
                          } as const
                        )[v.secret.trigger]
                      }
                      中，也许藏着另一段故事。可在桌面证件或证件夹中触发，或点击详细档案的姓名。
                    </>
                  ) : (
                    <>
                      <ShieldCheck size={12} />
                      私人角色设定集
                    </>
                  )}
                </span>
                {hidden ? (
                  <button className="text-button" onClick={reveal}>
                    <ArrowLeft size={12} />
                    返回表层档案
                  </button>
                ) : (
                  <span>← → 翻页</span>
                )}
              </div>
                </div>
              </section>

              </AtlasProvider>
              {editing && (
                <>
                  <div
                    className="editor-drawer-scrim"
                    aria-hidden="true"
                    onClick={() => { if (portraitActivity === "idle") setEditing(false); }}
                  />
                  <div className="editor-drawer-shell">
                    <Suspense fallback={<ChunkFallback label="正在打开编辑器…" />}>
                    <Editor
                      characters={library.characters}
                      character={c}
                      historyAction={lastAction}
                      catalog={library?.catalog ?? []}
                      onCatalog={(catalog) => setLibrary((lib) => lib ? { ...lib, catalog } : lib, true)}
                      version={v}
                      profile={p}
                      hidden={hidden}
                      page={page}
                      onPage={handleSelectPage}
                      onClose={() => setEditing(false)}
                      onPatch={patchProfile}
                      onInherit={inherit}
                      onBasicInherit={basicInherit}
                      onSecret={patchSecret}
                      onCharacter={updateCharacter}
                      onVersion={(patch) => updateVersion((ver) => ({ ...ver, ...patch }))}
                      onSelectVersion={selectVersion}
                      onDuplicate={duplicate}
                      onDeleteVersion={() =>
                        setConfirm({
                          title: "删除这个剧情版本？",
                          message: `“${v.name}”及其中的秘密档案将被删除，其他版本不受影响。`,
                          label: "删除版本",
                          danger: true,
                          action: () => {
                            const remaining = c.versions.filter((ver) => ver.id !== v.id);
                            if (!remaining.length) return;
                            updateCharacter(
                              {
                                versions: remaining,
                                defaultVersionId:
                                  c.defaultVersionId === v.id
                                    ? remaining[0].id
                                    : c.defaultVersionId,
                              },
                              true,
                            );
                            setVersionId(remaining[0].id);
                            setHidden(false);
                            notify("已删除剧情版本");
                          },
                        })
                      }
                      onDeleteCharacter={() =>
                        setConfirm({
                          title: "删除这个角色？",
                          message: `“${c.name}”的全部剧情版本和秘密档案都会被移除。请确认已有需要的备份。`,
                          label: "删除角色",
                          danger: true,
                          action: () => {
                            setLibrary(
                              (lib) =>
                                lib
                                  ? {
                                      ...lib,
                                      characters: lib.characters.filter(
                                        (item) => item.id !== c.id,
                                      ),
                                    }
                                  : lib,
                              true,
                            );
                            setShelf(true);
                            closePanels();
                            setEditing(false);
                            setHidden(false);
                            setPickedDocId(null);
                            notify("角色已从资料库移除");
                          },
                        })
                      }
                      onOpenLooks={openLooks}
                      onUpload={putImage}
                      onUndo={undo}
                      onRedo={redo}
                      canUndo={canUndo}
                      canRedo={canRedo}
                      onSetDefault={() => updateCharacter({ defaultVersionId: v.id }, true)}
                      onSetHidden={setHidden}
                    />
                    </Suspense>
                  </div>
                </>
              )}
            </div>
          ) : null}
        </main>
        </PortraitWork.Provider>
      </div>
      {pickedDocId && c && v && (
        <Suspense fallback={<ChunkFallback label="正在打开证件…" />}>
          <DocumentPickupOverlay
            documents={activeWallet.documents}
            activeId={pickedDocId}
            secret={v.secret}
            hidden={hidden}
            glitch={!!glitch}
            onSelect={(id) => setPickedDocId(id)}
            onClose={() => setPickedDocId(null)}
            onReveal={v.secret.enabled ? reveal : undefined}
            onOpenWalletManager={() => {
              setWalletFocus(pickedDocId);
              setModal("identity");
            }}
          />
        </Suspense>
      )}
      {modal === "looks" && c && v && p && (
        <Suspense fallback={<ChunkFallback label="正在打开造型库…" />}>
          <Lookbook key={JSON.stringify([c.id, v.id, hidden])} character={c} version={v} hidden={hidden}
            setLibrary={setLibrary} upload={putImage} onClose={() => setModal(null)}
            onApplied={message => { setModal(null); setPlateMode("portrait"); notify(message); }} />
        </Suspense>
      )}
      {modal === "identity" && c && v && p && (
        <Modal title="证件夹" className="document-wallet-modal" onClose={() => setModal(null)}>
          <Suspense fallback={<ChunkFallback label="正在打开证件夹…" />}>
            <DocumentWallet key={`${c.id}/${v.id}/${hidden}`} {...walletDocuments(v, hidden)} initialId={walletFocus ?? undefined} profile={p} secret={v.secret} hidden={hidden}
              context={`${c.name} · ${v.name}`} onChange={updateDocuments} onInherit={() => inherit(['documents'], true)}
              glitch={!!glitch} onReveal={reveal} onUpload={putImage} undo={undo} redo={redo} canUndo={canUndo} canRedo={canRedo} />
          </Suspense>
        </Modal>
      )}
      {modal === "copyVersion" && v && (
        <Modal title="复制为新阶段" onClose={() => setModal(null)}>
          <form
            className="modal-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (copyName.trim()) {
                duplicate(copyName.trim());
                setModal(null);
              }
            }}
          >
            <p>
              复制当前版本的全部内容，包括秘密档案和身体状态。新阶段可独立修改。
            </p>
            <label className="field">
              阶段名称
              <input
                autoFocus
                value={copyName}
                onChange={(e) => setCopyName(e.target.value)}
              />
            </label>
            <button className="button primary" disabled={!copyName.trim()}>
              创建新阶段
            </button>
          </form>
        </Modal>
      )}
      {modal === "batchMove" && (
        <Modal title={`移动所选 ${selection.selectedIds.length} 位角色到分组`} onClose={() => setModal(null)}>
          <form
            className="modal-form"
            onSubmit={(e) => {
              e.preventDefault();
              const ids = selection.selectedIds;
              const name = moveTarget.trim();
              if (!name) return;
              applyBatch((lib) => moveToCollection(lib, ids, name), `已将 ${ids.length} 位角色移到「${name}」`);
              setModal(null);
            }}
          >
            <label className="field">
              <span>分组（选择已有分组，或输入新名称新建）</span>
              <input
                autoFocus
                list="batch-collection-options"
                value={moveTarget}
                maxLength={60}
                onChange={(e) => setMoveTarget(e.target.value)}
                placeholder="例如：雾港来信"
              />
              <datalist id="batch-collection-options">
                {groups.map((g) => <option key={g} value={g} />)}
              </datalist>
            </label>
            {moveTarget.trim() && !groups.includes(moveTarget.trim()) && <p className="modal-description">将新建分组「{moveTarget.trim()}」。</p>}
            <div className="modal-actions">
              <button type="button" className="button" onClick={() => setModal(null)}>取消</button>
              <button type="submit" className="button primary" disabled={!moveTarget.trim()}>移动</button>
            </div>
          </form>
        </Modal>
      )}
      {modal === "new" && (
        <Modal title="翻开一个新的故事" onClose={() => setModal(null)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              newCharacter();
            }}
          >
            <p className="modal-description">
              先写下名字，其他的一切，都可以慢慢补全。
            </p>
            <label className="field">
              <span>角色名称</span>
              <input
                autoFocus
                required
                maxLength={100}
                placeholder="这个角色叫什么？"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </label>
            <label className="field">
              <span>
                所属系列 / 世界观 <small>可选</small>
              </span>
              <input
                list="collection-options"
                placeholder="例如：雾港来信"
                value={newCollection}
                onChange={(e) => setNewCollection(e.target.value)}
              />
              <datalist id="collection-options">
                {groups.map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="button"
                onClick={() => setModal(null)}
              >
                取消
              </button>
              <button
                type="submit"
                className="button primary"
                disabled={!newName.trim()}
              >
                <Plus size={15} />
                创建并编辑
              </button>
            </div>
          </form>
        </Modal>
      )}
      {modal === "library" && (
        <Suspense fallback={<ChunkFallback label="正在打开资料库设置…" />}>
          <LibrarySettingsModal
            library={library} busy={busy} location={location}
            saveState={saveState} saveError={saveError} backupRevision={backupRevision}
            notify={notify} onClose={() => setModal(null)}
            onRetrySave={() => setLibrary({ ...library })}
            moveLibrary={moveLibrary} runExport={runExport} pickRestore={pickRestore}
            onExportMarkdown={() => { setModal(null); setMarkdownScope({ kind: "library" }); }}
            themePref={themePref} onThemeChange={setThemePref}
            applyRecoveredLibrary={applyRecoveredLibrary}
            beforeRecovery={beforeRecovery}
            history={history}
            onImport={async (base, payload, choices) => {
              await flush();
              const result = await appendLibraryImport(base, payload, choices);
              setLibrary(result, true); setActiveId(""); setShelf(true); closePanels(); setEditing(false); setHidden(false);
            }}
          />
        </Suspense>
      )}
      {markdownScope && (
        <Suspense fallback={<ChunkFallback label="正在打开 Markdown 导出…" />}>
          <ExportMarkdownModal
            library={library}
            scope={markdownScope.kind === "character" ? { ...markdownScope, character: library.characters.find((x) => x.id === markdownScope.character.id) ?? markdownScope.character } : markdownScope}
            beforeExport={() => flush().catch(() => {})}
            onClose={() => setMarkdownScope(null)}
            notify={notify}
          />
        </Suspense>
      )}
      {preview && (
        <Modal
          title={preview.caption || "影像预览"}
          className="preview-modal"
          onClose={() => setPreview(null)}
        >
          {reuseKoma ? (
            <div className="preview-koma-stage" ref={setKomaPreview} />
          ) : portraitMediaKind(preview.ref) === "komarig" ? (
            <div className="preview-koma-stage">
              <Suspense fallback={<ChunkFallback label="正在打开立绘…" />}>
                <KomaPlayer key={preview.ref} assetRef={preview.ref} living={readPortraitAmbientMode() === "living"} label={preview.caption} controls />
              </Suspense>
            </div>
          ) : isMavatarAsset(preview.ref) ? (
            <Suspense fallback={<ChunkFallback label="正在打开立绘…" />}>
              <MavatarLightbox assetRef={preview.ref} label={preview.caption} />
            </Suspense>
          ) : (
            <Portrait image={preview.ref} className="preview-image" />
          )}
        </Modal>
      )}
      {confirm && (
        <Modal
          title={confirm.title}
          onClose={() => {
            if (!busy) setConfirm(null);
          }}
        >
          <p className="confirm-message">{confirm.message}</p>
          <div className="modal-actions">
            <button
              className="button"
              disabled={busy}
              onClick={() => setConfirm(null)}
            >
              取消
            </button>
            <button
              className={
                "button " + (confirm.danger ? "danger-button" : "primary")
              }
              disabled={busy}
              onClick={performConfirm}
            >
              {busy ? <LoaderCircle size={15} className="spin" /> : null}
              {confirm.label || "确定"}
            </button>
          </div>
        </Modal>
      )}
      {agentBusy && <div className="agent-busy-overlay" role="status">正在处理 Agent 请求，请稍候…</div>}
      {toast && (
        <div className="toast" role="status">
          <Check size={16} />
          <span>{toast}</span>
          <button
            className="icon-button"
            aria-label="关闭提示"
            onClick={() => setToast("")}
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
