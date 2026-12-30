import { characteristicLabels } from './coc';
import { documentFieldLabels } from './documents';
import { basicLabels, effectiveProfile, type Profile, type Version } from './model';
export interface ProfileChange { path: string; before: string; after: string }
const labels: Record<string, string> = { ...documentFieldLabels, ...characteristicLabels,
  look: '当前造型', occasion: '场合', hair: '发型与妆容', outfit: '服装', accessories: '配饰',
  hp: 'HP', mp: 'MP', san: 'SAN', luck: '幸运', body: '体型', front: '正面图', back: '背面图',
  frontMap: '正面分区', backMap: '背面分区', height_cm: '身高 (cm)', morphs: '形态参数',
  partId: '图谱部位', category: '分类', integrity: '状态条', current: '当前值', max: '上限', label: '标签', pinOffset: '标记偏移', preferredSide: '定位面', recordedAt: '记录时间', tags: '标签', bodyImages: '身体图', layered: '分层图谱', template: '模板', heartRateBpm: '动画心率', ...basicLabels, targetCharacterId: '关联角色', basics: '基本资料', portrait: '立绘', quote: '引言', summary: '简介', personality: '性格', appearance: '外貌', background: '背景', events: '经历', relationships: '关系', customFields: '自定义资料', attributes: '属性', skills: '能力', items: '物品', gallery: '相册', conditions: '身体状态', statusNote: '状态备注', coc: 'CoC 数值', characteristics: '属性', state: '当前状态', overrides: '手动修正', display: '展示设置', title: '名称', name: '名称', text: '说明', value: '数值', rank: '等级', kind: '类型', common: '通用', featured: '精选', selected: '已选', image: '图片', caption: '图注', area: '部位', severity: '程度', specialization: '专业', notes: '备注', base: '基础值', hideEmpty: '隐藏空字段', hiddenBasics: '隐藏资料', documents: '证件', fields: '证件资料', type: '证件类型' };
function flatten(value: unknown, path = '', result = new Map<string, string>()): Map<string, string> {
  if (Array.isArray(value)) {
    value.forEach((entry, i) => flatten(entry, `${path}/${entry && typeof entry === 'object' ? String(entry.id ?? entry.key ?? i) : i}`, result));
  } else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (key !== 'id' && key !== 'key') flatten(item, path ? `${path}/${key}` : key, result);
    }
  } else if (value !== undefined && value !== null && value !== '') {
    result.set(path, typeof value === 'boolean' ? (value ? '是' : '否') : String(value));
  }
  return result;
}
export function compareVersions(a: Version, b: Version, secret = false): ProfileChange[] {
  return fieldChanges(effectiveProfile(a, secret), effectiveProfile(b, secret))
    .map(({ path, before, after }) => ({ path, before, after }));
}

function fieldChanges(left: Profile, right: Profile) {
  const oldFields = flatten(left), newFields = flatten(right);
  const titleFor = (path: string) => {
    let node: unknown = right, oldNode: unknown = left;
    return path.split('/').map(part => {
      if (Array.isArray(node) || Array.isArray(oldNode)) {
        const find = (v: unknown) => Array.isArray(v) ? v.find((e, i) => String(e?.id ?? e?.key ?? i) === part) : undefined;
        node = find(node); oldNode = find(oldNode);
        const entry = (node ?? oldNode) as Record<string, unknown> | undefined;
        return entry && typeof entry === 'object' ? String(entry.title || entry.name || entry.caption || entry.area || '条目') : String(entry ?? part);
      }
      node = node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined;
      oldNode = oldNode && typeof oldNode === 'object' ? (oldNode as Record<string, unknown>)[part] : undefined;
      return labels[part] ?? part;
    }).join(' / ');
  };
  return [...new Set([...oldFields.keys(), ...newFields.keys()])].filter(key => oldFields.get(key) !== newFields.get(key)).map(key => ({ key, path: titleFor(key), before: oldFields.get(key) ?? '', after: newFields.get(key) ?? '' }));
}

const categories: Partial<Record<keyof Profile, string>> = {
  attributes: '属性与技能', skills: '属性与技能', coc: '属性与技能',
  items: '物品与影像', gallery: '物品与影像',
  conditions: '身体状态', body: '身体状态', bodyImages: '身体状态', statusNote: '身体状态',
  relationships: '经历与关系', events: '经历与关系',
};
export interface ComparisonRow {
  id: string;
  category: string;
  title: string;
  action: string;
  fields: (ProfileChange & { key: string })[];
}

export function comparisonRows(left: Profile, right: Profile) {
  const rows = new Map<string, ComparisonRow>();
  for (const change of fieldChanges(left, right)) {
    const [root, id, nested] = change.key.split('/') as [keyof Profile, string, string];
    const cocSkill = root === 'coc' && id === 'skills';
    const collection = cocSkill || Array.isArray(left[root]) || Array.isArray(right[root]);
    const rowKey = cocSkill ? `coc/skills/${nested}` : collection ? `${root}/${id}` : change.key;
    let row = rows.get(rowKey);
    if (!row) {
      const record = (profile: Profile) => {
        if (cocSkill) return profile.coc?.skills.find(item => item.id === nested);
        const entries = profile[root];
        return Array.isArray(entries) ? entries.find(item => item.id === id) : undefined;
      };
      const oldEntry = record(left), newEntry = record(right);
      const before = collection ? oldEntry : change.before;
      const after = collection ? newEntry : change.after;
      const entry = newEntry ?? oldEntry;
      const name = entry && ('title' in entry ? entry.title : 'name' in entry ? entry.name : entry.caption);
      const label = cocSkill ? '数值技能' : labels[root];
      row = {
        id: rowKey,
        category: change.key.startsWith('coc/state/') ? '身体状态' : categories[root] ?? '档案资料',
        title: collection ? `${label} / ${name || '未命名'}` : change.path,
        action: !before ? (root === 'items' ? '获得' : '新增') : !after ? (root === 'items' ? '失去' : '移除') : '修改',
        fields: [],
      };
      rows.set(rowKey, row);
    }
    const field = change.key.slice(rowKey.length + 1);
    row.fields.push({ ...change, path: field ? field.split('/').map(k => labels[k] ?? k).join(' / ') : change.path });
  }
  return [...rows.values()];
}
