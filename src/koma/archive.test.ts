import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { DEFAULT_LANDMARKS } from "./defaults";
import { openKomaArchive } from "./archive";

const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j1dsAAAAASUVORK5CYII="), c => c.charCodeAt(0));
const part = { id: "body", role: "body", file: "parts/02_body.png", pivot: { x: .5, y: .5 },
  followHead: 0, physicsWeight: .1, meshRows: 6, meshCols: 8, opacity: 1, visible: true, zIndex: 2, depth: 0 };
function archive(parts = [part], image = png) {
  return zipSync({ "rig.model.json": strToU8(JSON.stringify({ schema: "komarig/v1", width: 1, height: 1,
    landmarks: DEFAULT_LANDMARKS, parts })), [part.file]: image });
}
describe("KomaRig 单角色导入", () => {
  it("读取单角色导出中的角色锚点、部件及图层顺序，允许单独缺省封面", () => {
    const { model } = openKomaArchive(archive());
    expect(model.parts[0]).toMatchObject({ imageUrl: part.file, zIndex: 2 });
    expect(model.landmarks).toEqual(DEFAULT_LANDMARKS);
  });
  it("拒绝历史备份、损坏部件及超大纹理", () => {
    expect(() => openKomaArchive(zipSync({ "history.manifest.json": strToU8("{}") }))).toThrow("单角色");
    expect(() => openKomaArchive(archive([part], strToU8("bad")))).toThrow("PNG");
    const texture = png.slice();
    new DataView(texture.buffer).setUint32(16, 2);
    expect(openKomaArchive(archive([part], texture)).model.width).toBe(1);
    new DataView(texture.buffer).setUint32(16, 9000);
    expect(() => openKomaArchive(archive([part], texture))).toThrow("纹理尺寸");
  });
  it("拒绝重复编号和外部部件引用", () => {
    expect(() => openKomaArchive(archive([part, part]))).toThrow("部件");
    expect(() => openKomaArchive(archive([{ ...part, file: "https://example.com/body.png" }]))).toThrow("部件");
  });
});
