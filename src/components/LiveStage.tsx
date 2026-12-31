import React, { useEffect, useRef, useState } from 'react';
import {
  RotateCcw,
  ArrowLeft,
  PanelLeftOpen,
  PanelRightOpen,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  PencilLine,
  EyeOff,
  AlertTriangle,
} from 'lucide-react';
import type {
  AppRegistryItem,
  FlowStep,
  StatePreset,
  ViewMode,
  ViewportSpec,
} from '../types';

interface LiveStageProps {
  apps: AppRegistryItem[];
  activeApp: AppRegistryItem;
  viewport: ViewportSpec;
  onSelectViewport: (vpId: string) => void;
  activePageTitle: string;
  activeState: StatePreset | null;
  activeRouteKey: string;
  viewMode: ViewMode;
  onExitReviseMode: () => void;
  baselineCompare: boolean;
  onToggleBaselineCompare: () => void;
  showHiddenGhosts: boolean;
  onToggleShowHiddenGhosts: () => void;
  showNoteBadges: boolean;
  onToggleShowNoteBadges: () => void;
  iframeRefs: React.MutableRefObject<Record<string, HTMLIFrameElement | null>>;
  onIframeLoad: (appId: string) => void;
  onReloadState: () => void;
  cameFromFlowStep: { flowTitle: string; step: FlowStep } | null;
  onReturnToFlow: () => void;
  offlineDemoHtml?: Record<string, string>;
  demoStatus: Record<string, { ready: boolean; sizeKB: number }>;
  leftOpen: boolean;
  onOpenLeft: () => void;
  rightOpen: boolean;
  onOpenRight: () => void;
  onToggleFocusCanvas: () => void;
  isVisible: boolean;
}

export const LiveStage: React.FC<LiveStageProps> = ({
  apps,
  activeApp,
  viewport,
  onSelectViewport,
  activePageTitle,
  activeState,
  activeRouteKey,
  viewMode,
  onExitReviseMode,
  baselineCompare,
  onToggleBaselineCompare,
  showHiddenGhosts,
  onToggleShowHiddenGhosts,
  showNoteBadges,
  onToggleShowNoteBadges,
  iframeRefs,
  onIframeLoad,
  onReloadState,
  cameFromFlowStep,
  onReturnToFlow,
  offlineDemoHtml,
  demoStatus,
  leftOpen,
  onOpenLeft,
  rightOpen,
  onOpenRight,
  onToggleFocusCanvas,
  isVisible,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [fitScale, setFitScale] = useState(1);
  const [zoomMode, setZoomMode] = useState<'fit' | '75' | '100'>('fit');
  const [transitionTick, setTransitionTick] = useState(0);

  useEffect(() => {
    setTransitionTick((t) => t + 1);
  }, [activeApp?.id, activeState?.id]);

  const chromeH = 66; // macOS tab bar (34px) + URL bar (32px)

  useEffect(() => {
    if (!isVisible) return;
    const el = containerRef.current;
    if (!el) return;
    const recalc = () => {
      if (el.clientWidth < 100 || el.clientHeight < 100) return;
      const padX = viewport.frame === 'browser' ? 28 : 36;
      const padY = 28;
      const availW = Math.max(300, el.clientWidth - padX);
      const availH = Math.max(300, el.clientHeight - padY - chromeH);
      const scaleW = availW / viewport.width;
      const scaleH = availH / viewport.height;
      setFitScale(Math.min(1, Number(Math.min(scaleW, scaleH).toFixed(3))));
    };
    recalc();
    const rafId = requestAnimationFrame(recalc);
    const ro = new ResizeObserver(recalc);
    ro.observe(el);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [viewport.width, viewport.height, viewport.frame, leftOpen, rightOpen, isVisible]);

  const effectiveScale = zoomMode === 'fit' ? fitScale : zoomMode === '75' ? 0.75 : 1;
  const cycleZoomMode = () =>
    setZoomMode((cur) => (cur === 'fit' ? '75' : cur === '75' ? '100' : 'fit'));
  const isReady = Boolean(offlineDemoHtml?.[activeApp.id] || demoStatus?.[activeApp.id]?.ready);
  const simulatedUrl = `/${activeApp.id}/${activeRouteKey}${activeState ? `?state=${activeState.id}` : ''}`;
  const isFocused = !leftOpen && !rightOpen;

  return (
    <main className="flex-1 h-full bg-[#f4f5f7] relative flex flex-col min-w-0 overflow-hidden">
      {/* Floating reopen sidebar buttons (only visible when collapsed) */}
      {!leftOpen && (
        <button
          type="button"
          onClick={onOpenLeft}
          title="展开左侧导航"
          className="absolute top-3 left-3 z-20 w-8 h-8 rounded-lg bg-white border border-[#e5e7eb] shadow-sm text-[#4b5563] hover:text-[#111827] flex items-center justify-center cursor-pointer"
        >
          <PanelLeftOpen className="w-4 h-4" />
        </button>
      )}
      {!rightOpen && (
        <button
          type="button"
          onClick={onOpenRight}
          title="展开右侧检查器"
          className="absolute top-3 right-3 z-20 w-8 h-8 rounded-lg bg-white border border-[#e5e7eb] shadow-sm text-[#4b5563] hover:text-[#111827] flex items-center justify-center cursor-pointer"
        >
          <PanelRightOpen className="w-4 h-4" />
        </button>
      )}

      {/* Clean Non-Overlapping Flow Return Strip */}
      {cameFromFlowStep && (
        <div className="shrink-0 pt-2.5 pb-0.5 px-3 flex items-center justify-center z-20">
          <button
            type="button"
            onClick={onReturnToFlow}
            className="h-7 px-3 rounded-full bg-white border border-[#e5e7eb] shadow-[0_2px_8px_rgba(15,23,42,0.06)] text-[11.5px] font-medium text-[#111827] hover:text-[#e11d48] hover:border-[#fecdd3] flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>
              返回流程图 · 步骤 {cameFromFlowStep.step.stepNum} {cameFromFlowStep.step.title}
            </span>
          </button>
        </div>
      )}

      {/* Canvas Container */}
      <div
        ref={containerRef}
        className="flex-1 overflow-auto flex p-3.5 min-h-0"
      >
        {!isReady ? (
          <div className="m-auto max-w-sm bg-white border border-[#e5e7eb] rounded-2xl p-6 shadow-sm text-center space-y-2">
            <AlertTriangle className="w-7 h-7 text-amber-500 mx-auto" />
            <div className="text-[13.5px] font-semibold text-[#111827]">当前端 Demo 尚未同步</div>
            <p className="text-[12px] text-[#6b7280] leading-relaxed">
              请在工作台目录运行 <code className="px-1.5 py-0.5 rounded bg-[#f3f4f6]">npm run sync:demos</code> 后刷新。
            </p>
          </div>
        ) : (
          <div
            className="m-auto"
            style={{
              width: Math.round(viewport.width * effectiveScale),
              height: Math.round((viewport.height + chromeH) * effectiveScale),
              position: 'relative',
              flexShrink: 0,
              overflow: 'visible',
              transition: 'width 160ms ease, height 160ms ease',
            }}
          >
            <div
              style={{
                width: viewport.width,
                transform: `scale(${effectiveScale})`,
                transformOrigin: 'top left',
                transition: 'transform 160ms ease',
              }}
              className="rounded-[12px] overflow-hidden bg-white border border-[#e1e4ea] shadow-[0_14px_40px_rgba(15,23,42,0.08)]"
            >
              {/* macOS Browser Tab Bar (Exact Showcase framing) */}
              <div className="h-[34px] bg-[#f1f3f6] border-b border-[#e5e7eb] px-3 flex items-center justify-between gap-2 select-none">
                <div className="flex items-center gap-2.5 min-w-0 flex-1 overflow-hidden">
                  <div className="flex items-center gap-[6px] shrink-0">
                    <span className="w-[10px] h-[10px] rounded-full bg-[#ff5f56]" />
                    <span className="w-[10px] h-[10px] rounded-full bg-[#ffbd2e]" />
                    <span className="w-[10px] h-[10px] rounded-full bg-[#27c93f]" />
                  </div>
                  <div className="h-[26px] mt-[8px] px-2.5 rounded-t-[8px] bg-white border-t border-x border-[#e5e7eb] flex items-center gap-1.5 text-[11px] font-medium text-[#374151] min-w-0 max-w-full overflow-hidden">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#e11d48] shrink-0" />
                    <span className="truncate">
                      {activePageTitle}
                      {activeState ? ` · ${activeState.label}` : ''}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {activeApp.viewports.length > 1 && (
                    <div className="flex items-center gap-0.5 bg-[#e6e9ef]/70 p-0.5 rounded-md">
                      {activeApp.viewports.map((vp) => (
                        <button
                          key={vp.id}
                          type="button"
                          onClick={() => onSelectViewport(vp.id)}
                          className={`px-1.5 h-5 rounded text-[10px] font-medium cursor-pointer transition-colors ${
                            vp.id === viewport.id
                              ? 'bg-white text-[#111827] shadow-2xs'
                              : 'text-[#6b7280] hover:text-[#111827]'
                          }`}
                        >
                          {vp.label.split(' ')[0]}
                        </button>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={cycleZoomMode}
                    title="循环切换缩放：自适应 → 75% → 100%"
                    className="h-5 px-1.5 rounded text-[10px] font-mono text-[#6b7280] hover:bg-white hover:text-[#111827] cursor-pointer"
                  >
                    {Math.round(effectiveScale * 100)}%
                  </button>
                  <button
                    type="button"
                    onClick={onToggleFocusCanvas}
                    title={isFocused ? '恢复两侧栏' : '专注大画布（收起两侧栏）'}
                    className="w-5 h-5 rounded text-[#6b7280] hover:bg-white hover:text-[#111827] flex items-center justify-center cursor-pointer"
                  >
                    {isFocused ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
                  </button>
                </div>
              </div>

              {/* macOS Browser URL Bar */}
              <div className="h-[32px] bg-white border-b border-[#efefef] px-2.5 flex items-center gap-2 select-none relative overflow-hidden">
                {transitionTick > 0 && (
                  <div
                    key={transitionTick}
                    className="animate-wb-sweep pointer-events-none absolute bottom-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#e11d48]/70 to-transparent"
                  />
                )}
                <div className="flex items-center gap-0.5 text-[#9ca3af] shrink-0">
                  <span className="w-5 h-5 flex items-center justify-center opacity-45">
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </span>
                  <span className="w-5 h-5 flex items-center justify-center opacity-45">
                    <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                  <button
                    type="button"
                    onClick={onReloadState}
                    title="重置当前页面状态"
                    className="w-5 h-5 rounded hover:bg-[#f3f4f6] active:scale-90 text-[#6b7280] hover:text-[#111827] flex items-center justify-center transition-all duration-150 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                </div>
                <div className="flex-1 h-[22px] px-2.5 rounded-full bg-[#f4f5f7] flex items-center text-[10.5px] font-mono text-[#6b7280] truncate">
                  {simulatedUrl}
                </div>
              </div>

              {/* Keep-Alive Multi-App Iframe Stage (0ms flicker-free switching) */}
              <div
                className="relative bg-white overflow-hidden"
                style={{ width: viewport.width, height: viewport.height }}
              >
                {transitionTick > 1 && (
                  <div
                    key={`veil-${transitionTick}`}
                    className="animate-wb-veil pointer-events-none absolute inset-0 z-10 bg-white"
                  />
                )}
                {apps.map((appItem) => {
                  const isActive = appItem.id === activeApp.id;
                  const htmlSrc = offlineDemoHtml?.[appItem.id];
                  const ready = Boolean(htmlSrc || demoStatus?.[appItem.id]?.ready);
                  if (!ready) return null;
                  return (
                    <iframe
                      key={appItem.id}
                      ref={(el) => {
                        iframeRefs.current[appItem.id] = el;
                      }}
                      title={appItem.name}
                      src={htmlSrc ? undefined : appItem.iframeUrl}
                      srcDoc={htmlSrc || undefined}
                      onLoad={() => onIframeLoad(appItem.id)}
                      style={{
                        width: viewport.width,
                        height: viewport.height,
                        border: 0,
                        display: isActive ? 'block' : 'none',
                      }}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Floating Showcase-style dark charcoal bottom hint bar (only in Revise or Baseline Compare) */}
      {(viewMode === 'revise' || baselineCompare) && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 max-w-[calc(100%-24px)] flex items-center gap-2 px-3 h-7.5 rounded-full bg-[#18181b]/92 text-white text-[11px] shadow-[0_8px_24px_rgba(15,23,42,0.22)] overflow-hidden">
          {baselineCompare ? (
            <>
              <span className="flex items-center gap-1.5 text-amber-300 font-medium truncate">
                <EyeOff className="w-3.5 h-3.5 shrink-0" />
                <span>基线对照中（已隐藏修改）</span>
              </span>
              <button
                type="button"
                onClick={onToggleBaselineCompare}
                className="px-2 py-0.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-[10.5px] cursor-pointer shrink-0"
              >
                恢复修订版
              </button>
            </>
          ) : (
            <>
              <span className="flex items-center gap-1 text-rose-300 font-medium truncate">
                <PencilLine className="w-3 h-3 shrink-0" />
                <span>点击画布元素改文案/隐藏/挂批注</span>
              </span>
              <label className="flex items-center gap-1 cursor-pointer text-white/80 hover:text-white shrink-0">
                <input
                  type="checkbox"
                  checked={showHiddenGhosts}
                  onChange={onToggleShowHiddenGhosts}
                  className="accent-rose-500"
                />
                <span>占位</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer text-white/80 hover:text-white shrink-0">
                <input
                  type="checkbox"
                  checked={showNoteBadges}
                  onChange={onToggleShowNoteBadges}
                  className="accent-rose-500"
                />
                <span>编号</span>
              </label>
              <button
                type="button"
                onClick={onExitReviseMode}
                className="px-2 py-0.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-[10.5px] cursor-pointer shrink-0"
              >
                完成
              </button>
            </>
          )}
        </div>
      )}
    </main>
  );
};
