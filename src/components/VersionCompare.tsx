import { useMemo, useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { comparisonRows, type ComparisonRow } from '../compare';
import { effectiveProfile, type Character, type Version } from '../model';
import { Portrait } from './Portrait';

function delta(row: ComparisonRow) {
  const field = row.fields.find(f => /^(attributes|skills)\/[^/]+\/value$|^coc\/(characteristics|state)\/|^coc\/skills\/[^/]+\/value$|^conditions\/[^/]+\/integrity\/current$/.test(f.key));
  if (!field?.before || !field.after) return null;
  const diff = Number(field.after) - Number(field.before);
  if (!Number.isFinite(diff) || !diff) return null;
  return <span className="comparison-delta">{field.before} → {field.after}（{diff > 0 ? '+' : ''}{Number(diff.toFixed(4))}）</span>;
}

function valueFor(key: string, value: string, characters: Character[]) {
  if (!value) return '未记录';
  if (key.endsWith('/targetCharacterId')) return characters.find(c => c.id === value)?.name ?? '关联角色不可用';
  if (key.endsWith('/severity')) return ({ stable: '状态稳定', notice: '需要关注', danger: '重点观察' } as Record<string, string>)[value] ?? value;
  if (key === 'portrait') return '见上方立绘';
  if (/\/(image|portrait|front|back|frontMap|backMap)$/.test(key)) return <Portrait image={value} className="comparison-thumb" paused />;
  return value;
}

function Changes({ left, right, secret, characters }: { left: Version; right: Version; secret: boolean; characters: Character[] }) {
  const [filter, setFilter] = useState('全部');
  const [a, b, rows] = useMemo(() => {
    const a = effectiveProfile(left, secret), b = effectiveProfile(right, secret);
    return [a, b, comparisonRows(a, b)] as const;
  }, [left, right, secret]);
  const categories = [...new Set(rows.map(row => row.category))];
  const selected = categories.includes(filter) ? filter : '全部';
  const visible = selected === '全部' ? rows : rows.filter(row => row.category === selected);
  return <>
    <div className="comparison-portraits">
      {([left, right] as const).map((version, i) => {
        const profile = i ? b : a;
        return <figure key={i}>
          {profile.portrait ? <Portrait image={profile.portrait} label={version.name + '立绘'} paused /> : <div className="comparison-empty">未设置立绘</div>}
          <figcaption><strong>{version.name}</strong><small>{version.date || '未填写剧情时间'}</small></figcaption>
        </figure>;
      })}
    </div>
    <p role="status">{rows.length ? `${rows.length} 项变化 · ${a.portrait !== b.portrait ? '立绘已更换' : '立绘无变化'}` : '两份资料没有内容差异。'}</p>
    {categories.length > 1 && <div className="comparison-filters" role="group" aria-label="筛选变化">
      {['全部', ...categories].map(name => <button key={name} className="button small" aria-pressed={selected === name}
        onClick={() => setFilter(name)}>{name} {name === '全部' ? rows.length : rows.filter(r => r.category === name).length}</button>)}
    </div>}
    <div className="comparison-list" key={selected}>
      {visible.map(row => <details key={row.id} className="comparison-change">
        <summary><b>{row.action}</b> {row.title} {delta(row)}</summary>
        {row.fields.map(field => <div key={field.key}>
          {field.path !== row.title && <strong className="comparison-field">{field.path}</strong>}
          <div className="comparison-values">
            <div><small>此前 · {left.name}</small><div>{valueFor(field.key, field.before, characters)}</div></div>
            <div><small>此后 · {right.name}</small><div>{valueFor(field.key, field.after, characters)}</div></div>
          </div>
        </div>)}
      </details>)}
    </div>
  </>;
}

export function VersionCompare({ character, currentId, characters = [] }: { character: Character; currentId: string; characters?: Character[] }) {
  const versions = character.versions;
  const index = Math.max(0, versions.findIndex(v => v.id === currentId));
  const [leftId, setLeft] = useState(versions[Math.max(0, index - 1)].id);
  const [rightId, setRight] = useState((versions[Math.max(1, index)] ?? versions[0]).id);
  const [secret, setSecret] = useState(false);
  const left = versions.find(v => v.id === leftId) ?? versions.find(v => v.id !== rightId) ?? versions[0];
  const right = versions.find(v => v.id === rightId) ?? versions.find(v => v !== left) ?? left;
  const options = versions.map(v => <option key={v.id} value={v.id}>{v.name}</option>);
  return <section className="version-comparison" aria-label="剧情版本对比">
    {versions.length < 2 ? <p>只有一个剧情版本。使用「复制为新阶段」后即可对比。</p> : <>
      <div className="reading-controls">
        <label>此前<select aria-label="对比起始版本" value={left.id} onChange={e => setLeft(e.target.value)}>{options}</select></label>
        <button className="icon-button" aria-label="交换对比版本" onClick={() => { setLeft(right.id); setRight(left.id); }}><ArrowLeftRight size={16}/></button>
        <label>此后<select aria-label="对比目标版本" value={right.id} onChange={e => setRight(e.target.value)}>{options}</select></label>
        <label><input type="checkbox" checked={secret} onChange={e => setSecret(e.target.checked)} />对比秘密身份</label>
      </div>
      {secret && <p>显示秘密身份合并后的资料。未启用秘密身份的版本使用公开资料。</p>}
      {left === right ? <p>请选择两个不同的剧情版本。</p> :
        <Changes key={JSON.stringify([left.id, right.id, secret])} left={left} right={right} secret={secret} characters={characters}/>}
    </>}
  </section>;
}
