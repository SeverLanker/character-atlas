import { lazy, Suspense, useEffect, useRef, useState, type ChangeEvent } from "react";
import { FolderUp, Upload } from "lucide-react";
import { Portrait } from "./Portrait";
import { packMavatarFolderFiles } from "../mavatar";

const PortraitWorkflow = lazy(() =>
  import("./PortraitWorkflow").then((module) => ({ default: module.PortraitWorkflow })),
);

export function ImageInput({
  value,
  onChange,
  onUpload,
  allowMavatar = false,
  onUploadFolder,
}: {
  value: string;
  onChange: (ref: string) => void;
  onUpload: (file: File) => Promise<string>;
  allowMavatar?: boolean;
  onUploadFolder?: (files: FileList | ReadonlyArray<File>) => Promise<string>;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const input = folderRef.current;
    if (!input) return;
    input.setAttribute("webkitdirectory", "");
    input.setAttribute("directory", "");
  }, [allowMavatar]);
  async function select(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const asset = allowMavatar && /\.zip$/i.test(file.name)
        ? new File([file], file.name.slice(0, -4) + ".komarig", { type: "application/octet-stream" })
        : file;
      onChange(await onUpload(asset));
    } catch (err) {
      setError(String(err instanceof Error ? err.message : err));
    } finally {
      setBusy(false);
      e.target.value = "";
    }
  }
  async function selectFolder(e: ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files?.length) return;
    setBusy(true);
    setError("");
    try {
      if (onUploadFolder) {
        onChange(await onUploadFolder(files));
      } else {
        const packed = await packMavatarFolderFiles(files, { includeSource: false });
        if (packed.bytes.byteLength > 12 * 1024 * 1024) {
          const mb = (packed.bytes.byteLength / (1024 * 1024)).toFixed(1);
          throw new Error(
            `打包后的 .mavatar 超过 12 MB（当前 ${mb} MB），请先适当压缩 built/ 图层 PNG 后再导入。`,
          );
        }
        const archiveFile = new File(
          [new Uint8Array(packed.bytes)],
          `${packed.name || "avatar"}.mavatar`,
          { type: "application/octet-stream" },
        );
        onChange(await onUpload(archiveFile));
      }
    } catch (err) {
      setError(String(err instanceof Error ? err.message : err));
    } finally {
      setBusy(false);
      e.target.value = "";
    }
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
            disabled={busy}
          >
            <Upload size={14} />
            {busy ? "正在导入…" : "选择图片"}
          </button>
          {allowMavatar && (
            <button
              type="button"
              className="button small"
              onClick={() => folderRef.current?.click()}
              disabled={busy}
              title="选择 mesh-avatar-studio 项目文件夹（含 rig.json 与 built/），自动打包为 .mavatar"
            >
              <FolderUp size={14} />
              导入 Studio 文件夹
            </button>
          )}
          {value && (
            <button type="button" className="text-button muted" onClick={() => onChange("")}>
              移除
            </button>
          )}
        </div>
        <small>
          {allowMavatar
            ? "PNG / JPG / WebP / GIF / MP4 / WebM / .mavatar / KomaRig 单角色 ZIP，或导入 mesh-avatar-studio 文件夹自动打包 · 最大 12 MB"
            : "PNG / JPG / WebP / GIF / MP4 / WebM · 最大 12 MB"}
        </small>
        {allowMavatar && (
          <Suspense fallback={<small role="status">正在准备立绘工具…</small>}>
            <PortraitWorkflow portrait={value} onApply={async file => onChange(await onUpload(file))} />
          </Suspense>
        )}
        {error && <span className="field-error">{error}</span>}
      </div>
      <input
        ref={ref}
        type="file"
        accept={
          allowMavatar
            ? "image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,.mavatar,.zip"
            : "image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm"
        }
        hidden
        onChange={select}
      />
      {allowMavatar && (
        <input
          ref={folderRef}
          type="file"
          multiple
          hidden
          aria-label="选择 mesh-avatar-studio 项目文件夹"
          onChange={selectFolder}
        />
      )}
    </div>
  );
}
