import type {
  AppRegistryItem,
  AppStatesManifest,
  PageEntry,
  ProposalItem,
  VisualPatch,
} from '../types';

function findPageForPatch(
  patch: VisualPatch,
  statesByApp: Record<string, AppStatesManifest>
): PageEntry | null {
  const manifest = statesByApp[patch.appId];
  if (!manifest) return null;
  for (const mod of manifest.modules) {
    for (const page of mod.pages) {
      if (page.routeKey === patch.routeKey) return page;
      if (patch.stateId && page.states.some((s) => s.id === patch.stateId)) return page;
    }
  }
  return null;
}

function summarizePatchOps(p: VisualPatch): string[] {
  const ops: string[] = [];
  if (p.newText !== undefined && p.newText !== p.originalText) {
    ops.push(`文案修改：「${p.originalText || '(空)'}」 → 「${p.newText}」`);
  }
  if (p.hidden) {
    ops.push('显隐控制：隐藏该元素');
  }
  if (p.style) {
    const parts: string[] = [];
    if (p.style.color) parts.push(`文字色=${p.style.color}`);
    if (p.style.backgroundColor) parts.push(`背景色=${p.style.backgroundColor}`);
    if (p.style.borderColor) parts.push(`边框色=${p.style.borderColor}`);
    if (p.style.fontWeight) parts.push(`字重=${p.style.fontWeight}`);
    if (parts.length > 0) ops.push(`样式调整：${parts.join('，')}`);
  }
  if (p.note?.trim()) {
    ops.push(`交互/需求批注：${p.note.trim()}`);
  }
  return ops;
}

export function buildDiffReportMarkdown(params: {
  proposal: ProposalItem;
  apps: AppRegistryItem[];
  statesByApp: Record<string, AppStatesManifest>;
  workspaceRoot?: string;
}): string {
  const { proposal, apps, statesByApp } = params;
  const appMap = new Map(apps.map((a) => [a.id, a]));
  const lines: string[] = [];

  lines.push(`# 原型修订变更交付清单 — ${proposal.name}`);
  lines.push('');
  lines.push(`- **方案 ID**：\`${proposal.id}\``);
  lines.push(`- **基线版本**：${proposal.baselineVersion || 'V1.0'}`);
  lines.push(`- **更新时间**：${proposal.updatedAt}`);
  lines.push(`- **修订条目总数**：${proposal.patches.length} 项`);
  if (proposal.description) {
    lines.push(`- **方案说明**：${proposal.description}`);
  }
  lines.push('');

  if (proposal.patches.length === 0) {
    lines.push('> 当前方案与基线一致，尚无可视化修订记录。');
    return lines.join('\n');
  }

  const byApp = new Map<string, VisualPatch[]>();
  proposal.patches.forEach((p) => {
    const list = byApp.get(p.appId) || [];
    list.push(p);
    byApp.set(p.appId, list);
  });

  for (const [appId, appPatches] of byApp.entries()) {
    const appInfo = appMap.get(appId);
    lines.push(`## ${appInfo ? `${appInfo.name}（${appInfo.badge}）` : appId}`);
    lines.push('');
    lines.push('| 编号 | 所在页面 / 状态 | 分类 | 目标元素 | 变更明细 | 对应源码文件 |');
    lines.push('| --- | --- | --- | --- | --- | --- |');

    appPatches.forEach((p, idx) => {
      const page = findPageForPatch(p, statesByApp);
      const num = p.badgeNumber ?? idx + 1;
      const loc = `${page?.title || p.routeKey}${p.stateLabel ? ` / ${p.stateLabel}` : ''}`;
      const ops = summarizePatchOps(p).join('<br/>') || '无变更';
      const target = `\`<${p.tagName}>\` ${p.originalText ? p.originalText.slice(0, 24) : ''}`;
      const src = page?.sourceFile ? `\`${page.sourceFile}\`` : '-';
      lines.push(`| #${num} | ${loc} | ${p.category || '文案调整'} | ${target} | ${ops} | ${src} |`);
    });
    lines.push('');
  }

  return lines.join('\n');
}

export function buildAiCodePrompt(params: {
  proposal: ProposalItem;
  apps: AppRegistryItem[];
  statesByApp: Record<string, AppStatesManifest>;
  workbenchRoot: string;
}): string {
  const { proposal, apps, statesByApp, workbenchRoot } = params;
  const projectBase = workbenchRoot.replace(/\/原型工作台\/?$/, '');
  const appMap = new Map(apps.map((a) => [a.id, a]));
  const lines: string[] = [];

  lines.push(`请根据原型工作台方案「${proposal.name}」（ID: ${proposal.id}）的可视化修改记录，将以下改动精准回写到对应 React 源码中：`);
  lines.push('');

  if (proposal.patches.length === 0) {
    lines.push('（当前暂无修订项，请先在画布中开启「可视化修订」点选页面元素修改。）');
    return lines.join('\n');
  }

  proposal.patches.forEach((p, idx) => {
    const appInfo = appMap.get(p.appId);
    const page = findPageForPatch(p, statesByApp);
    const fullSource = page?.sourceFile ? `${projectBase}/${page.sourceFile}` : `${projectBase}/${appInfo?.sourceDir || ''}`;
    const ops = summarizePatchOps(p);

    lines.push(`### 改动 ${idx + 1}：[${appInfo?.shortName || p.appId}] ${page?.title || p.routeKey}${p.stateLabel ? `（${p.stateLabel}）` : ''}`);
    lines.push(`- 源码文件：\`${fullSource}\``);
    lines.push(`- 分类：${p.category || '文案调整'}`);
    lines.push(`- 定位元素：\`<${p.tagName}>\`，原文本：「${p.originalText || '(无文本)'}」，选择器：\`${p.selector}\``);
    ops.forEach((op) => lines.push(`- ${op}`));
    lines.push('');
  });

  lines.push('完成后请运行对应工程的 `npm run lint && npm run build`，并执行工作台 `npm run sync:demos` 同步刷新预览。');
  return lines.join('\n');
}
