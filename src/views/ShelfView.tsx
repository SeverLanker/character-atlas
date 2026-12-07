import type { CSSProperties } from "react";
import {
  ArrowRight, Network, ArrowUpFromLine, BookMarked, Globe, Grid2X2, List, Plus, Redo2,
  Search, SlidersHorizontal, Star, Undo2, X, ListChecks, Check,
} from "lucide-react";
import type { MouseEvent } from "react";
import { BatchBar, type BatchActions } from "../components/BatchBar";
import { defaultVersion, visibleBasic, type Character, type Library } from "../model";
import { IdentityCard } from "../components/BookPages";
import { LibrarySearch } from "../components/LibrarySearch";
import type { SearchHit } from "../search";

export interface ShelfViewProps {
  library: Library;
  filter: string;
  groups?: string[];
  onSelectFilter?: (value: string) => void;
  filtered: Character[];
  search: string;
  setSearch: (value: string) => void;
  sort: string;
  setSort: (value: string) => void;
  layout: "grid" | "list";
  setLayout: (value: "grid" | "list") => void;
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  onNewCharacter: () => void;
  onOpenGraph?: () => void;
  onOpenWorlds?: () => void;
  enter: (character: Character) => void;
  toggleFavorite: (character: Character) => void;
  onSearchHit: (hit: SearchHit) => void;
  previewId?: string;
  onPreviewCharacter?: (id: string) => void;
  /** 多选模式（可选，未传时书架行为与以前一致） */
  selecting?: boolean;
  selectedIds?: string[];
  onToggleSelecting?: () => void;
  onCardSelect?: (id: string, modifiers: { shift: boolean; toggle: boolean }) => void;
  onSelectAll?: () => void;
  onClearSelection?: () => void;
  batch?: BatchActions;
}

/** 角色书架。状态仍由 App 持有，以便在书架与档案之间切换时保留搜索、排序与布局。 */
export function ShelfView({
  library, filter, groups = [], onSelectFilter, filtered, search, setSearch, sort, setSort, layout, setLayout,
  canUndo, canRedo, undo, redo, onNewCharacter, onOpenGraph, onOpenWorlds, enter, toggleFavorite, onSearchHit,
  previewId, onPreviewCharacter,
  selecting = false, selectedIds = [], onToggleSelecting, onCardSelect, onSelectAll, onClearSelection, batch,
}: ShelfViewProps) {
  const selected = new Set(selectedIds);
  function openOrSelect(character: Character, e: MouseEvent) {
    const toggle = e.ctrlKey || e.metaKey;
    if (onCardSelect && (selecting || toggle)) {
      e.preventDefault();
      onCardSelect(character.id, { shift: e.shiftKey, toggle });
    } else enter(character);
  }
  return (
            <>
              <div className="shelf-heading colophon-header">
                <div>
                  <span className="eyebrow">
                    CURATED INDEX · 馆藏编目
                  </span>
                  <h1>{filter === "全部角色" ? "角色书架" : filter}</h1>
                  <p>悬停条目即时预览左侧全幅书封，点击翻开设定册。</p>
                </div>
                <div className="colophon-meta-actions">
                  <div className="shelf-metrics" aria-label="资料库概览">
                    <span><b>{library.characters.length}</b>位角色</span>
                    <span><b>{library.characters.reduce((sum, role) => sum + role.versions.length, 0)}</b>段篇章</span>
                    <span><b>{new Set(library.characters.map(role => role.collection).filter(Boolean)).size}</b>个分组</span>
                  </div>
                  <div className="coc-edit-actions shelf-actions">
                    {onOpenWorlds && <button className="button small" onClick={onOpenWorlds}><Globe size={15} />世界概览</button>}
                    {onOpenGraph && <button className="button small" onClick={onOpenGraph}><Network size={15} />关系图</button>}
                    <button
                      className="button primary small"
                      onClick={onNewCharacter}
                    >
                      <Plus size={16} />
                      创建角色
                    </button>
                  </div>
                </div>
              </div>
              {onSelectFilter && (
                <div className="series-ribbon-bar" role="tablist" aria-label="系列分组筛选">
                  {["全部角色", "特别收藏", ...groups].map((g) => (
                    <button
                      key={g || "__ungrouped"}
                      type="button"
                      role="tab"
                      aria-selected={filter === g}
                      className={`series-ribbon-chip${filter === g ? " active" : ""}`}
                      onClick={() => onSelectFilter(g)}
                    >
                      {g || "未分类"}
                    </button>
                  ))}
                </div>
              )}
              <div className="shelf-tools">
                <div className="shelf-count">
                  <BookMarked size={17} />
                  <h2>{filter === "全部角色" ? "全部角色" : filter}</h2>
                  <span>{filtered.length}</span>
                </div>
                <div className="shelf-controls">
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
                  <label className="search-input">
                    <Search size={15} />
                    <input
                      aria-label="搜索角色"
                      placeholder="寻找一个名字…"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                    {search && (
                      <button
                        className="icon-button"
                        aria-label="清空搜索"
                        onClick={() => setSearch("")}
                      >
                        <X size={13} />
                      </button>
                    )}
                  </label>
                  <label className="sort-control">
                    <SlidersHorizontal size={14} />
                    <select
                      aria-label="排序方式"
                      value={sort}
                      onChange={(e) => setSort(e.target.value)}
                    >
                      <option value="recent">最近更新</option>
                      <option value="name">姓名排序</option>
                    </select>
                  </label>
                  {onToggleSelecting && (
                    <button
                      className={"button small select-mode-toggle" + (selecting ? " active" : "")}
                      aria-pressed={selecting}
                      onClick={onToggleSelecting}
                      title="多选：Ctrl/Cmd+点击单选，Shift+点击连选，Esc 退出"
                    >
                      <ListChecks size={15} />
                      {selecting ? "退出多选" : "多选"}
                    </button>
                  )}
                  <div className="view-toggle">
                    <button
                      className={layout === "grid" ? "active" : ""}
                      aria-label="网格视图"
                      onClick={() => setLayout("grid")}
                    >
                      <Grid2X2 size={15} />
                    </button>
                    <button
                      className={layout === "list" ? "active" : ""}
                      aria-label="列表视图"
                      onClick={() => setLayout("list")}
                    >
                      <List size={16} />
                    </button>
                  </div>
                </div>
              </div>
              {selecting && batch && onSelectAll && onClearSelection && onToggleSelecting && (
                <BatchBar
                  count={selectedIds.length}
                  visible={filtered.length}
                  onSelectAll={onSelectAll}
                  onClear={onClearSelection}
                  onExit={onToggleSelecting}
                  actions={batch}
                />
              )}
              <details className="global-search-panel">
                <summary>跨角色内容检索</summary>
                <LibrarySearch library={library} onOpen={onSearchHit} />
              </details>
              <div
                className={
                  "character-grid " +
                  (layout === "list" ? "character-list" : "") +
                  (selecting ? " selecting" : "")
                }
              >
                {filtered.map((character, i) => {
                  const version = defaultVersion(character);
                  // 证件已画出姓名时，下半部不再重复。证件隐藏姓名或空姓名不显示时，保留管理名，避免卡片完全没有可见姓名。
                  const captionName = visibleBasic(version.profile, "name") ? "" : (character.name.trim() || "未命名");
                  return (
                  <article
                    className={
                      "character-card" +
                      (selected.has(character.id) ? " selected" : "") +
                      (previewId === character.id ? " is-previewed" : "")
                    }
                    key={character.id}
                    style={{ "--card-delay": i * 60 + "ms" } as CSSProperties}
                    onMouseEnter={() => onPreviewCharacter?.(character.id)}
                    onFocus={() => onPreviewCharacter?.(character.id)}
                  >
                    {selecting && (
                      <span className="select-check" aria-hidden="true">
                        {selected.has(character.id) && <Check size={15} strokeWidth={3} />}
                      </span>
                    )}
                    <button
                      className="character-open identity-surface"
                      aria-label={selecting ? "选择" + character.name : "打开" + character.name + "的档案"}
                      aria-pressed={selecting ? selected.has(character.id) : undefined}
                      onClick={(e) => openOrSelect(character, e)}
                    >
                      <IdentityCard
                        profile={version.profile}
                        hidden={false}
                      />
                      <div className="identity-card-caption">
                        <div>
                          <small>{character.collection}</small>
                          {captionName && <strong>{captionName}</strong>}
                        </div>
                        <span>
                          {version.name} ·{" "}
                          {character.versions.length} 个版本{" "}
                          <ArrowUpFromLine size={12} />
                        </span>
                      </div>
                    </button>
                    <button
                      className={
                        "card-favorite " +
                        (character.favorite ? "favorited" : "")
                      }
                      onClick={() => toggleFavorite(character)}
                      aria-label={
                        character.favorite
                          ? "取消收藏" + character.name
                          : "收藏" + character.name
                      }
                    >
                      <Star
                        size={16}
                        fill={character.favorite ? "currentColor" : "none"}
                      />
                    </button>
                  </article>
                  );
                })}
                {!selecting && <button
                  className="new-character-card"
                  onClick={onNewCharacter}
                >
                  <span>
                    <Plus size={25} strokeWidth={1} />
                  </span>
                  <h3>下一位，谁会到来？</h3>
                  <p>为新的灵魂，留下一页。</p>
                  <small>
                    创建角色 <ArrowRight size={13} />
                  </small>
                </button>}
              </div>
              {!filtered.length && search && (
                <p className="no-results">
                  没有找到“{search}”，换一个名字试试。
                </p>
              )}
              <footer className="shelf-footer">
                <span>属于你的角色，也属于他们自己的故事。</span>
                <span>CHARACTER ATLAS · LOCAL LIBRARY</span>
              </footer>
            </>
  );
}
