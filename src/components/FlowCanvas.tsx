import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  FileText,
  GitBranch,
  Home,
  LayoutGrid,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  ZoomIn,
  ZoomOut,
  Maximize,
  ChevronRight,
} from 'lucide-react';
import type {
  AppRegistryItem,
  AppStatesManifest,
  FlowDefinition,
  FlowStep,
  StatePreset,
} from '../types';

interface FlowCanvasProps {
  flows: FlowDefinition[];
  activeFlow: FlowDefinition | null;
  onSelectFlow: (flowId: string) => void;
  apps: AppRegistryItem[];
  statesByApp: Record<string, AppStatesManifest>;
  onBackToPageView: () => void;
  onJumpToLiveStep: (step: FlowStep) => void;
  offlineDemoHtml?: Record<string, string>;
  demoStatus: Record<string, { ready: boolean; sizeKB: number }>;
  highlightedStepId?: string | null;
}

function findPreset(
  statesByApp: Record<string, AppStatesManifest>,
  appId: string,
  stateId: string
): StatePreset | null {
  const m = statesByApp[appId];
  if (!m) return null;
  for (const mod of m.modules) {
    for (const pg of mod.pages) {
      const hit = pg.states.find((s) => s.id === stateId);
      if (hit) return hit;
    }
  }
  return null;
}

/* ---------- Deterministic Card Geometry ---------- */
const HEADER_H = 24;
const CHROME_H = 20;
const CAPTION_H = 40;
const H_GAP = 124;
const ROW_GAP = 48;
const DIAMOND_SIZE = 74; // rotated square diagonal ≈ 104px
const DECISION_CARD_W = 198;

function getStepGeom(step: FlowStep) {
  const aspect = step.cardAspect || (step.appId === 'admin' ? 'pc' : 'mobile');
  const isPc = aspect === 'pc';
  const nativeW = isPc ? 1240 : 412;
  const nativeH = 820;
  const cardW = isPc ? 344 : 196;
  const scale = Number((cardW / nativeW).toFixed(4));
  const previewH = Math.round(nativeH * scale);
  const frameH = CHROME_H + previewH;
  const anchorOffsetY = HEADER_H + Math.round(frameH / 2);
  const totalH = HEADER_H + frameH + CAPTION_H;
  return { isPc, nativeW, nativeH, cardW, scale, previewH, frameH, anchorOffsetY, totalH };
}

interface PlacedStep {
  key: string;
  step: FlowStep;
  branchId: string | null; // null = shared spine
  x: number;
  y: number;
  w: number;
  h: number;
  anchorY: number;
}

interface PlacedEdge {
  id: string;
  d: string;
  branchId: string | null;
  fromKey?: string;
  toKey?: string;
  label?: string;
  labelX?: number;
  labelY?: number;
  arrow?: boolean;
}

interface FlowLayout {
  nodes: PlacedStep[];
  edges: PlacedEdge[];
  diamond?: { x: number; y: number; cx: number; cy: number; title: string };
  decisionCard?: { x: number; y: number; w: number; h: number; cy: number };
  width: number;
  height: number;
  firstAnchorY: number;
}

function buildOrthogonalPath(points: [number, number][], radius = 8): string {
  if (points.length < 2) return '';
  if (points.length === 2) {
    return `M ${points[0][0]} ${points[0][1]} L ${points[1][0]} ${points[1][1]}`;
  }
  let d = `M ${points[0][0]} ${points[0][1]}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    const [x2, y2] = points[i + 1];
    const dx1 = x1 - x0;
    const dy1 = y1 - y0;
    const dx2 = x2 - x1;
    const dy2 = y2 - y1;
    const len1 = Math.hypot(dx1, dy1);
    const len2 = Math.hypot(dx2, dy2);
    if (len1 < 1 || len2 < 1) {
      d += ` L ${x1} ${y1}`;
      continue;
    }
    const r = Math.min(radius, len1 / 2, len2 / 2);
    const bx = x1 - (dx1 / len1) * r;
    const by = y1 - (dy1 / len1) * r;
    const ax = x1 + (dx2 / len2) * r;
    const ay = y1 + (dy2 / len2) * r;
    d += ` L ${bx} ${by} Q ${x1} ${y1} ${ax} ${ay}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last[0]} ${last[1]}`;
  return d;
}

function buildFlowLayout(
  flow: FlowDefinition,
  tiled: boolean,
  activeBranchId: string
): FlowLayout {
  const PAD = 56;
  const nodes: PlacedStep[] = [];
  const edges: PlacedEdge[] = [];

  const activeBranch =
    flow.decision?.branches.find((b) => b.id === activeBranchId) ||
    flow.decision?.branches[0] ||
    null;

  // ---------- FOLDED MODE (Interactive single path + cobalt Decision card) ----------
  if (!tiled || !flow.decision) {
    const allVisible = [
      ...flow.steps,
      ...(activeBranch?.steps || []),
      ...(flow.afterSteps || []),
    ];
    const maxAnchor = Math.max(...allVisible.map((s) => getStepGeom(s).anchorOffsetY), 160);
    const maxBelow = Math.max(
      ...allVisible.map((s) => {
        const g = getStepGeom(s);
        return g.totalH - g.anchorOffsetY;
      }),
      180
    );
    const centerY = PAD + maxAnchor;
    let cursorX = PAD;
    let prevRightX: number | null = null;
    let prevEdgeLabel: string | undefined;
    let prevKey: string | undefined;

    const pushStep = (st: FlowStep, branchId: string | null) => {
      const g = getStepGeom(st);
      const node: PlacedStep = {
        key: st.id,
        step: st,
        branchId,
        x: cursorX,
        y: centerY - g.anchorOffsetY,
        w: g.cardW,
        h: g.totalH,
        anchorY: centerY,
      };
      if (prevRightX !== null) {
        const x1 = prevRightX;
        const x2 = node.x - 2;
        edges.push({
          id: `e-${prevKey}-${node.key}`,
          d: buildOrthogonalPath([[x1, centerY], [x2, centerY]]),
          branchId,
          fromKey: prevKey,
          toKey: node.key,
          label: prevEdgeLabel,
          labelX: (x1 + x2) / 2,
          labelY: centerY,
          arrow: true,
        });
      }
      nodes.push(node);
      prevRightX = node.x + node.w;
      prevEdgeLabel = st.edgeLabelOut;
      prevKey = node.key;
      cursorX = node.x + node.w + H_GAP;
    };

    for (const st of flow.steps) pushStep(st, null);

    let decisionCard: FlowLayout['decisionCard'];
    if (flow.decision && activeBranch) {
      const decH = 44 + flow.decision.branches.length * 36;
      const decX = cursorX;
      const decY = centerY - Math.round(decH / 2);
      decisionCard = { x: decX, y: decY, w: DECISION_CARD_W, h: decH, cy: centerY };

      if (prevRightX !== null) {
        const x1 = prevRightX;
        const x2 = decX - 2;
        edges.push({
          id: `e-${prevKey}-dec`,
          d: buildOrthogonalPath([[x1, centerY], [x2, centerY]]),
          branchId: null,
          fromKey: prevKey,
          toKey: 'decision',
          label: prevEdgeLabel,
          labelX: (x1 + x2) / 2,
          labelY: centerY,
          arrow: true,
        });
      }
      prevRightX = decX + DECISION_CARD_W;
      prevEdgeLabel = undefined;
      prevKey = 'decision';
      cursorX = decX + DECISION_CARD_W + 84;

      for (const st of activeBranch.steps) pushStep(st, activeBranch.id);
    }

    for (const st of flow.afterSteps || []) pushStep(st, null);

    const width = Math.max(cursorX - H_GAP + PAD, 640);
    const height = centerY + maxBelow + PAD;
    return { nodes, edges, decisionCard, width, height, firstAnchorY: centerY };
  }

  // ---------- TILED MODE (Cynthia Showcase orthogonal flowchart + ◇ Diamond) ----------
  const branches = flow.decision.branches;

  // Measure each branch row height & anchor offset
  const rowMetrics = branches.map((br) => {
    const anchor = Math.max(...br.steps.map((s) => getStepGeom(s).anchorOffsetY), 150);
    const below = Math.max(
      ...br.steps.map((s) => {
        const g = getStepGeom(s);
        return g.totalH - g.anchorOffsetY;
      }),
      160
    );
    return { anchor, below, totalH: anchor + below };
  });

  // Ensure row 0 has enough top room for pre-steps and after-steps sharing mainCenterY
  const preMaxAnchor = Math.max(
    ...flow.steps.map((s) => getStepGeom(s).anchorOffsetY),
    ...(flow.afterSteps || []).map((s) => getStepGeom(s).anchorOffsetY),
    rowMetrics[0]?.anchor || 150
  );
  const preMaxBelow = Math.max(
    ...flow.steps.map((s) => {
      const g = getStepGeom(s);
      return g.totalH - g.anchorOffsetY;
    }),
    ...(flow.afterSteps || []).map((s) => {
      const g = getStepGeom(s);
      return g.totalH - g.anchorOffsetY;
    }),
    rowMetrics[0]?.below || 160
  );

  // Stack row centerlines
  const rowCenterY: number[] = [];
  let rowCursorY = PAD + preMaxAnchor;
  branches.forEach((_, idx) => {
    if (idx === 0) {
      rowCenterY.push(rowCursorY);
      rowCursorY += Math.max(rowMetrics[0].below, preMaxBelow) + ROW_GAP;
    } else {
      const cy = rowCursorY + rowMetrics[idx].anchor;
      rowCenterY.push(cy);
      rowCursorY = cy + rowMetrics[idx].below + ROW_GAP;
    }
  });

  const mainCenterY = rowCenterY[0];
  let cursorX = PAD;
  let prevRightX: number | null = null;
  let prevEdgeLabel: string | undefined;
  let prevKey: string | undefined;

  // 1. Pre-decision shared spine steps along mainCenterY
  for (const st of flow.steps) {
    const g = getStepGeom(st);
    const node: PlacedStep = {
      key: st.id,
      step: st,
      branchId: null,
      x: cursorX,
      y: mainCenterY - g.anchorOffsetY,
      w: g.cardW,
      h: g.totalH,
      anchorY: mainCenterY,
    };
    if (prevRightX !== null) {
      const x1 = prevRightX;
      const x2 = node.x - 2;
      edges.push({
        id: `e-${prevKey}-${node.key}`,
        d: buildOrthogonalPath([[x1, mainCenterY], [x2, mainCenterY]]),
        branchId: null,
        fromKey: prevKey,
        toKey: node.key,
        label: prevEdgeLabel,
        labelX: (x1 + x2) / 2,
        labelY: mainCenterY,
        arrow: true,
      });
    }
    nodes.push(node);
    prevRightX = node.x + node.w;
    prevEdgeLabel = st.edgeLabelOut;
    prevKey = node.key;
    cursorX = node.x + node.w + H_GAP;
  }

  // 2. Diamond Decision Node ◇ right on mainCenterY
  const diamondHalf = Math.round((DIAMOND_SIZE * Math.SQRT2) / 2); // ~52px
  const diamondCx = cursorX + diamondHalf;
  const diamondCy = mainCenterY;
  const diamond = {
    x: diamondCx - Math.round(DIAMOND_SIZE / 2),
    y: diamondCy - Math.round(DIAMOND_SIZE / 2),
    cx: diamondCx,
    cy: diamondCy,
    title: flow.decision.title.replace(/^决策点[：:]\s*/, ''),
  };

  if (prevRightX !== null) {
    const x1 = prevRightX;
    const x2 = diamondCx - diamondHalf - 2;
    edges.push({
      id: `e-${prevKey}-diamond`,
      d: buildOrthogonalPath([[x1, mainCenterY], [x2, mainCenterY]]),
      branchId: null,
      fromKey: prevKey,
      toKey: 'diamond',
      label: prevEdgeLabel,
      labelX: (x1 + x2) / 2,
      labelY: mainCenterY,
      arrow: true,
    });
  }

  // 3. Parallel Orthogonal Branches
  const branchStartX = diamondCx + diamondHalf + 188;
  const branchTails: { branchId: string; rightX: number; y: number; key: string; label?: string }[] = [];
  let maxBranchRightX = branchStartX;

  branches.forEach((br, idx) => {
    const cy = rowCenterY[idx];
    let bx = branchStartX;
    let bPrevRight: number | null = null;
    let bPrevLabel: string | undefined;
    let bPrevKey: string | undefined;

    br.steps.forEach((st, sIdx) => {
      const g = getStepGeom(st);
      const node: PlacedStep = {
        key: st.id,
        step: st,
        branchId: br.id,
        x: bx,
        y: cy - g.anchorOffsetY,
        w: g.cardW,
        h: g.totalH,
        anchorY: cy,
      };
      nodes.push(node);

      if (sIdx === 0) {
        if (idx === 0) {
          // Primary branch goes straight out right corner of ◇
          const x1 = diamondCx + diamondHalf;
          const x2 = node.x - 2;
          edges.push({
            id: `e-diamond-${br.id}`,
            d: buildOrthogonalPath([[x1, diamondCy], [x2, cy]]),
            branchId: br.id,
            fromKey: 'diamond',
            toKey: node.key,
            label: br.label,
            labelX: (x1 + x2) / 2,
            labelY: cy,
            arrow: true,
          });
        } else {
          // Secondary branches drop straight down from bottom corner of ◇ and turn 90° right!
          const startY = diamondCy + diamondHalf;
          const x2 = node.x - 2;
          edges.push({
            id: `e-diamond-${br.id}`,
            d: buildOrthogonalPath([
              [diamondCx, startY],
              [diamondCx, cy],
              [x2, cy],
            ]),
            branchId: br.id,
            fromKey: 'diamond',
            toKey: node.key,
            label: br.label,
            labelX: diamondCx + (x2 - diamondCx) * 0.56,
            labelY: cy,
            arrow: true,
          });
        }
      } else if (bPrevRight !== null) {
        const x1 = bPrevRight;
        const x2 = node.x - 2;
        edges.push({
          id: `e-${bPrevKey}-${node.key}`,
          d: buildOrthogonalPath([[x1, cy], [x2, cy]]),
          branchId: br.id,
          fromKey: bPrevKey,
          toKey: node.key,
          label: bPrevLabel,
          labelX: (x1 + x2) / 2,
          labelY: cy,
          arrow: true,
        });
      }

      bPrevRight = node.x + node.w;
      bPrevLabel = st.edgeLabelOut;
      bPrevKey = node.key;
      bx = node.x + node.w + H_GAP;
    });

    if (bPrevRight !== null && bPrevKey) {
      maxBranchRightX = Math.max(maxBranchRightX, bPrevRight);
      branchTails.push({
        branchId: br.id,
        rightX: bPrevRight,
        y: cy,
        key: bPrevKey,
        label: bPrevLabel,
      });
    }
  });

  // 4. Orthogonal Merge Bus back into afterSteps (on mainCenterY)
  let finalRightX = maxBranchRightX;
  if (flow.afterSteps && flow.afterSteps.length > 0) {
    const mergeBusX = maxBranchRightX + 112;
    let ax = mergeBusX + 68;

    const firstAfter = flow.afterSteps[0];
    const firstAfterKey = firstAfter.id;

    // Draw orthogonal merge lines from every branch tail into mergeBusX -> firstAfter
    branchTails.forEach((tail, idx) => {
      if (idx === 0) {
        edges.push({
          id: `e-merge-${tail.branchId}`,
          d: buildOrthogonalPath([
            [tail.rightX, tail.y],
            [ax - 2, mainCenterY],
          ]),
          branchId: tail.branchId,
          fromKey: tail.key,
          toKey: firstAfterKey,
          label: tail.label,
          labelX: (tail.rightX + mergeBusX) / 2,
          labelY: tail.y,
          arrow: true,
        });
      } else {
        edges.push({
          id: `e-merge-${tail.branchId}`,
          d: buildOrthogonalPath([
            [tail.rightX, tail.y],
            [mergeBusX, tail.y],
            [mergeBusX, mainCenterY],
            [ax - 2, mainCenterY],
          ]),
          branchId: tail.branchId,
          fromKey: tail.key,
          toKey: firstAfterKey,
          label: tail.label,
          labelX: (tail.rightX + mergeBusX) / 2,
          labelY: tail.y,
          arrow: false,
        });
      }
    });

    let aPrevRight: number | null = null;
    let aPrevLabel: string | undefined;
    let aPrevKey: string | undefined;

    for (const st of flow.afterSteps) {
      const g = getStepGeom(st);
      const node: PlacedStep = {
        key: st.id,
        step: st,
        branchId: null,
        x: ax,
        y: mainCenterY - g.anchorOffsetY,
        w: g.cardW,
        h: g.totalH,
        anchorY: mainCenterY,
      };
      if (aPrevRight !== null) {
        const x1 = aPrevRight;
        const x2 = node.x - 2;
        edges.push({
          id: `e-${aPrevKey}-${node.key}`,
          d: buildOrthogonalPath([[x1, mainCenterY], [x2, mainCenterY]]),
          branchId: null,
          fromKey: aPrevKey,
          toKey: node.key,
          label: aPrevLabel,
          labelX: (x1 + x2) / 2,
          labelY: mainCenterY,
          arrow: true,
        });
      }
      nodes.push(node);
      aPrevRight = node.x + node.w;
      aPrevLabel = st.edgeLabelOut;
      aPrevKey = node.key;
      ax = node.x + node.w + H_GAP;
    }
    if (aPrevRight !== null) finalRightX = aPrevRight;
  }

  const width = finalRightX + PAD;
  const height = rowCursorY - ROW_GAP + PAD;
  return { nodes, edges, diamond, width, height, firstAnchorY: mainCenterY };
}

/* ---------- Live Mini Screen Card ---------- */
interface MiniScreenCardProps {
  step: FlowStep;
  app: AppRegistryItem | undefined;
  preset: StatePreset | null;
  offlineHtml?: string;
  demoReady: boolean;
  highlighted?: boolean;
  dimmed?: boolean;
  onHoverChange: (hovered: boolean) => void;
  onOpenLive: () => void;
}

const MiniScreenCard: React.FC<MiniScreenCardProps> = React.memo(({
  step,
  app,
  preset,
  offlineHtml,
  demoReady,
  highlighted,
  dimmed,
  onHoverChange,
  onOpenLive,
}) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const g = getStepGeom(step);
  const canRenderIframe = Boolean(app && (demoReady || offlineHtml));

  const pushState = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win || !preset) return;
    win.postMessage(
      {
        type: 'WB_APPLY_STATE',
        stateId: preset.id,
        payload: preset.payload,
        flowThumb: true,
      },
      '*'
    );
  }, [preset]);

  useEffect(() => {
    const t = window.setTimeout(pushState, 180);
    return () => window.clearTimeout(t);
  }, [pushState, step.stateId]);

  return (
    <div
      style={{ width: g.cardW }}
      onMouseEnter={() => onHoverChange(true)}
      onMouseLeave={() => onHoverChange(false)}
      className={`group select-none transition-all duration-150 ${
        dimmed ? 'opacity-45' : 'opacity-100'
      }`}
    >
      {/* Card Header */}
      <div className="h-[24px] flex items-center justify-between gap-1.5 pb-1 px-0.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="w-[17px] h-[17px] rounded-full bg-[#18181b] text-white text-[10px] font-semibold inline-flex items-center justify-center shrink-0">
            {step.stepNum}
          </span>
          <span className="text-[12px] font-semibold text-[#18181b] truncate">{step.title}</span>
          <span className="text-[11px] text-[#a1a1aa] truncate">· {step.stateLabel}</span>
        </div>
        <button
          type="button"
          data-flow-card-click="true"
          onClick={onOpenLive}
          title="进入实机交互页"
          className="w-5 h-5 rounded hover:bg-[#fdf2f4] text-[#a1a1aa] group-hover:text-[#d9385a] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
        >
          <ArrowUpRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Mini Browser Card */}
      <div
        data-flow-card-click="true"
        onClick={onOpenLive}
        className={`rounded-[10px] overflow-hidden bg-white border cursor-pointer transition-all duration-150 group-hover:-translate-y-0.5 active:scale-[0.99] ${
          highlighted
            ? 'border-[#d9385a] ring-2 ring-[#fbcfe8] shadow-[0_10px_28px_rgba(217,56,90,0.14)]'
            : 'border-[#e4e6ec] shadow-[0_4px_16px_rgba(15,23,42,0.06)] group-hover:border-[#3b82f6]/60 group-hover:shadow-[0_10px_26px_rgba(37,99,235,0.12)]'
        }`}
      >
        <div className="h-[20px] bg-[#f7f7f9] border-b border-[#eff0f3] px-2 flex items-center gap-1.5">
          <span className="w-[5.5px] h-[5.5px] rounded-full bg-[#ff5f56]" />
          <span className="w-[5.5px] h-[5.5px] rounded-full bg-[#ffbd2e]" />
          <span className="w-[5.5px] h-[5.5px] rounded-full bg-[#27c93f]" />
          <span className="ml-1 text-[9px] font-mono text-[#a1a1aa] truncate">
            /{step.appId}/{step.stateId}
          </span>
        </div>

        <div
          className="relative overflow-hidden bg-white"
          style={{ width: g.cardW, height: g.previewH }}
        >
          {canRenderIframe ? (
            <iframe
              ref={iframeRef}
              title={`${step.title} - ${step.stateLabel}`}
              src={offlineHtml ? undefined : app?.iframeUrl}
              srcDoc={offlineHtml || undefined}
              onLoad={() => {
                pushState();
                window.setTimeout(pushState, 220);
                window.setTimeout(pushState, 520);
              }}
              tabIndex={-1}
              style={{
                width: g.nativeW,
                height: g.nativeH,
                transform: `scale(${g.scale})`,
                transformOrigin: 'top left',
                border: 0,
                pointerEvents: 'none',
                display: 'block',
              }}
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center px-4 text-center bg-[#fafafa] gap-1.5">
              <span className="px-2 py-0.5 rounded-full bg-[#eff6ff] border border-[#bfdbfe] text-[#2563eb] text-[10px] font-medium">
                {step.appId === 'admin' ? 'PC 管理后台端' : '用户端小程序'}
              </span>
              <span className="text-[12px] font-semibold text-[#3f3f46]">{step.title}</span>
              <span className="text-[10.5px] text-[#71717a]">{step.stateLabel}</span>
              <span className="text-[10px] text-[#a1a1aa] mt-0.5">
                双端完整版可实机预览
              </span>
            </div>
          )}

          {canRenderIframe && (
            <div className="absolute inset-0 bg-[#18181b]/0 group-hover:bg-[#18181b]/[0.025] transition-colors flex items-end justify-end p-2">
              <span className="opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-150 px-2 py-0.5 rounded-full bg-[#18181b]/88 text-white text-[10px] font-medium shadow-sm">
                点击进实机 ↗
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Caption */}
      <p className="mt-1.5 px-0.5 text-[10.5px] text-[#71717a] leading-[1.45] line-clamp-2 h-[32px]">
        {step.caption}
      </p>
    </div>
  );
});

/* ---------- Main Interactive Flow Canvas ---------- */
export const FlowCanvas: React.FC<FlowCanvasProps> = ({
  flows,
  activeFlow,
  onSelectFlow,
  apps,
  statesByApp,
  onBackToPageView,
  onJumpToLiveStep,
  offlineDemoHtml,
  demoStatus,
  highlightedStepId,
}) => {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [tiled, setTiled] = useState(false);
  const [selectedBranchByFlow, setSelectedBranchByFlow] = useState<Record<string, string>>({});
  const [hoveredBranchId, setHoveredBranchId] = useState<string | null>(null);
  const [hoveredNodeKey, setHoveredNodeKey] = useState<string | null>(null);

  const [cam, setCam] = useState({ x: 24, y: 36, scale: 0.82 });
  const [smoothCam, setSmoothCam] = useState(false);
  const [dragging, setDragging] = useState(false);

  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const camRef = useRef(cam);
  camRef.current = cam;
  const dragStateRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, origX: 0, origY: 0 });
  const suppressNextClickRef = useRef(false);

  const appMap = useMemo(() => new Map(apps.map((a) => [a.id, a])), [apps]);

  const activeBranchId = useMemo(() => {
    if (!activeFlow?.decision) return '';
    return selectedBranchByFlow[activeFlow.id] || activeFlow.decision.defaultBranchId;
  }, [activeFlow, selectedBranchByFlow]);

  const layout = useMemo(() => {
    if (!activeFlow) return null;
    return buildFlowLayout(activeFlow, tiled, activeBranchId);
  }, [activeFlow, tiled, activeBranchId]);

  const countFlowPages = (fl: FlowDefinition) => {
    const branchMax = fl.decision
      ? Math.max(...fl.decision.branches.map((b) => b.steps.length), 0)
      : 0;
    return fl.steps.length + branchMax + (fl.afterSteps?.length || 0);
  };

  const clampScale = (s: number) => Math.min(1.4, Math.max(0.14, Number(s.toFixed(3))));

  /* Smooth camera glide to start (Step 1 comfortably on left) */
  const goToStart = useCallback(
    (animate = true) => {
      const wrap = canvasWrapRef.current;
      if (!wrap || !layout) return;
      const wrapW = wrap.clientWidth;
      const wrapH = wrap.clientHeight;
      const fitH = (wrapH - 92) / Math.max(layout.height, 260);
      const nextScale = tiled
        ? clampScale(Math.min(0.66, Math.max(0.42, fitH)))
        : clampScale(Math.min(0.84, Math.max(0.58, fitH)));
      const renderedW = layout.width * nextScale;
      const renderedH = layout.height * nextScale;
      const nextX = renderedW <= wrapW - 48 ? Math.round((wrapW - renderedW) / 2) : 16;
      const nextY = tiled
        ? Math.max(12, Math.round((wrapH - renderedH) / 2))
        : Math.max(20, Math.round(wrapH / 2 - layout.firstAnchorY * nextScale));

      setSmoothCam(animate);
      setCam({ x: nextX, y: nextY, scale: nextScale });
    },
    [layout, tiled]
  );

  /* Smooth camera glide to fit the entire diagram centered */
  const fitAll = useCallback(
    (animate = true) => {
      const wrap = canvasWrapRef.current;
      if (!wrap || !layout) return;
      const wrapW = wrap.clientWidth;
      const wrapH = wrap.clientHeight;
      const nextScale = clampScale(
        Math.min(0.92, Math.min((wrapW - 64) / layout.width, (wrapH - 96) / layout.height))
      );
      const nextX = Math.max(16, Math.round((wrapW - layout.width * nextScale) / 2));
      const nextY = Math.max(16, Math.round((wrapH - layout.height * nextScale) / 2));
      setSmoothCam(animate);
      setCam({ x: nextX, y: nextY, scale: nextScale });
    },
    [layout]
  );

  /* Zoom anchored to a viewport point (cursor or canvas center) */
  const zoomAtPoint = useCallback((nextScaleRaw: number, clientX: number, clientY: number, animate = false) => {
    const wrap = canvasWrapRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;

    setSmoothCam(animate);
    setCam((prev) => {
      const nextScale = clampScale(nextScaleRaw);
      if (nextScale === prev.scale) return prev;
      const ratio = nextScale / prev.scale;
      return {
        scale: nextScale,
        x: Math.round(px - (px - prev.x) * ratio),
        y: Math.round(py - (py - prev.y) * ratio),
      };
    });
  }, []);

  const zoomStepFromCenter = useCallback(
    (delta: number) => {
      const wrap = canvasWrapRef.current;
      if (!wrap) return;
      const rect = wrap.getBoundingClientRect();
      zoomAtPoint(camRef.current.scale + delta, rect.left + rect.width / 2, rect.top + rect.height / 2, true);
    },
    [zoomAtPoint]
  );

  /* Re-align cleanly on flow change or Folded <-> Tiled toggle */
  useEffect(() => {
    const id = window.requestAnimationFrame(() => goToStart(true));
    return () => window.cancelAnimationFrame(id);
  }, [activeFlow?.id, tiled, sidebarOpen]);

  /* Non-passive native wheel listener: trackpad 2D pan + cursor-anchored pinch/Ctrl+wheel zoom */
  useEffect(() => {
    const wrap = canvasWrapRef.current;
    if (!wrap) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const factor = Math.exp(-e.deltaY * 0.0032);
        zoomAtPoint(camRef.current.scale * factor, e.clientX, e.clientY, false);
      } else {
        setSmoothCam(false);
        setCam((prev) => ({
          ...prev,
          x: prev.x - e.deltaX,
          y: prev.y - e.deltaY,
        }));
      }
    };
    wrap.addEventListener('wheel', onWheel, { passive: false });
    return () => wrap.removeEventListener('wheel', onWheel);
  }, [zoomAtPoint]);

  /* Window-level pointer drag with 5px threshold so dragging over cards never misfires click */
  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('[data-flow-control="true"]')) return;
    setSmoothCam(false);
    dragStateRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origX: camRef.current.x,
      origY: camRef.current.y,
    };

    const onMove = (ev: PointerEvent) => {
      if (!dragStateRef.current.active) return;
      const dx = ev.clientX - dragStateRef.current.startX;
      const dy = ev.clientY - dragStateRef.current.startY;
      if (!dragStateRef.current.moved && Math.hypot(dx, dy) > 5) {
        dragStateRef.current.moved = true;
        setDragging(true);
      }
      if (dragStateRef.current.moved) {
        setCam((prev) => ({
          ...prev,
          x: dragStateRef.current.origX + dx,
          y: dragStateRef.current.origY + dy,
        }));
      }
    };

    const onUp = () => {
      if (dragStateRef.current.moved) {
        suppressNextClickRef.current = true;
        window.setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 60);
      }
      dragStateRef.current.active = false;
      dragStateRef.current.moved = false;
      setDragging(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  if (!activeFlow || !layout) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#fafafa] text-[#71717a]">
        暂无流程配置
      </div>
    );
  }

  const totalPages = countFlowPages(activeFlow);

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-white select-none">
      {/* Crisp Showcase Flow Top Bar */}
      <header className="h-[46px] bg-white border-b border-[#eceef1] px-3.5 flex items-center justify-between gap-3 shrink-0 z-30">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBackToPageView}
            title="返回页面视图"
            className="w-7 h-7 rounded-[7px] hover:bg-[#f4f4f5] active:scale-95 text-[#52525b] hover:text-[#18181b] flex items-center justify-center cursor-pointer shrink-0 transition-all duration-150"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <span className="hidden md:inline text-[12.5px] text-[#71717a] truncate">
            {activeFlow.parentTitle}
          </span>
          <ChevronRight className="hidden md:inline w-3.5 h-3.5 text-[#d4d4d8] shrink-0" />
          <span className="text-[13px] font-semibold text-[#18181b] truncate">
            {activeFlow.title}
          </span>
          <span className="hidden sm:inline text-[#e4e4e7]">|</span>
          <span className="hidden sm:inline text-[12px] text-[#a1a1aa] shrink-0">
            {activeFlow.date}
          </span>
          <span className="hidden sm:inline-flex items-center gap-1 text-[12px] text-[#a1a1aa] shrink-0">
            <FileText className="w-3 h-3" />
            <span>{totalPages} pages</span>
          </span>
        </div>

        {/* Right Zoom Controls (Exact Showcase style) */}
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => zoomStepFromCenter(-0.12)}
            title="缩小画布"
            className="w-7 h-7 rounded-[7px] hover:bg-[#f4f4f5] active:scale-95 text-[#52525b] hover:text-[#18181b] flex items-center justify-center transition-all duration-150 cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => goToStart(true)}
            title="重置为起点视图"
            className="h-7 px-1.5 rounded-[7px] hover:bg-[#f4f4f5] text-[11.5px] font-mono text-[#52525b] w-11 text-center transition-colors cursor-pointer"
          >
            {Math.round(cam.scale * 100)}%
          </button>
          <button
            type="button"
            onClick={() => zoomStepFromCenter(0.12)}
            title="放大画布"
            className="w-7 h-7 rounded-[7px] hover:bg-[#f4f4f5] active:scale-95 text-[#52525b] hover:text-[#18181b] flex items-center justify-center transition-all duration-150 cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => fitAll(true)}
            title="适配全图（一屏看全）"
            className="w-7 h-7 rounded-[7px] hover:bg-[#f4f4f5] active:scale-95 text-[#52525b] hover:text-[#18181b] flex items-center justify-center transition-all duration-150 cursor-pointer"
          >
            <Maximize className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* Clean Minimal Flows Sidebar (Exact Showcase style) */}
        {sidebarOpen && (
          <aside className="w-[240px] h-full bg-white border-r border-[#eceef1] flex flex-col shrink-0">
            <div className="h-[42px] px-3.5 border-b border-[#f1f1f3] flex items-center justify-between">
              <span className="text-[12.5px] font-semibold text-[#18181b] flex items-center gap-1.5">
                <GitBranch className="w-3.5 h-3.5 text-[#52525b]" />
                <span>Flows</span>
              </span>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                title="收起流程列表"
                className="w-6 h-6 rounded-[6px] hover:bg-[#f4f4f5] active:scale-95 text-[#a1a1aa] hover:text-[#18181b] flex items-center justify-center transition-all duration-150 cursor-pointer"
              >
                <PanelLeftClose className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-2.5 px-2 space-y-0.5">
              {flows.map((fl) => {
                const active = fl.id === activeFlow.id;
                return (
                  <button
                    key={fl.id}
                    type="button"
                    onClick={() => onSelectFlow(fl.id)}
                    className={`w-full px-2.5 py-[7px] rounded-[8px] text-left text-[12.5px] flex items-center justify-between gap-2 transition-all duration-150 active:scale-[0.985] cursor-pointer ${
                      fl.isSubFlow ? 'pl-5' : ''
                    } ${
                      active
                        ? 'bg-[#fdf2f4] text-[#d9385a] font-medium'
                        : 'text-[#52525b] hover:bg-[#f5f5f6] hover:text-[#18181b]'
                    }`}
                  >
                    <span className="truncate flex items-center gap-1.5">
                      {fl.isSubFlow && (
                        <span className={active ? 'text-[#f472b6]' : 'text-[#b4b4bc]'}>↳</span>
                      )}
                      <span className="truncate">{fl.title}</span>
                    </span>
                    <span
                      className={`text-[11px] shrink-0 tabular-nums ${
                        active ? 'text-[#f472b6]' : 'text-[#b4b4bc]'
                      }`}
                    >
                      {countFlowPages(fl)}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>
        )}

        {/* Main Interactive Dotted Flowchart Canvas */}
        <div
          ref={canvasWrapRef}
          onPointerDown={handlePointerDown}
          className={`flex-1 relative overflow-hidden sc-flow-dots ${
            dragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          {!sidebarOpen && (
            <button
              type="button"
              data-flow-control="true"
              onClick={() => setSidebarOpen(true)}
              title="展开流程列表"
              className="absolute top-3 left-3 z-20 w-8 h-8 rounded-[8px] bg-white border border-[#e5e7eb] shadow-xs text-[#52525b] hover:text-[#18181b] active:scale-95 flex items-center justify-center transition-all duration-150 cursor-pointer"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          )}

          {/* Top-right Floating Showcase Pills */}
          <div
            data-flow-control="true"
            className="absolute top-3.5 right-4 z-20 flex items-center gap-2"
          >
            <button
              type="button"
              onClick={() => goToStart(true)}
              className="h-8 px-3 rounded-[9px] bg-white border border-[#e4e6ec] hover:bg-[#f9fafb] active:scale-[0.975] text-[#27272a] text-[12px] font-medium shadow-[0_2px_8px_rgba(15,23,42,0.05)] flex items-center gap-1.5 transition-all duration-150 cursor-pointer"
            >
              <Home className="w-3.5 h-3.5 text-[#71717a]" />
              <span>回到起点</span>
            </button>

            {activeFlow.decision && (
              <button
                type="button"
                onClick={() => setTiled((v) => !v)}
                className={`h-8 px-3.5 rounded-[9px] border text-[12px] font-medium shadow-[0_2px_10px_rgba(37,99,235,0.14)] flex items-center gap-1.5 transition-all duration-150 active:scale-[0.975] cursor-pointer ${
                  tiled
                    ? 'bg-[#2563eb] border-[#2563eb] text-white hover:bg-[#1d4ed8]'
                    : 'bg-[#eff6ff] border-[#bfdbfe] text-[#2563eb] hover:bg-[#dbeafe]'
                }`}
              >
                {tiled ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <LayoutGrid className="w-3.5 h-3.5" />
                )}
                <span>{tiled ? '收起：返回决策视图' : '展开全部分支'}</span>
              </button>
            )}
          </div>

          {/* Transformable Flowchart World */}
          <div
            style={{
              position: 'absolute',
              left: cam.x,
              top: cam.y,
              width: layout.width,
              height: layout.height,
              transform: `scale(${cam.scale})`,
              transformOrigin: '0 0',
            }}
            className={
              smoothCam && !dragging
                ? 'transition-[left,top,transform] duration-220 ease-[cubic-bezier(0.22,1,0.36,1)]'
                : 'transition-none'
            }
          >
            {/* Orthogonal SVG Connectors Layer */}
            <svg
              width={layout.width}
              height={layout.height}
              className="absolute inset-0 pointer-events-none overflow-visible"
            >
              <defs>
                <marker
                  id="wb-arrow-muted"
                  viewBox="0 0 10 10"
                  refX="8.5"
                  refY="5"
                  markerWidth="6.5"
                  markerHeight="6.5"
                  orient="auto"
                >
                  <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="#b4bcc8" />
                </marker>
                <marker
                  id="wb-arrow-active"
                  viewBox="0 0 10 10"
                  refX="8.5"
                  refY="5"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto"
                >
                  <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="#3b82f6" />
                </marker>
              </defs>

              {layout.edges.map((edge) => {
                const isActivePath =
                  (hoveredBranchId !== null &&
                    (edge.branchId === hoveredBranchId || edge.branchId === null)) ||
                  (hoveredNodeKey !== null &&
                    (edge.fromKey === hoveredNodeKey || edge.toKey === hoveredNodeKey));
                const isDimmed =
                  tiled &&
                  hoveredBranchId !== null &&
                  edge.branchId !== null &&
                  edge.branchId !== hoveredBranchId;

                return (
                  <path
                    key={edge.id}
                    d={edge.d}
                    fill="none"
                    stroke={isActivePath ? '#3b82f6' : '#cbd2dc'}
                    strokeWidth={isActivePath ? 2 : 1.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={isDimmed ? 0.35 : 1}
                    markerEnd={
                      edge.arrow
                        ? isActivePath
                          ? 'url(#wb-arrow-active)'
                          : 'url(#wb-arrow-muted)'
                        : undefined
                    }
                    className="transition-all duration-150"
                  />
                );
              })}
            </svg>

            {/* Inline Edge Condition Pills (positioned cleanly right on SVG arms) */}
            {layout.edges.map((edge) => {
              if (!edge.label || edge.labelX === undefined || edge.labelY === undefined) return null;
              const isActivePath =
                (hoveredBranchId !== null &&
                  (edge.branchId === hoveredBranchId || edge.branchId === null)) ||
                (hoveredNodeKey !== null &&
                  (edge.fromKey === hoveredNodeKey || edge.toKey === hoveredNodeKey));
              const isDimmed =
                tiled &&
                hoveredBranchId !== null &&
                edge.branchId !== null &&
                edge.branchId !== hoveredBranchId;

              return (
                <div
                  key={`lbl-${edge.id}`}
                  style={{
                    position: 'absolute',
                    left: edge.labelX,
                    top: edge.labelY,
                    transform: 'translate(-50%, -50%)',
                  }}
                  onMouseEnter={() => {
                    if (tiled && edge.branchId) setHoveredBranchId(edge.branchId);
                  }}
                  onMouseLeave={() => setHoveredBranchId(null)}
                  className={`px-2 py-[3px] rounded-full text-[10.5px] whitespace-nowrap border transition-all duration-150 ${
                    isActivePath
                      ? 'bg-[#eff6ff] border-[#93c5fd] text-[#1d4ed8] font-medium shadow-2xs z-10'
                      : 'bg-white border-[#e5e7eb] text-[#52525b]'
                  } ${isDimmed ? 'opacity-40' : 'opacity-100'}`}
                >
                  {edge.label}
                </div>
              );
            })}

            {/* Tiled Mode: Crisp Rotated Diamond Decision Node ◇ */}
            {layout.diamond && (
              <button
                type="button"
                data-flow-control="true"
                onClick={() => setTiled(false)}
                title="点击收起并返回蓝色决策开关"
                style={{
                  position: 'absolute',
                  left: layout.diamond.x,
                  top: layout.diamond.y,
                  width: DIAMOND_SIZE,
                  height: DIAMOND_SIZE,
                }}
                className="group cursor-pointer flex items-center justify-center z-10"
              >
                <div className="w-full h-full rotate-45 rounded-[8px] bg-white border-[1.5px] border-[#cbd5e1] group-hover:border-[#3b82f6] group-hover:bg-[#eff6ff] shadow-[0_3px_12px_rgba(15,23,42,0.06)] transition-all duration-150 group-active:scale-95" />
                <span className="absolute inset-0 flex items-center justify-center px-1 text-center text-[10px] font-medium leading-tight text-[#3f3f46] group-hover:text-[#1d4ed8] pointer-events-none">
                  {layout.diamond.title}
                </span>
              </button>
            )}

            {/* Folded Mode: Signature Cobalt-Blue Decision Radio Switch Card */}
            {layout.decisionCard && activeFlow.decision && (
              <div
                data-flow-control="true"
                style={{
                  position: 'absolute',
                  left: layout.decisionCard.x,
                  top: layout.decisionCard.y,
                  width: layout.decisionCard.w,
                }}
                className="rounded-[12px] bg-[#eff6ff] border-[1.5px] border-[#93c5fd] shadow-[0_8px_24px_rgba(37,99,235,0.11)] p-2.5 z-10"
              >
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#1d4ed8] mb-2 px-0.5">
                  <GitBranch className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{activeFlow.decision.title}</span>
                </div>
                <div className="space-y-1">
                  {activeFlow.decision.branches.map((br) => {
                    const isSelected = br.id === activeBranchId;
                    return (
                      <button
                        key={br.id}
                        type="button"
                        onClick={() =>
                          setSelectedBranchByFlow((prev) => ({
                            ...prev,
                            [activeFlow.id]: br.id,
                          }))
                        }
                        className={`w-full px-2.5 py-1.5 rounded-[7px] text-left text-[11.5px] flex items-center gap-2 transition-all duration-150 active:scale-[0.98] cursor-pointer ${
                          isSelected
                            ? 'bg-[#3b82f6] text-white font-semibold shadow-xs'
                            : 'bg-white/85 text-[#1e3a8a] hover:bg-white'
                        }`}
                      >
                        <span
                          className={`w-3 h-3 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                            isSelected ? 'border-white' : 'border-[#93c5fd]'
                          }`}
                        >
                          {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                        </span>
                        <span className="truncate">{br.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Placed Live Screen Cards */}
            {layout.nodes.map((node) => {
              const isDimmed =
                tiled &&
                hoveredBranchId !== null &&
                node.branchId !== null &&
                node.branchId !== hoveredBranchId;
              const animateBranchSwap = !tiled && node.branchId !== null;
              return (
                <div
                  key={animateBranchSwap ? `${node.key}-${activeBranchId}` : node.key}
                  style={{
                    position: 'absolute',
                    left: node.x,
                    top: node.y,
                  }}
                  className={animateBranchSwap ? 'animate-wb-branch-in' : undefined}
                >
                  <MiniScreenCard
                    step={node.step}
                    app={appMap.get(node.step.appId)}
                    preset={findPreset(statesByApp, node.step.appId, node.step.stateId)}
                    offlineHtml={offlineDemoHtml?.[node.step.appId]}
                    demoReady={Boolean(demoStatus?.[node.step.appId]?.ready)}
                    highlighted={highlightedStepId === node.step.id}
                    dimmed={isDimmed}
                    onHoverChange={(h) => {
                      setHoveredNodeKey(h ? node.key : null);
                      if (tiled) {
                        setHoveredBranchId(h ? node.branchId : null);
                      }
                    }}
                    onOpenLive={() => {
                      if (suppressNextClickRef.current) return;
                      onJumpToLiveStep(node.step);
                    }}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
