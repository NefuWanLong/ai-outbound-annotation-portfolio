/**
 * 标注规则层级分组：归类（category）→ 二级分类（subCategory）→ 规则。
 * 规则配置页与标注台共用，保证两处展示层级一致。
 * 分组内保持规则原有顺序（DB 按 id ASC 返回）；未归类（category 为空）的组排在最后。
 */

export interface RuleTag {
  category: string;    // 归类（空串 = 未归类/兜底）
  subCategory: string; // 二级分类（空串 = 无二级分类）
}

export interface RuleSubGroup<T extends RuleTag> {
  name: string;
  tags: T[];
}
export interface RuleCategoryGroup<T extends RuleTag> {
  category: string;
  subs: RuleSubGroup<T>[];
}

export function groupRuleTags<T extends RuleTag>(tags: T[]): RuleCategoryGroup<T>[] {
  const groups: RuleCategoryGroup<T>[] = [];
  const catIdx = new Map<string, RuleCategoryGroup<T>>();
  for (const t of tags) {
    let g = catIdx.get(t.category);
    if (!g) {
      g = { category: t.category, subs: [] };
      catIdx.set(t.category, g);
      groups.push(g);
    }
    let sub = g.subs.find((s) => s.name === t.subCategory);
    if (!sub) {
      sub = { name: t.subCategory, tags: [] };
      g.subs.push(sub);
    }
    sub.tags.push(t);
  }
  const ungrouped = groups.filter((g) => g.category === '');
  return [...groups.filter((g) => g.category !== ''), ...ungrouped];
}
