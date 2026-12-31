import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  ChevronDown,
  Folder,
  GitBranch,
  GripVertical,
  Monitor,
  Smartphone,
  TabletSmartphone,
  PanelLeftClose,
  PencilLine,
  Plus,
  Check,
  Eye,
  FileDiff,
  Download,
} from 'lucide-react';
import type {
  AppRegistryItem,
  AppStatesManifest,
  FlowDefinition,
  PageEntry,
  ProposalItem,
  ViewMode,
  VisualPatch,
} from '../types';

interface LeftSidebarProps {
  apps: AppRegistryItem[];
  activeApp: AppRegistryItem | null;
  onSelectApp: (appId: string) => void;
  manifest: AppStatesManifest | null;
  activeStateId: string;
  onSelectState: (appId: string, stateId: string) => void;
  flows: FlowDefinition[];
  onOpenFlowView: () => void;
  viewMode: ViewMode;
  onToggleReviseMode: () => void;
  proposals: ProposalItem[];
  activeProposal: ProposalItem | null;
  onSelectProposal: (id: string) => void;
  onOpenNewProposal: () => void;
  baselineCompare: boolean;
  onToggleBaselineCompare: () => void;
  patches: VisualPatch[];
  saveStatus: 'saved' | 'saving' | 'offline';
  onOpenDiffModal: () => void;
  onOpenExportModal: () => void;
  onCollapse: () => void;
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  apps,
  activeApp,
  onSelectApp,
  manifest,
  activeStateId,
  onSelectState,
  flows,
  onOpenFlowView,
  viewMode,
  onToggleReviseMode,
  proposals,
  activeProposal,
  onSelectProposal,
  onOpenNewProposal,
  baselineCompare,
  onToggleBaselineCompare,
  patches,
  saveStatus,
  onOpenDiffModal,
  onOpenExportModal,
  onCollapse,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsedModules, setCollapsedModules] = useState<Record<string, boolean>>({});
  const [collapsedPages, setCollapsedPages] = useState<Record<string, boolean>>({});
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const patchCountByState = useMemo(() => {
    const map: Record<string, number> = {};
    if (!activeApp) return map;
    for (const p of patches) {
      if (p.appId !== activeApp.id) continue;
      if (p.stateId) map[p.stateId] = (map[p.stateId] || 0) + 1;
    }
    return map;
  }, [patches, activeApp]);

  const totalStates =
    manifest?.modules.reduce((acc, m) => acc + m.pages.reduce((s, p) => s + p.states.length, 0), 0) || 0;

  const isPageActive = (pg: PageEntry) => pg.states.some((s) => s.id === activeStateId);

  const renderDeviceIcon = (id: string) => {
    if (id === 'admin') return <Monitor className="w-[15px] h-[15px] stroke-[1.75]" />;
    if (id === 'miniprogram') return <Smartphone className="w-[15px] h-[15px] stroke-[1.75]" />;
    return <TabletSmartphone className="w-[15px] h-[15px] stroke-[1.75]" />;
  };

  const scopeTitle = activeApp?.id === 'miniprogram' ? '小程序' : '管理后台';
  const versionLabel =
    !activeProposal || activeProposal.id === 'v1-current-review'
      ? activeProposal?.baselineVersion || 'V1.0'
      : activeProposal.name;
  const monogram = activeApp?.id === 'miniprogram' ? '小' : '智';

  return (
    <aside className="w-[248px] h-full bg-white border-r border-[#eceef1] flex flex-col shrink-0 select-none">
      {/* Compact Airy Header (3 minimal rows, exact Showcase cadence) */}
      <div className="px-3.5 pt-3.5 pb-3 border-b border-[#f1f1f3] space-y-2.5">
        {/* Row 1: Unified Scope · Version Dropdown + Subtle Collapse */}
        <div className="flex items-center justify-between gap-1 relative group/hdr" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="flex-1 min-w-0 h-8 px-1.5 -mx-1 rounded-[8px] hover:bg-[#f5f5f6] active:scale-[0.985] flex items-center gap-2 transition-all duration-150 cursor-pointer"
          >
            <span className="w-[20px] h-[20px] rounded-full bg-[#3b63f6] text-white text-[11px] font-semibold inline-flex items-center justify-center shrink-0 shadow-[0_1px_2px_rgba(59,99,246,0.28)]">
              {monogram}
            </span>
            <span className="text-[13px] font-semibold text-[#18181b] truncate tracking-[-0.01em]">
              {scopeTitle} <span className="text-[#a1a1aa] font-normal mx-0.5">·</span> {versionLabel}
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-[#a1a1aa] shrink-0 ml-auto transition-transform duration-150 ${
                menuOpen ? 'rotate-180 text-[#52525b]' : ''
              }`}
            />
          </button>

          <button
            type="button"
            onClick={onCollapse}
            title="收起侧栏"
            className="w-7 h-7 rounded-[7px] text-[#a1a1aa] hover:text-[#18181b] hover:bg-[#f4f4f5] active:scale-95 flex items-center justify-center shrink-0 cursor-pointer opacity-45 group-hover/hdr:opacity-100 transition-all duration-150"
          >
            <PanelLeftClose className="w-3.5 h-3.5" />
          </button>

          {menuOpen && (
            <div className="animate-wb-popover absolute top-[36px] left-0 right-0 bg-white rounded-xl border border-[#e6e7eb] shadow-[0_12px_32px_rgba(15,23,42,0.10)] py-1.5 z-40">
              <div className="px-3 py-1 text-[10.5px] font-medium text-[#a1a1aa]">
                产品端
              </div>
              {apps.map((a) => {
                const active = a.id === activeApp?.id;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => {
                      onSelectApp(a.id);
                      setMenuOpen(false);
                    }}
                    className={`w-[calc(100%-12px)] mx-1.5 px-2.5 py-1.5 rounded-[7px] text-left text-[12px] flex items-center justify-between transition-colors cursor-pointer ${
                      active ? 'bg-[#fdf2f4] text-[#d9385a] font-medium' : 'text-[#3f3f46] hover:bg-[#f5f5f6]'
                    }`}
                  >
                    <span>{a.name}</span>
                    {active && <Check className="w-3.5 h-3.5 text-[#d9385a]" />}
                  </button>
                );
              })}

              <div className="my-1.5 border-t border-[#f1f1f3]" />
              <div className="px-3 py-1 text-[10.5px] font-medium text-[#a1a1aa]">
                修订版本（proposals）
              </div>
              <div className="max-h-36 overflow-y-auto">
                {proposals.map((p) => {
                  const active = p.id === activeProposal?.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        onSelectProposal(p.id);
                        setMenuOpen(false);
                      }}
                      className={`w-[calc(100%-12px)] mx-1.5 px-2.5 py-1.5 rounded-[7px] text-left text-[12px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        active ? 'bg-[#fdf2f4] text-[#d9385a] font-medium' : 'text-[#3f3f46] hover:bg-[#f5f5f6]'
                      }`}
                    >
                      <span className="truncate">{p.name}</span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        {p.patches.length > 0 && (
                          <span className="text-[10.5px] text-[#a1a1aa]">{p.patches.length}</span>
                        )}
                        {active && <Check className="w-3.5 h-3.5 text-[#d9385a]" />}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="my-1.5 border-t border-[#f1f1f3]" />
              <button
                type="button"
                onClick={() => {
                  onToggleBaselineCompare();
                  setMenuOpen(false);
                }}
                className="w-[calc(100%-12px)] mx-1.5 px-2.5 py-1.5 rounded-[7px] text-left text-[12px] text-[#3f3f46] hover:bg-[#f5f5f6] flex items-center justify-between transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5 text-[#71717a]" />
                  <span>{baselineCompare ? '恢复修订视图' : '对照原版基线'}</span>
                </span>
                {baselineCompare && <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenNewProposal();
                }}
                className="w-[calc(100%-12px)] mx-1.5 px-2.5 py-1.5 rounded-[7px] text-left text-[12px] text-[#d9385a] hover:bg-[#fdf2f4] flex items-center gap-1.5 font-medium transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>新建修订方案</span>
              </button>
            </div>
          )}
        </div>

        {/* Row 2: Compact Icon-Only Segmented Device Pill */}
        <div className="flex items-center">
          <div className="inline-flex items-center p-[3px] rounded-[10px] bg-[#f4f4f5] gap-0.5">
            {apps.map((a) => {
              const active = a.id === activeApp?.id;
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => onSelectApp(a.id)}
                  title={a.name}
                  aria-label={a.name}
                  className={`w-[34px] h-[26px] rounded-[7px] flex items-center justify-center transition-all duration-150 active:scale-95 cursor-pointer ${
                    active
                      ? 'bg-white text-[#d9385a] shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                      : 'text-[#71717a] hover:text-[#18181b]'
                  }`}
                >
                  {renderDeviceIcon(a.id)}
                </button>
              );
            })}
          </div>
        </div>

        {/* Row 3: Two Clean Minimal Pills */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onToggleReviseMode}
            className={`h-[30px] px-2.5 rounded-[8px] text-[12px] flex items-center justify-center gap-1.5 whitespace-nowrap transition-all duration-150 active:scale-[0.975] cursor-pointer ${
              viewMode === 'revise'
                ? 'bg-[#fdf2f4] text-[#d9385a] font-medium ring-1 ring-inset ring-[#fbcfe8]'
                : 'bg-[#f4f4f5] text-[#71717a] hover:bg-[#ebebee] hover:text-[#18181b]'
            }`}
          >
            <PencilLine className="w-[13.5px] h-[13.5px] shrink-0 stroke-[1.75]" />
            <span>{viewMode === 'revise' ? '退出修订' : '画布修订'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenFlowView}
            className="h-[30px] px-2.5 rounded-[8px] bg-[#f4f4f5] hover:bg-[#ebebee] text-[#18181b] text-[12px] font-medium flex items-center justify-center gap-1.5 whitespace-nowrap transition-all duration-150 active:scale-[0.975] cursor-pointer"
          >
            <GitBranch className="w-[13.5px] h-[13.5px] shrink-0 text-[#52525b] stroke-[1.75]" />
            <span>Flows ({flows.length})</span>
          </button>
        </div>
      </div>

      {/* Ultra-Clean Borderless Page Tree (Zero chevrons, zero counts, inset rose pills) */}
      <div className="flex-1 overflow-y-auto py-3 px-2 space-y-2.5">
        {manifest?.modules.map((mod) => {
          const modCollapsed = Boolean(collapsedModules[mod.id]);
          return (
            <div key={mod.id}>
              {/* Level 1: Module Folder */}
              <button
                type="button"
                onClick={() =>
                  setCollapsedModules((prev) => ({ ...prev, [mod.id]: !prev[mod.id] }))
                }
                className="w-full px-2.5 py-[6px] rounded-[8px] flex items-center gap-2 text-[12.5px] font-semibold text-[#18181b] hover:bg-[#f5f5f6] active:scale-[0.99] transition-all duration-150 cursor-pointer"
              >
                <Folder className="w-[14px] h-[14px] text-[#71717a] stroke-[1.7] shrink-0" />
                <span className="truncate">{mod.title}</span>
              </button>

              {/* Smooth Accordion Wrapper */}
              <div
                className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                  modCollapsed ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100'
                }`}
              >
                <div className="overflow-hidden">
                  <div className="mt-0.5 space-y-[1px]">
                    {mod.pages.map((pg) => {
                      const hasSubStates = pg.states.length > 1;
                      const pageCollapsed = Boolean(collapsedPages[pg.id]);

                      // Single-state page -> clean direct leaf item
                      if (!hasSubStates) {
                        const st = pg.states[0];
                        if (!st) return null;
                        const active = st.id === activeStateId;
                        const hasPatch = Boolean(patchCountByState[st.id]);
                        return (
                          <button
                            key={pg.id}
                            type="button"
                            onClick={() => activeApp && onSelectState(activeApp.id, st.id)}
                            className={`group w-full pl-5 pr-2.5 py-[6.5px] rounded-[8px] text-left text-[12.5px] flex items-center gap-1.5 transition-all duration-150 active:scale-[0.985] cursor-pointer ${
                              active
                                ? 'bg-[#fdf2f4] text-[#d9385a] font-medium'
                                : 'text-[#52525b] hover:bg-[#f5f5f6] hover:text-[#18181b]'
                            }`}
                          >
                            <GripVertical
                              className={`w-3 h-3 shrink-0 -ml-2 transition-all duration-150 ${
                                active
                                  ? 'opacity-0'
                                  : 'opacity-0 group-hover:opacity-100 text-[#c4c4cc] -translate-x-0.5 group-hover:translate-x-0'
                              }`}
                            />
                            <span className="truncate flex-1">{pg.title}</span>
                            {hasPatch && (
                              <span className="w-1.5 h-1.5 rounded-full bg-[#d9385a] shrink-0" />
                            )}
                          </button>
                        );
                      }

                      // Multi-state page -> clean Level 2 Folder + directly visible leaf states
                      const pageActive = isPageActive(pg);
                      return (
                        <div key={pg.id} className="pt-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedPages((prev) => ({ ...prev, [pg.id]: !prev[pg.id] }))
                            }
                            className={`w-full pl-5 pr-2.5 py-[6px] rounded-[8px] text-left text-[12.5px] flex items-center gap-2 transition-all duration-150 active:scale-[0.99] cursor-pointer ${
                              pageActive && pageCollapsed
                                ? 'bg-[#fdf2f4] text-[#d9385a] font-medium'
                                : 'text-[#52525b] hover:bg-[#f5f5f6] hover:text-[#18181b]'
                            }`}
                          >
                            <Folder
                              className={`w-[13.5px] h-[13.5px] stroke-[1.7] shrink-0 ${
                                pageActive && pageCollapsed ? 'text-[#d9385a]' : 'text-[#a1a1aa]'
                              }`}
                            />
                            <span className="truncate">{pg.title}</span>
                          </button>

                          <div
                            className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                              pageCollapsed ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100'
                            }`}
                          >
                            <div className="overflow-hidden">
                              <div className="mt-0.5 space-y-[1px]">
                                {pg.states.map((st) => {
                                  const stActive = st.id === activeStateId;
                                  const hasPatch = Boolean(patchCountByState[st.id]);
                                  return (
                                    <button
                                      key={st.id}
                                      type="button"
                                      onClick={() => activeApp && onSelectState(activeApp.id, st.id)}
                                      className={`group w-full pl-9 pr-2.5 py-[6px] rounded-[8px] text-left text-[12.5px] flex items-center gap-1.5 transition-all duration-150 active:scale-[0.985] cursor-pointer ${
                                        stActive
                                          ? 'bg-[#fdf2f4] text-[#d9385a] font-medium'
                                          : 'text-[#6b7280] hover:bg-[#f5f5f6] hover:text-[#18181b]'
                                      }`}
                                    >
                                      <GripVertical
                                        className={`w-3 h-3 shrink-0 -ml-3.5 transition-all duration-150 ${
                                          stActive
                                            ? 'opacity-0'
                                            : 'opacity-0 group-hover:opacity-100 text-[#c4c4cc] -translate-x-0.5 group-hover:translate-x-0'
                                        }`}
                                      />
                                      <span className="truncate flex-1">{st.label}</span>
                                      {hasPatch && (
                                        <span className="w-1.5 h-1.5 rounded-full bg-[#d9385a] shrink-0" />
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Ultra-Minimal Footer */}
      <div className="h-[38px] px-4 border-t border-[#f1f1f3] flex items-center justify-between text-[11.5px] text-[#a1a1aa] shrink-0">
        <span className="flex items-center gap-1.5">
          {saveStatus === 'saving' && (
            <span className="w-1.5 h-1.5 rounded-full bg-[#3b63f6] animate-pulse" />
          )}
          <span>{totalStates} 个页面态</span>
        </span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={onOpenDiffModal}
            title="变更单与 AI 改源码提示词"
            className="h-6 px-1.5 rounded-md hover:bg-[#f4f4f5] text-[#a1a1aa] hover:text-[#18181b] active:scale-95 flex items-center gap-1 transition-all duration-150 cursor-pointer"
          >
            <FileDiff className="w-3.5 h-3.5" />
            {patches.length > 0 && (
              <span className="text-[10.5px] font-medium text-[#d9385a]">{patches.length}</span>
            )}
          </button>
          <button
            type="button"
            onClick={onOpenExportModal}
            title="导出离线单文件评审包"
            className="h-6 w-6 rounded-md hover:bg-[#f4f4f5] text-[#a1a1aa] hover:text-[#18181b] active:scale-95 flex items-center justify-center transition-all duration-150 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );
};
