import { anatomy, categories, layer, layers, partIds, type PartId } from "../anatomy";
import type { Condition } from "../model";

export function AnatomyFieldsEditor({ row, change }: { row: Condition; change: (row: Condition) => void }) {
  const patch = (fields: Partial<Condition>) => change({ ...row, ...fields });
  const bar = row.integrity;
  return <div className="anatomy-fields">
    <label className="field"><span>图谱定位</span>
      <select value={row.partId ?? ""} onChange={e => {
        const partId = (e.target.value || undefined) as PartId | undefined;
        patch({ partId, preferredSide: undefined, pinOffset: undefined,
          area: partId && (!row.area || row.area === "全身" || (row.partId && row.area === anatomy[row.partId].area))
            ? anatomy[partId].area : row.area });
      }}>
        <option value="">按原部位匹配</option>
        {(["ext", "skel", "visc"] as const).map(k => <optgroup key={k} label={layers[k]}>
          {partIds.filter(id => layer(id) === k).map(id => <option key={id} value={id}>{anatomy[id].name}</option>)}
        </optgroup>)}
      </select>
    </label>
    <label className="field"><span>记录分类</span><select value={row.category ?? ""} onChange={e => patch({ category: (e.target.value || undefined) as Condition["category"] })}>
      <option value="">未分类</option>{Object.entries(categories).map(([k, name]) => <option key={k} value={k}>{name}</option>)}
    </select></label>
    <details>
      <summary>状态条、标签与图钉</summary>
      <div className="anatomy-fields">
        <label className="field"><span>状态短语</span><input value={row.summary ?? ""} onChange={e => patch({ summary: e.target.value || undefined })}/></label>
        <label className="field"><span>时间或剧情节点</span><input value={row.recordedAt ?? ""} onChange={e => patch({ recordedAt: e.target.value || undefined })}/></label>
        <label className="field"><span>标签（逗号分隔）</span><input value={row.tags?.join("，") ?? ""} onChange={e => patch({ tags: e.target.value ? e.target.value.split(/[,，]/) : undefined })}/></label>
        {row.partId && !anatomy[row.partId].side && <label className="field"><span>定位朝向</span><select value={row.preferredSide ?? ""} onChange={e => patch({ preferredSide: (e.target.value || undefined) as Condition["preferredSide"] })}>
          <option value="">保持当前朝向</option><option value="front">正面</option><option value="back">背面</option>
        </select></label>}
        {row.partId && (["x", "y"] as const).map(axis => <label className="field" key={axis}><span>图钉{axis === "x" ? "水平" : "垂直"}偏移</span>
          <input type="range" min="-1" max="1" step=".05" value={row.pinOffset?.[axis] ?? 0}
            onChange={e => patch({ pinOffset: { x: 0, y: 0, ...row.pinOffset, [axis]: e.target.valueAsNumber } })}/>
        </label>)}
        <label><input type="checkbox" checked={!!bar} onChange={e => patch({ integrity: e.target.checked ? { current: 100, max: 100 } : undefined })}/> 显示数值条</label>
        {bar && <>
          <label className="field"><span>指标名称</span><input placeholder="完好度" value={bar.label ?? ""} onChange={e => patch({ integrity: { ...bar, label: e.target.value || undefined } })}/></label>
          <label className="field"><span>当前值</span><input type="number" min={0} max={bar.max} value={bar.current} onChange={e => patch({ integrity: { ...bar, current: Math.max(0, Math.min(bar.max, Number(e.target.value))) } })}/></label>
          <label className="field"><span>上限</span><input type="number" min={1} value={bar.max} onChange={e => {
            const max = Math.max(1, Number(e.target.value));
            patch({ integrity: { ...bar, max, current: Math.min(bar.current, max) } });
          }}/></label>
        </>}
      </div>
    </details>
  </div>;
}
