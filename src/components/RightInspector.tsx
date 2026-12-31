import React, { useMemo, useState } from 'react';
import {
  ExternalLink,
  Copy,
  GitBranch,
  ChevronRight,
  ChevronDown,
  PencilLine,
  Trash2,
  EyeOff,
  Eye,
  RotateCcw,
  Download,
  PanelRightClose,
} from 'lucide-react';
import type {
  AppRegistryItem,
  FlowDefinition,
  FlowStep,
  PageEntry,
  PatchCategory,
  SelectedElementInfo,
  StatePreset,
  ViewMode,
  VisualPatch,
} from '../types';

interface RightInspectorProps {
  viewMode: ViewMode;
  activeApp: AppRegistryItem | null;
  activePage: PageEntry | null;
  activeState: StatePreset | null;
  onSelectState: (appId: string, stateId: string) => void;
  miniRole: 'student' | 'ta';
  onChangeMiniRole: (role: 'student' | 'ta') => void;
  flows: FlowDefinition[];
  onOpenFlowWithStep: (flowId: string, stepId?: string) => void;
  selectedElement: SelectedElementInfo | null;
  selectedPatch: VisualPatch | null;
  patches: VisualPatch[];
  onUpsertPatchForElement: (updates: Partial<VisualPatch>) => void;
  onSelectPatch: (patch: VisualPatch) => void;
  onDeletePatch: (patchId: string) => void;
  onOpenDiffModal: () => void;
  onOpenExportModal: () => void;
  onCollapse: () => void;
  offlineMode: boolean;
}

const CATEGORIES: PatchCategory[] = ['文案调整', '交互逻辑', '精简隐藏', '样式优化', '新增需求'];
const TEXT_SWATCHES = ['', '#111827', '#e11d48', '#2563eb', '#059669', '#d97706', '#ffffff'];
const BG_SWATCHES = ['', '#fff1f2', '#eff6ff', '#ecfdf5', '#fffbeb', '#111827', '#e11d48'];

function collectFlowSteps(flow: FlowDefinition): FlowStep[] {
  const all: FlowStep[] = [...flow.steps];
  if (flow.decision) {
    for (const b of flow.decision.branches) {
      all.push(...b.steps);
    }
  }
  if (flow.afterSteps) all.push(...flow.afterSteps);
  return all;
}

export const RightInspector: React.FC<RightInspectorProps> = ({
  viewMode,
  activeApp,
  activePage,
  activeState,
  onSelectState,
  miniRole,
  onChangeMiniRole,
  flows,
  onOpenFlowWithStep,
  selectedElement,
  selectedPatch,
  patches,
  onUpsertPatchForElement,
  onSelectPatch,
  onDeletePatch,
  onOpenDiffModal,
  onOpenExportModal,
  onCollapse,
  offlineMode,
}) => {
  const [rulesOpen, setRulesOpen] = useState(false);
  const [sourceOpen, setSourceOpen] = useState(false);

  const relatedFlows = useMemo(() => {
    if (!activePage) return [];
    const pageStateIds = new Set(activePage.states.map((s) => s.id));
    const hits: { flow: FlowDefinition; step: FlowStep }[] = [];
    for (const fl of flows) {
      const steps = collectFlowSteps(fl);
      const match =
        steps.find((st) => activeState && st.stateId === activeState.id) ||
        steps.find((st) => pageStateIds.has(st.stateId));
      if (match) {
        hits.push({ flow: fl, step: match });
      }
    }
    return hits;
  }, [flows, activePage, activeState]);

  const currentAppPatches = useMemo(
    () => patches.filter((p) => !activeApp || p.appId === activeApp.id),
    [patches, activeApp]
  );

  const editorText = selectedPatch?.newText ?? selectedElement?.text ?? '';
  const editorOriginal = selectedPatch?.originalText ?? selectedElement?.text ?? '';
  const editorHidden = Boolean(selectedPatch?.hidden);
  const editorColor = selectedPatch?.style?.color || '';
  const editorBg = selectedPatch?.style?.backgroundColor || '';
  const editorBold = selectedPatch?.style?.fontWeight === '700';
  const editorCategory: PatchCategory = selectedPatch?.category || '文案调整';
  const editorNote = selectedPatch?.note || '';

  return (
    <aside className="w-[268px] h-full bg-white border-l border-[#eaecef] flex flex-col shrink-0 min-h-0">
      <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-4">
        {/* Page Header (Exact Showcase style) */}
        <div className="space-y-1">
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-[15px] font-semibold text-[#111827] leading-snug">
              {activePage?.title || '页面检查器'}
            </h2>
            <button
              type="button"
              onClick={onCollapse}
              title="收起右侧检查器"
              className="w-6 h-6 rounded-md hover:bg-[#f3f4f6] text-[#9ca3af] hover:text-[#374151] flex items-center justify-center shrink-0 cursor-pointer"
            >
              <PanelRightClose className="w-3.5 h-3.5" />
            </button>
          </div>
          {activePage && (
            <div className="text-[11px] font-mono text-[#9ca3af] truncate" title={activePage.sourceFile}>
              /{activeApp?.id}/{activePage.routeKey}
            </div>
          )}
        </div>

        {/* Compact Outlined Action Row */}
        <div className="grid grid-cols-2 gap-1.5">
          {!window.__WB_OFFLINE_BOOTSTRAP__ && activeApp ? (
            <a
              href={activeApp.iframeUrl}
              target="_blank"
              rel="noreferrer"
              className="h-[30px] px-2.5 rounded-[8px] border border-[#e5e7eb] bg-white hover:bg-[#f7f7f8] active:scale-[0.975] text-[11.5px] font-medium text-[#374151] flex items-center justify-center gap-1.5 transition-all duration-150 whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#71717a] shrink-0" />
              <span>独立打开</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={onOpenExportModal}
              className="h-[30px] px-2.5 rounded-[8px] border border-[#e5e7eb] bg-white hover:bg-[#f7f7f8] active:scale-[0.975] text-[11.5px] font-medium text-[#374151] flex items-center justify-center gap-1.5 transition-all duration-150 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[#71717a] shrink-0" />
              <span>导出离线包</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenDiffModal}
            className="h-[30px] px-2.5 rounded-[8px] border border-[#e5e7eb] bg-white hover:bg-[#f7f7f8] active:scale-[0.975] text-[11.5px] font-medium text-[#374151] flex items-center justify-center gap-1.5 transition-all duration-150 cursor-pointer whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5 text-[#71717a] shrink-0" />
            <span>变更单</span>
            {patches.length > 0 && (
              <span className="px-1.5 rounded-full bg-[#fdf2f4] text-[#d9385a] text-[10px] font-semibold">
                {patches.length}
              </span>
            )}
          </button>
        </div>

        {/* Visual Revision Editor (shown right at top when in Revise mode or element selected) */}
        {(viewMode === 'revise' || selectedElement || selectedPatch) && (
          <div className="pt-3 border-t border-[#f0f1f4] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold text-[#111827] flex items-center gap-1.5">
                <PencilLine className="w-3.5 h-3.5 text-[#e11d48]" />
                <span>画布元素修订</span>
              </span>
              {selectedPatch && (
                <button
                  type="button"
                  onClick={() => onDeletePatch(selectedPatch.id)}
                  className="text-[11px] text-[#9ca3af] hover:text-[#e11d48] flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>撤销</span>
                </button>
              )}
            </div>

            {selectedElement || selectedPatch ? (
              <div className="space-y-2.5 p-2.5 rounded-xl bg-[#fafafa] border border-[#eaecef]">
                <div className="flex items-center justify-between text-[10.5px] text-[#9ca3af]">
                  <span className="font-mono text-[#374151] bg-white px-1.5 py-0.5 rounded border border-[#e5e7eb]">
                    &lt;{selectedPatch?.tagName || selectedElement?.tagName}&gt;
                  </span>
                  <span className="truncate max-w-[155px]" title={selectedPatch?.selector || selectedElement?.selector}>
                    {selectedPatch?.selector || selectedElement?.selector}
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-[#6b7280]">
                    <span>修改文案</span>
                    {editorText !== editorOriginal && (
                      <button
                        type="button"
                        onClick={() => onUpsertPatchForElement({ newText: editorOriginal })}
                        className="text-[#e11d48] hover:underline flex items-center gap-0.5 cursor-pointer"
                      >
                        <RotateCcw className="w-2.5 h-2.5" />
                        <span>还原</span>
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={editorText}
                    onChange={(e) => onUpsertPatchForElement({ newText: e.target.value })}
                    placeholder="直接输入新文案..."
                    className="w-full h-7.5 px-2.5 text-[12px] bg-white rounded-lg border border-[#e5e7eb] focus:border-[#e11d48] outline-none"
                  />
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-[#6b7280] flex items-center gap-1">
                    {editorHidden ? <EyeOff className="w-3 h-3 text-[#e11d48]" /> : <Eye className="w-3 h-3" />}
                    <span>显隐状态</span>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpsertPatchForElement({
                        hidden: !editorHidden,
                        category: !editorHidden ? '精简隐藏' : editorCategory,
                      })
                    }
                    className={`h-6 px-2 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                      editorHidden
                        ? 'bg-[#fff1f2] border border-[#fecdd3] text-[#e11d48]'
                        : 'bg-white border border-[#e5e7eb] text-[#4b5563] hover:bg-[#f3f4f6]'
                    }`}
                  >
                    {editorHidden ? '已隐藏 · 点击恢复' : '隐藏此元素'}
                  </button>
                </div>

                <div className="space-y-1.5 pt-0.5">
                  <div className="flex items-center justify-between text-[11px] text-[#6b7280]">
                    <span>字色</span>
                    <div className="flex items-center gap-1">
                      {TEXT_SWATCHES.map((c, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() =>
                            onUpsertPatchForElement({
                              style: { ...(selectedPatch?.style || {}), color: c || undefined },
                            })
                          }
                          style={{ backgroundColor: c || '#f8fafc' }}
                          className={`w-4 h-4 rounded-full border cursor-pointer text-[9px] flex items-center justify-center ${
                            editorColor === c ? 'ring-2 ring-[#e11d48] border-white' : 'border-[#d1d5db]'
                          }`}
                        >
                          {!c && '×'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#6b7280]">
                    <span>背景</span>
                    <div className="flex items-center gap-1">
                      {BG_SWATCHES.map((c, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() =>
                            onUpsertPatchForElement({
                              style: { ...(selectedPatch?.style || {}), backgroundColor: c || undefined },
                            })
                          }
                          style={{ backgroundColor: c || '#f8fafc' }}
                          className={`w-4 h-4 rounded-full border cursor-pointer text-[9px] flex items-center justify-center ${
                            editorBg === c ? 'ring-2 ring-[#e11d48] border-white' : 'border-[#d1d5db]'
                          }`}
                        >
                          {!c && '×'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="flex items-center gap-1.5 text-[11px] text-[#6b7280] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editorBold}
                      onChange={(e) =>
                        onUpsertPatchForElement({
                          style: {
                            ...(selectedPatch?.style || {}),
                            fontWeight: e.target.checked ? '700' : undefined,
                          },
                        })
                      }
                      className="accent-[#e11d48]"
                    />
                    <span>加粗强调</span>
                  </label>
                </div>

                <div className="space-y-1.5 pt-1 border-t border-[#eceef2]">
                  <div className="flex flex-wrap gap-1">
                    {CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => onUpsertPatchForElement({ category: cat })}
                        className={`px-2 py-0.5 rounded-md text-[10.5px] font-medium cursor-pointer transition-colors ${
                          editorCategory === cat
                            ? 'bg-[#fff1f2] border border-[#fecdd3] text-[#e11d48]'
                            : 'bg-[#f3f4f6] text-[#6b7280] hover:text-[#111827]'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={2}
                    value={editorNote}
                    onChange={(e) => onUpsertPatchForElement({ note: e.target.value })}
                    placeholder="添加给研发或 AI 的修订说明..."
                    className="w-full p-2 text-[11.5px] bg-white rounded-lg border border-[#e5e7eb] focus:border-[#e11d48] outline-none resize-none leading-relaxed"
                  />
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-xl border border-dashed border-[#e5e7eb] text-[11.5px] text-[#6b7280] text-center leading-relaxed">
                在中间画布点击任意文字、按钮或区块即可开始可视化修改
              </div>
            )}
          </div>
        )}

        {/* Promoted State Dimension Section */}
        {activePage && (
          <div className="pt-3 border-t border-[#f1f1f3] space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[12px] font-semibold text-[#18181b]">页面状态</span>
            </div>
            <p className="text-[11.5px] text-[#71717a] leading-[1.5]">
              {activePage.summary}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {activePage.states.map((st) => {
                const active = st.id === activeState?.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => activeApp && onSelectState(activeApp.id, st.id)}
                    className={`px-2.5 py-[5px] rounded-[7px] text-[11.5px] transition-all duration-150 active:scale-[0.97] cursor-pointer inline-flex items-center gap-1.5 ${
                      active
                        ? 'bg-[#fdf2f4] text-[#d9385a] font-medium ring-1 ring-inset ring-[#fbcfe8]'
                        : 'bg-[#f4f4f5] text-[#52525b] hover:bg-[#ebebee] hover:text-[#18181b]'
                    }`}
                  >
                    {active && <span className="w-[5px] h-[5px] rounded-full bg-[#d9385a] shrink-0" />}
                    <span>{st.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* MiniProgram Role Perspective Switch */}
        {activeApp?.id === 'miniprogram' && (
          <div className="pt-3 border-t border-[#f1f1f3] space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[12px] font-semibold text-[#18181b]">身份视角</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'ta' as const, label: '授权助教（2组）' },
                { id: 'student' as const, label: '普通学员' },
              ].map((opt) => {
                const active = miniRole === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeMiniRole(opt.id)}
                    className={`px-2.5 py-[5px] rounded-[7px] text-[11.5px] transition-all duration-150 active:scale-[0.97] cursor-pointer inline-flex items-center gap-1.5 ${
                      active
                        ? 'bg-[#fdf2f4] text-[#d9385a] font-medium ring-1 ring-inset ring-[#fbcfe8]'
                        : 'bg-[#f4f4f5] text-[#52525b] hover:bg-[#ebebee] hover:text-[#18181b]'
                    }`}
                  >
                    {active && <span className="w-[5px] h-[5px] rounded-full bg-[#d9385a] shrink-0" />}
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Flows using this page */}
        {relatedFlows.length > 0 && (
          <div className="pt-3 border-t border-[#f1f1f3] space-y-1">
            <div className="text-[11px] font-medium text-[#a1a1aa]">关联流程</div>
            <div className="space-y-0.5">
              {relatedFlows.map(({ flow, step }) => (
                <button
                  key={`${flow.id}-${step.id}`}
                  type="button"
                  onClick={() => onOpenFlowWithStep(flow.id, step.id)}
                  className="w-full py-1.5 px-2 -mx-2 rounded-[8px] hover:bg-[#fdf2f4] active:scale-[0.985] text-left flex items-center gap-2 text-[12px] text-[#52525b] hover:text-[#d9385a] transition-all duration-150 cursor-pointer"
                >
                  <GitBranch className="w-3.5 h-3.5 text-[#a1a1aa] shrink-0" />
                  <span className="truncate">{flow.title}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Collapsible Disclosures (Rules, Source, Export) */}
        {activePage && activeState && (
          <div className="pt-3 border-t border-[#f0f1f4] space-y-1.5">
            <div>
              <button
                type="button"
                onClick={() => setRulesOpen((v) => !v)}
                className="w-full py-1 flex items-center justify-between text-[12px] font-medium text-[#374151] hover:text-[#111827] cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  {rulesOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 text-[#9ca3af]" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-[#9ca3af]" />
                  )}
                  <span>交互规则与触发逻辑</span>
                </span>
                <span className="text-[10.5px] text-[#9ca3af]">{activeState.rules.length}</span>
              </button>
              {rulesOpen && (
                <div className="mt-1.5 pl-5 pr-1 space-y-2 text-[11.5px] text-[#4b5563] leading-relaxed">
                  <ul className="list-disc pl-3.5 space-y-1">
                    {activeState.rules.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                  {activeState.triggers.length > 0 && (
                    <div className="space-y-1 pt-1">
                      {activeState.triggers.map((t, i) => (
                        <div key={i} className="px-2 py-1 rounded-md bg-[#f6f7f9] text-[#374151] text-[11px]">
                          {t}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div>
              <button
                type="button"
                onClick={() => setSourceOpen((v) => !v)}
                className="w-full py-1 flex items-center justify-between text-[12px] font-medium text-[#374151] hover:text-[#111827] cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  {sourceOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 text-[#9ca3af]" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-[#9ca3af]" />
                  )}
                  <span>源码组件</span>
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#eef2ff] text-[#4f46e5] text-[10px] font-medium">
                  React · 可直改
                </span>
              </button>
              {sourceOpen && (
                <div className="mt-1.5 pl-5 text-[11px] font-mono text-[#6b7280] break-all leading-relaxed">
                  {activePage.sourceFile}
                </div>
              )}
            </div>

            {!offlineMode && (
              <button
                type="button"
                onClick={onOpenExportModal}
                className="w-full mt-1 h-[30px] px-3 rounded-[8px] bg-[#f6f7f9] hover:bg-[#eef0f4] text-[11.5px] font-medium text-[#4b5563] flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#6b7280]" />
                <span>导出离线单文件评审包</span>
              </button>
            )}
          </div>
        )}

        {/* Saved Patches List (Compact & clean) */}
        {currentAppPatches.length > 0 && (
          <div className="pt-3 border-t border-[#f0f1f4] space-y-2">
            <div className="flex items-center justify-between text-[11.5px]">
              <span className="font-semibold text-[#111827]">本端修订记录</span>
              <span className="text-[#9ca3af]">{currentAppPatches.length} 项</span>
            </div>
            <div className="space-y-1.5">
              {currentAppPatches.map((p, idx) => {
                const isSel = selectedPatch?.id === p.id;
                return (
                  <div
                    key={p.id}
                    onClick={() => onSelectPatch(p)}
                    className={`p-2 rounded-lg border cursor-pointer transition-colors ${
                      isSel
                        ? 'bg-[#fff1f2] border-[#fecdd3]'
                        : 'bg-[#fafafa] border-[#eceef2] hover:border-[#d1d5db]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-medium text-[#e11d48] flex items-center gap-1.5">
                        <span className="w-4 h-4 rounded-full bg-[#e11d48] text-white text-[10px] inline-flex items-center justify-center">
                          {p.badgeNumber ?? idx + 1}
                        </span>
                        <span>{p.category || '文案调整'}</span>
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeletePatch(p.id);
                        }}
                        className="text-[#9ca3af] hover:text-[#e11d48] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    <div className="mt-1 text-[11.5px] text-[#374151] leading-snug break-words">
                      {p.newText !== undefined && p.newText !== p.originalText && (
                        <div>
                          <span className="line-through text-[#9ca3af] mr-1">{p.originalText}</span>
                          <span>→ {p.newText}</span>
                        </div>
                      )}
                      {p.hidden && <div className="text-[#e11d48]">隐藏：{p.originalText}</div>}
                      {p.note && <div className="text-[#6b7280] mt-0.5">{p.note}</div>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
