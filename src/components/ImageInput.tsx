import { lazy, Suspense, useContext, useEffect, useLayoutEffect, useRef, useState, type ChangeEvent } from "react";
import { PortraitWork } from "./portrait-activity";
import { FolderUp, Upload } from "lucide-react";
import { Portrait } from "./Portrait";
import { packMavatarFolderFiles } from "../mavatar";
import type { RigDraft } from "./PortraitWorkflow";

const PortraitWorkflow = lazy(() =>
  import("./PortraitWorkflow").then((module) => ({ default: module.PortraitWorkflow })),
);

type Read<T> = (check: () => void) => Promise<T>;

export function ImageInput({
  value,
  onChange,
  onUpload,
  allowMavatar = false,
  portraitFiles = false,
  inherited = false,
  onUploadFolder,
}: {
  value: string;
  onChange: (ref: string) => void;
  onUpload: (file: File) => Promise<string>;
  allowMavatar?: boolean;
  portraitFiles?: boolean;
  inherited?: boolean;
  onUploadFolder?: (files: FileList | ReadonlyArray<File>) => Promise<string>;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [rig, setRig] = useState<RigDraft & { check: () => void }>();
  const pending = useRef(false);
  const revision = useRef(0);
  const change = useRef(onChange);
  const disabled = busy || !!rig;
  const { report } = useContext(PortraitWork);
  useLayoutEffect(() => {
    if (!allowMavatar || !disabled) return;
    report(rig ? "inspecting" : "importing");
    return () => report("idle");
  }, [allowMavatar, disabled, rig, report]);
  useLayoutEffect(() => { change.current = onChange; });
  // The editor keys this input by character, version and side. Inheriting the
  // same visible portrait is also a target change, as is leaving the editor.
  useLayoutEffect(() => () => { revision.current++; }, [value, inherited]);
  useEffect(() => {
    const input = folderRef.current;
    if (!input) return;
    input.setAttribute("webkitdirectory", "");
    input.setAttribute("directory", "");
  }, [allowMavatar]);
  async function run<T>(read: Read<T>, commit: (result: T, check: () => void) => void) {
    if (pending.current) throw new Error("正在处理立绘，请稍后再试。");
    pending.current = true;
    const before = revision.current;
    function check() {
      if (before !== revision.current) throw new Error("照片或档案已变化，未覆盖新内容。如有校准，请另存角色包后重新打开。");
    }
    setBusy(true);
    setError("");
    try {
      const result = await read(check);
      check();
      commit(result, check);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  function upload(read: Read<string>) {
    return run(read, asset => change.current(asset));
  }
  function importAsset(read: Read<string>) {
    if (disabled || pending.current) return;
    void upload(read).catch(err => setError(err instanceof Error ? err.message : String(err)));
  }
  function select(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const asset = (allowMavatar || portraitFiles) && /\.zip$/i.test(file.name)
      ? new File([file], file.name.slice(0, -4) + ".komarig", { type: "application/octet-stream" })
      : file;
    importAsset(() => onUpload(asset));
  }
  function selectFolder(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length) return;
    importAsset(async check => {
      if (onUploadFolder) return onUploadFolder(files);
      const packed = await packMavatarFolderFiles(files, { includeSource: false });
      check();
      if (packed.bytes.byteLength > 12 * 1024 * 1024) {
        const mb = (packed.bytes.byteLength / (1024 * 1024)).toFixed(1);
        throw new Error(
          `打包后的 .mavatar 超过 12 MB（当前 ${mb} MB），请先适当压缩 built/ 图层 PNG 后再导入。`,
        );
      }
      return onUpload(new File(
        [new Uint8Array(packed.bytes)],
        `${packed.name || "avatar"}.mavatar`,
        { type: "application/octet-stream" },
      ));
    });
  }
  return (
    <div className="image-input">
      <Portrait image={value} />
      <div>
        <div className="image-input-actions">
          <button
            type="button"
            className="button small"
            onClick={() => ref.current?.click()}
            disabled={disabled}
          >
            <Upload size={14} />
            {busy ? "正在导入…" : "选择图片"}
          </button>
          {allowMavatar && (
            <button
              type="button"
              className="button small"
              onClick={() => folderRef.current?.click()}
              disabled={disabled}
              title="选择 mesh-avatar-studio 项目文件夹（含 rig.json 与 built/），自动打包为 .mavatar"
            >
              <FolderUp size={14} />
              导入 Studio 文件夹
            </button>
          )}
          {value && (
            <button type="button" className="text-button muted" disabled={disabled} onClick={() => onChange("")}>
              移除
            </button>
          )}
        </div>
        <small>
          {allowMavatar
            ? "PNG / JPG / WebP / GIF / MP4 / WebM / .mavatar / KomaRig 单角色 ZIP 或 .komarig，也可导入 mesh-avatar-studio 文件夹自动打包 · 最大 12 MB"
            : portraitFiles ? "图片、视频、.mavatar 或 KomaRig 单角色包 · 最大 12 MB" : "PNG / JPG / WebP / GIF / MP4 / WebM · 最大 12 MB"}
        </small>
        {allowMavatar && (
          <Suspense fallback={<small role="status">正在准备立绘工具…</small>}>
            <PortraitWorkflow
              portrait={value}
              disabled={disabled}
              rig={rig}
              onPrepare={read => run(read, (draft, check) => setRig({ ...draft, check }))}
              onClose={() => setRig(undefined)}
              onApply={async file => {
                if (!rig) throw new Error("请先预检角色包。");
                rig.check();
                await upload(() => onUpload(file));
              }}
            />
          </Suspense>
        )}
        {error && <span className="field-error">{error}</span>}
      </div>
      <input
        ref={ref}
        type="file"
        disabled={disabled}
        accept={
          allowMavatar || portraitFiles
            ? "image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,.mavatar,.zip,.komarig"
            : "image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm"
        }
        hidden
        onChange={select}
      />
      {allowMavatar && (
        <input
          ref={folderRef}
          type="file"
          disabled={disabled}
          multiple
          hidden
          aria-label="选择 mesh-avatar-studio 项目文件夹"
          onChange={selectFolder}
        />
      )}
    </div>
  );
}
