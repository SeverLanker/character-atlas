import { packStudy } from "./pack";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { AtlasProvider } from "../../src/components/AtlasContext";
import { AnatomyPlate } from "../../src/components/AnatomyPlate";
import { BookPages } from "../../src/components/BookPages";
import { effectiveProfile, validateLibrary } from "../../src/model";
import sample from "./wenxi.json";
import "../../src/styles/tokens.css";
import "../../src/styles.css";
import "../../src/styles/visual-refresh.css";
import "../../src/styles/anatomy.css";
import "./preview.css";

const value: unknown = { schemaVersion: 2, characters: [sample] };
validateLibrary(value);
const character = value.characters[0];
function Study() {
  const [packing, setPacking] = useState(false);
  const [index, change] = useState(0), [secret, reveal] = useState(true);
  const [area, filter] = useState("全部");
  const version = character.versions[index];
  const profile = effectiveProfile(version,secret);
  return <div className="study-sheet">
    <header>
      <b>叙册 <i> / </i> 人体图谱</b>
      <div>
        <button disabled={packing} onClick={async () => {
          const svg = document.querySelector<SVGSVGElement>(".anatomy-study")!;
          setPacking(true);
          try {
            const { id, zip } = await packStudy(svg.dataset.template === "male" ? "male":"female",svg.dataset.side === "back" ? "back":"front",svg.querySelector("defs")!);
            const a = document.createElement("a");
            const url = URL.createObjectURL(new Blob([new Uint8Array(zip)], { type:"application/zip" }));
            a.href = url; a.download = id+".zip"; a.click();
            setTimeout(() => URL.revokeObjectURL(url),5000);
          } catch (error) { window.alert(String(error)); }
          finally { setPacking(false); }
        }}>{packing ? "打包中…" : "导出 KomaRig 模板"}</button>
        <select aria-label="剧情阶段" value={index} onChange={e => { change(Number(e.target.value)); filter("全部"); }}>
          {character.versions.map((v,i) => <option key={v.id} value={i}>{v.name}</option>)}
        </select>
        {[false,true].map(flag => <button key={Number(flag)} aria-pressed={secret===flag} onClick={() => { reveal(flag); filter("全部"); }}>{flag ? "秘密档案" : "公开档案"}</button>)}
      </div>
    </header>
    <main>
      <AtlasProvider key={String(index)+secret} profile={profile} onFilter={() => filter("全部")} initialMode="xray">
        <div className="study-left"><AnatomyPlate profile={profile}/></div>
        <section className="study-right">
          <small>WHITE TOWER  /  {profile.basics.code}</small>
          <h1>{character.name}<span>{profile.basics.occupation}</span></h1>
          <BookPages profile={profile} hidden={secret} onPreview={() => {}} page="status"
            hideBodyFigure selectedBodyArea={area} onSelectBodyArea={filter}/>
        </section>
      </AtlasProvider>
    </main>
  </div>;
}
createRoot(document.getElementById("root")!).render(<Study/>);
