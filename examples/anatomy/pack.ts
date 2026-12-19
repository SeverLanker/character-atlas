import { strToU8, zipSync } from "fflate";
import { anatomy, layer, type Side, type Template } from "../../src/anatomy";
import { figure } from "../../src/atlas/figure";
import { DEFAULT_LANDMARKS } from "../../src/koma/defaults";
import { validateKomaArchive } from "../../src/koma/archive";

// Produce a clean, reusable model from the template, never from the user's records.
// The SVG definitions supply ink and paper. No callout, status text or identity data is copied.
export async function packStudy(template: Template, side: Side, defs: SVGDefsElement) {
  const width = 1240, height = 1560;
  const paper = new XMLSerializer().serializeToString(defs);
  const hatch = defs.querySelector('[id$="hatch"]')!.id;
  const vellum = defs.querySelector('[id$="vellum"]')!.id;
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const files: Record<string,Uint8Array> = {};
  const anchors: Record<string, { x:number; y:number }> = {};
  const parts = [];
  const id = "atlas-" + template + "-" + side;
  for (const p of figure(template,side)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="-310 0 620 780">${paper}
      <g transform="scale(${p.mirror} 1)" stroke-linejoin="round" stroke-linecap="round">
        <path d="${p.shape}" fill="${p.wash ?? "url(#"+vellum+")"}" stroke="#594a38" stroke-width="1.35"/>
        <path d="${p.shape}" fill="url(#${hatch})" opacity=".16"/>
        <path d="${p.shade}" fill="url(#${hatch})" opacity=".85"/>
        <path d="${p.lines}" fill="none" stroke="#594a38" stroke-width="1.05" opacity=".84"/>
      </g></svg>`;
    const image = new Image();
    const url = URL.createObjectURL(new Blob([svg], { type:"image/svg+xml" }));
    try {
      image.src = url; await image.decode();
      ctx.clearRect(0,0,width,height);
      ctx.drawImage(image,0,0);
    } finally { URL.revokeObjectURL(url); }
    const file = "parts/" + p.id + ".png";
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve,"image/png"));
    if (!blob) throw new Error("无法编码 " + anatomy[p.id].name);
    files[file] = new Uint8Array(await blob.arrayBuffer());
    const pivot = { x:.5 + p.x/620, y:p.y/780 };
    const anchor = "anchor_" + p.id;
    anchors[anchor] = pivot;
    parts.push({ id:p.id, name:anatomy[p.id].name, file, role:"body", visible:p.id !== "visc_core",
      opacity:{ext:.22,skel:.85,visc:.95}[layer(p.id)], zIndex:parts.length, depth:0, followHead:0,
      pivot, anchor, meshRows:16, meshCols:16, physicsWeight:0, source:"preset" });
  }
  const landmarks = { ...DEFAULT_LANDMARKS,
    headCenter:{x:.5,y:96/780}, headPivot:{x:.5,y:140/780}, faceRadius:{rx:33/620,ry:43/780},
    leftEye:{x:.474,y:.128,w:.026,h:.01}, rightEye:{x:.526,y:.128,w:.026,h:.01},
    leftBrow:{x:.474,y:.119,w:.03}, rightBrow:{x:.526,y:.119,w:.03},
    mouth:{x:.5,y:.155,w:.027,h:.008}, leftCheek:{x:.47,y:.14},rightCheek:{x:.53,y:.14},
    hairRootL:{x:.46,y:.09}, hairRootR:{x:.54,y:.09}, bangsRoot:{x:.5,y:.076},
    bustCenter:{x:.5,y:221/780,w:.16,h:.105},
  };
  const manifest = { schema:"komarig/v1",id,name:id,width,height,parts,landmarks,anchors,template,side };
  files["rig.model.json"] = strToU8(JSON.stringify(manifest,null,2));
  const zip = zipSync(files,{level:3});
  await validateKomaArchive(zip);
  return { id, zip };
}
