import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X, Download, Plus, CheckCircle2, Loader2 } from 'lucide-react';
import type {
  AppRegistryItem,
  AppStatesManifest,
  BootstrapPayload,
  FlowDefinition,
  FlowStep,
  PageEntry,
  ProposalItem,
  SelectedElementInfo,
  StatePreset,
  ViewMode,
  VisualPatch,
} from './types';
import { LeftSidebar } from './components/LeftSidebar';
import { LiveStage } from './components/LiveStage';
import { FlowCanvas } from './components/FlowCanvas';
import { RightInspector } from './components/RightInspector';
import { DiffExportModal } from './components/DiffExportModal';

const OFFLINE_STORAGE_KEY = 'zhihui_wb_offline_patches_v2';

function findStateInfo(
  manifest: AppStatesManifest | null,
  stateId: string
): { page: PageEntry; state: StatePreset } | null {
  if (!manifest) return null;
  for (const mod of manifest.modules) {
    for (const page of mod.pages) {
      const found = page.states.find((s) => s.id === stateId);
      if (found) return { page, state: found };
    }
  }
  const firstPage = manifest.modules[0]?.pages[0];
  if (firstPage && firstPage.states[0]) {
    return { page: firstPage, state: firstPage.states[0] };
  }
  return null;
}

export default function App() {
  const [bootstrap, setBootstrap] = useState<BootstrapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeAppId, setActiveAppId] = useState<string>('admin');
  const [viewportByApp, setViewportByApp] = useState<Record<string, string>>({});
  const [stateByApp, setStateByApp] = useState<Record<string, string>>({});
  const [liveRouteByApp, setLiveRouteByApp] = useState<Record<string, string>>({});
  const [miniRole, setMiniRole] = useState<'student' | 'ta'>('ta');

  const [viewMode, setViewMode] = useState<ViewMode>('demo');
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);

  const [activeFlowId, setActiveFlowId] = useState<string>('admin-upload-optimize');
  const [highlightedStepId, setHighlightedStepId] = useState<string | null>(null);
  const [cameFromFlowStep, setCameFromFlowStep] = useState<{ flowTitle: string; step: FlowStep } | null>(null);

  const [proposals, setProposals] = useState<ProposalItem[]>([]);
  const [activeProposalId, setActiveProposalId] = useState<string>('');
  const [baselineCompare, setBaselineCompare] = useState(false);
  const [showHiddenGhosts, setShowHiddenGhosts] = useState(true);
  const [showNoteBadges, setShowNoteBadges] = useState(true);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'offline'>('saved');

  const [selectedElement, setSelectedElement] = useState<SelectedElementInfo | null>(null);
  const [selectedPatchId, setSelectedPatchId] = useState<string | null>(null);

  const [diffModalOpen, setDiffModalOpen] = useState(false);
  const [newProposalOpen, setNewProposalOpen] = useState(false);
  const [newPropName, setNewPropName] = useState('');
  const [newPropDesc, setNewPropDesc] = useState('');
  const [copyCurrentProp, setCopyCurrentProp] = useState(false);

  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportScope, setExportScope] = useState<string>('all');
  const [exporting, setExporting] = useState(false);
  const [exportResultPath, setExportResultPath] = useState<string>('');

  const [toast, setToast] = useState<string | null>(null);

  // Keep-alive map of all mounted app iframes for 0ms flicker-free switching
  const iframeRefs = useRef<Record<string, HTMLIFrameElement | null>>({});
  const saveTimerRef = useRef<number | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2600);
  }, []);

  useEffect(() => {
    const load = async () => {
      try {
        let data: BootstrapPayload;
        const isLocalHost =
          window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost';
        if (window.__WB_OFFLINE_BOOTSTRAP__) {
          data = window.__WB_OFFLINE_BOOTSTRAP__;
          setSaveStatus('offline');
        } else if (isLocalHost) {
          const resp = await fetch('/api/bootstrap');
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          data = (await resp.json()) as BootstrapPayload;
        } else {
          const resp = await fetch('./bootstrap.json');
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          data = (await resp.json()) as BootstrapPayload;
          setSaveStatus('offline');
        }

        let loadedProposals = data.proposals || [];
        if (data.offlineMode) {
          try {
            const cached = localStorage.getItem(OFFLINE_STORAGE_KEY);
            if (cached) {
              const parsed = JSON.parse(cached) as ProposalItem[];
              if (Array.isArray(parsed) && parsed.length > 0) loadedProposals = parsed;
            }
          } catch {
            // ignore
          }
        }

        setBootstrap(data);
        setProposals(loadedProposals);

        const firstApp = data.apps[0]?.id || 'admin';
        setActiveAppId(firstApp);
        const vpInit: Record<string, string> = {};
        const stInit: Record<string, string> = {};
        for (const a of data.apps) {
          vpInit[a.id] = a.defaultViewport;
          const m = data.statesByApp[a.id];
          if (m) stInit[a.id] = m.defaultStateId;
        }
        setViewportByApp(vpInit);
        setStateByApp(stInit);
        if (data.flows[0]) {
          setActiveFlowId(data.flows[0].id);
        }
        if (loadedProposals[0]) {
          setActiveProposalId(loadedProposals[0].id);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const apps = bootstrap?.apps || [];
  const statesByApp = bootstrap?.statesByApp || {};
  const flows = bootstrap?.flows || [];
  const offlineMode = Boolean(bootstrap?.offlineMode);

  const activeApp: AppRegistryItem | null = useMemo(
    () => apps.find((a) => a.id === activeAppId) || apps[0] || null,
    [apps, activeAppId]
  );

  const activeManifest: AppStatesManifest | null = activeApp ? statesByApp[activeApp.id] || null : null;
  const activeStateId = (activeApp && stateByApp[activeApp.id]) || activeManifest?.defaultStateId || '';
  const stateInfo = useMemo(
    () => findStateInfo(activeManifest, activeStateId),
    [activeManifest, activeStateId]
  );

  const activeViewport = useMemo(() => {
    if (!activeApp) return null;
    const chosenId = viewportByApp[activeApp.id] || activeApp.defaultViewport;
    return activeApp.viewports.find((v) => v.id === chosenId) || activeApp.viewports[0];
  }, [activeApp, viewportByApp]);

  const activeProposal = useMemo(
    () => proposals.find((p) => p.id === activeProposalId) || proposals[0] || null,
    [proposals, activeProposalId]
  );

  const patches = activeProposal?.patches || [];

  const activeFlow: FlowDefinition | null = useMemo(
    () => flows.find((f) => f.id === activeFlowId) || flows[0] || null,
    [flows, activeFlowId]
  );

  const selectedPatch = useMemo(
    () => patches.find((p) => p.id === selectedPatchId) || null,
    [patches, selectedPatchId]
  );

  const postToAppIframe = useCallback((appId: string, msg: Record<string, unknown>) => {
    const win = iframeRefs.current[appId]?.contentWindow;
    if (win) {
      win.postMessage(msg, '*');
    }
  }, []);

  const syncBridgeForApp = useCallback(
    (appId: string, applyStatePayload?: { stateId: string; payload: Record<string, unknown> }) => {
      postToAppIframe(appId, {
        type: 'WB_SET_MODE',
        mode: viewMode === 'revise' ? 'revise' : 'demo',
        showHiddenGhosts,
        showNoteBadges,
      });
      postToAppIframe(appId, {
        type: 'WB_SYNC_PATCHES',
        patches,
        baselineCompare,
        selectedPatchId,
      });
      if (applyStatePayload) {
        postToAppIframe(appId, {
          type: 'WB_APPLY_STATE',
          stateId: applyStatePayload.stateId,
          payload: applyStatePayload.payload,
        });
      }
    },
    [postToAppIframe, viewMode, showHiddenGhosts, showNoteBadges, patches, baselineCompare, selectedPatchId]
  );

  // Sync mode and patches to all mounted iframes
  useEffect(() => {
    for (const a of apps) {
      syncBridgeForApp(a.id);
    }
  }, [apps, viewMode, showHiddenGhosts, showNoteBadges, patches, baselineCompare, selectedPatchId, syncBridgeForApp]);

  // Listen for iframe messages
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const data = ev.data;
      if (!data || typeof data !== 'object' || typeof data.type !== 'string') return;

      if (data.type === 'WB_READY' && typeof data.appId === 'string') {
        if (typeof data.routeKey === 'string') {
          setLiveRouteByApp((prev) => ({ ...prev, [data.appId]: data.routeKey }));
        }
        const targetStateId = stateByApp[data.appId] || statesByApp[data.appId]?.defaultStateId || '';
        const info = findStateInfo(statesByApp[data.appId] || null, targetStateId);
        if (info) {
          syncBridgeForApp(data.appId, { stateId: info.state.id, payload: info.state.payload });
        } else {
          syncBridgeForApp(data.appId);
        }
      } else if (data.type === 'WB_STATE_CHANGED' && typeof data.appId === 'string') {
        if (typeof data.routeKey === 'string') {
          setLiveRouteByApp((prev) => ({ ...prev, [data.appId]: data.routeKey }));
        }
        if (data.appId === 'miniprogram' && (data.subView === 'ta' || data.subView === 'student')) {
          setMiniRole(data.subView);
        }
      } else if (data.type === 'WB_ELEMENT_SELECTED') {
        setSelectedElement({
          appId: data.appId,
          routeKey: data.routeKey,
          selector: data.selector,
          tagName: data.tagName,
          text: data.text || '',
          computedBg: data.computedBg,
          computedColor: data.computedColor,
          dataWbId: data.dataWbId,
          existingPatchId: data.existingPatchId,
          rect: data.rect,
        });
        setSelectedPatchId(data.existingPatchId || null);
        setRightOpen(true);
      } else if (data.type === 'WB_BADGE_CLICKED') {
        if (typeof data.patchId === 'string') {
          setSelectedPatchId(data.patchId);
          setSelectedElement(null);
          setRightOpen(true);
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [stateByApp, statesByApp, syncBridgeForApp]);

  const persistPatches = useCallback(
    (proposalId: string, nextPatches: VisualPatch[]) => {
      setProposals((prev) => {
        const updated = prev.map((p) =>
          p.id === proposalId ? { ...p, patches: nextPatches, updatedAt: new Date().toISOString() } : p
        );
        if (offlineMode) {
          try {
            localStorage.setItem(OFFLINE_STORAGE_KEY, JSON.stringify(updated));
          } catch {
            // ignore
          }
        }
        return updated;
      });

      if (offlineMode) return;
      setSaveStatus('saving');
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(async () => {
        try {
          await fetch(`/api/proposals/${encodeURIComponent(proposalId)}/patches`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ patches: nextPatches }),
          });
          setSaveStatus('saved');
        } catch {
          setSaveStatus('offline');
        }
      }, 240);
    },
    [offlineMode]
  );

  const handleSelectState = (appId: string, stateId: string, keepFlowReturn = false) => {
    setActiveAppId(appId);
    setStateByApp((prev) => ({ ...prev, [appId]: stateId }));
    if (viewMode === 'flow') {
      setViewMode('demo');
    }
    if (!keepFlowReturn) {
      setCameFromFlowStep(null);
    }
    setSelectedElement(null);
    setSelectedPatchId(null);

    const targetInfo = findStateInfo(statesByApp[appId] || null, stateId);
    if (targetInfo) {
      if (appId === 'miniprogram') {
        const p = targetInfo.state.payload;
        if (p.userRole === 'ta' || p.userRole === 'student') {
          setMiniRole(p.userRole);
        }
      }
      postToAppIframe(appId, {
        type: 'WB_APPLY_STATE',
        stateId: targetInfo.state.id,
        payload: targetInfo.state.payload,
      });
    }
  };

  const handleChangeMiniRole = (nextRole: 'student' | 'ta') => {
    setMiniRole(nextRole);
    postToAppIframe('miniprogram', {
      type: 'WB_APPLY_STATE',
      stateId: stateInfo?.state.id || 'role-switch',
      payload: { userRole: nextRole },
    });
  };

  const handleJumpToLiveStep = (step: FlowStep) => {
    if (!apps.some((a) => a.id === step.appId)) {
      notify('当前为单端离线评审包，请打开「双端完整版」查看跨端实机页面');
      return;
    }
    if (activeFlow) {
      setCameFromFlowStep({ flowTitle: activeFlow.title, step });
    }
    setViewMode('demo');
    handleSelectState(step.appId, step.stateId, true);
  };

  const handleUpsertPatch = (updates: Partial<VisualPatch>) => {
    if (!activeProposal) return;
    const now = new Date().toISOString();

    if (selectedPatch) {
      const next = patches.map((p) =>
        p.id === selectedPatch.id ? { ...p, ...updates, updatedAt: now } : p
      );
      persistPatches(activeProposal.id, next);
      return;
    }

    if (!selectedElement) return;
    const maxBadge = patches.reduce((m, p) => Math.max(m, p.badgeNumber || 0), 0);
    const created: VisualPatch = {
      id: `patch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      appId: selectedElement.appId,
      routeKey: selectedElement.routeKey,
      stateId: stateInfo?.state.id,
      stateLabel: stateInfo ? `${stateInfo.page.title} · ${stateInfo.state.label}` : undefined,
      selector: selectedElement.selector,
      tagName: selectedElement.tagName,
      originalText: selectedElement.text,
      newText: selectedElement.text,
      category: '文案调整',
      badgeNumber: maxBadge + 1,
      updatedAt: now,
      ...updates,
    };
    const next = [...patches, created];
    setSelectedPatchId(created.id);
    persistPatches(activeProposal.id, next);
  };

  const handleDeletePatch = (patchId: string) => {
    if (!activeProposal) return;
    const next = patches.filter((p) => p.id !== patchId);
    if (selectedPatchId === patchId) {
      setSelectedPatchId(null);
      setSelectedElement(null);
    }
    persistPatches(activeProposal.id, next);
    notify('已撤销该项可视化修改');
  };

  const handleSelectPatchFromList = (patch: VisualPatch) => {
    if (patch.stateId && (patch.appId !== activeAppId || patch.stateId !== activeStateId)) {
      handleSelectState(patch.appId, patch.stateId);
      window.setTimeout(() => {
        setSelectedPatchId(patch.id);
        postToAppIframe(patch.appId, { type: 'WB_SELECT_PATCH', patchId: patch.id });
      }, 220);
    } else {
      setSelectedPatchId(patch.id);
      setSelectedElement(null);
      postToAppIframe(patch.appId, { type: 'WB_SELECT_PATCH', patchId: patch.id });
    }
  };

  const handleCreateProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPropName.trim()) return;
    if (offlineMode) {
      const created: ProposalItem = {
        id: `offline-${Date.now()}`,
        name: newPropName.trim(),
        description: newPropDesc.trim(),
        baselineVersion: 'V1.0',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        patches: copyCurrentProp && activeProposal ? [...activeProposal.patches] : [],
      };
      setProposals([created, ...proposals]);
      setActiveProposalId(created.id);
      setNewProposalOpen(false);
      setNewPropName('');
      setNewPropDesc('');
      notify(`已创建方案「${created.name}」`);
      return;
    }

    try {
      const resp = await fetch('/api/proposals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newPropName.trim(),
          description: newPropDesc.trim(),
          copyFromId: copyCurrentProp && activeProposal ? activeProposal.id : null,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || '创建失败');
      setProposals((prev) => [data.proposal, ...prev]);
      setActiveProposalId(data.proposal.id);
      setNewProposalOpen(false);
      setNewPropName('');
      setNewPropDesc('');
      setSelectedElement(null);
      setSelectedPatchId(null);
      notify(`已创建方案目录 proposals/${data.proposal.id}`);
    } catch (err) {
      notify(`创建失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleRunExportHtml = async () => {
    if (offlineMode) {
      notify('当前已是离线单文件评审包，可直接分享本 HTML 文件');
      return;
    }
    setExporting(true);
    setExportResultPath('');
    try {
      const resp = await fetch('/api/export-html', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scope: exportScope,
          proposalId: activeProposal?.id || '',
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || '导出失败');
      setExportResultPath(data.outPath || '导出完成');
      notify('离线评审包已生成');
    } catch (err) {
      notify(`导出失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setExporting(false);
    }
  };

  if (loading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#f4f5f7] text-[#6b7280] text-[13px] gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-[#e11d48]" />
        <span>正在加载工作台...</span>
      </div>
    );
  }

  if (error || !bootstrap) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#f4f5f7] p-6">
        <div className="bg-white border border-[#fecdd3] rounded-2xl p-6 max-w-md space-y-2 shadow-sm">
          <div className="text-[14px] font-semibold text-[#e11d48]">工作台初始化失败</div>
          <div className="text-[12px] text-[#6b7280]">{error || '未能读取配置'}</div>
        </div>
      </div>
    );
  }

  const currentRouteKey =
    (activeApp && liveRouteByApp[activeApp.id]) || stateInfo?.page.routeKey || '';

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#f4f5f7]">
      {viewMode === 'flow' && (
        <FlowCanvas
          flows={flows}
          activeFlow={activeFlow}
          onSelectFlow={(fid) => {
            setActiveFlowId(fid);
            setHighlightedStepId(null);
          }}
          apps={apps}
          statesByApp={statesByApp}
          onBackToPageView={() => setViewMode('demo')}
          onJumpToLiveStep={handleJumpToLiveStep}
          offlineDemoHtml={bootstrap.offlineDemoHtml}
          demoStatus={bootstrap.demoStatus}
          highlightedStepId={highlightedStepId}
        />
      )}
      <div className={viewMode === 'flow' ? 'hidden' : 'h-full w-full flex overflow-hidden'}>
          {leftOpen && (
            <LeftSidebar
              apps={apps}
              activeApp={activeApp}
              onSelectApp={(id) => {
                setActiveAppId(id);
                setSelectedElement(null);
                setSelectedPatchId(null);
                setCameFromFlowStep(null);
              }}
              manifest={activeManifest}
              activeStateId={activeStateId}
              onSelectState={(appId, stId) => {
                setCameFromFlowStep(null);
                handleSelectState(appId, stId);
              }}
              flows={flows}
              onOpenFlowView={() => setViewMode('flow')}
              viewMode={viewMode}
              onToggleReviseMode={() =>
                setViewMode((m) => (m === 'revise' ? 'demo' : 'revise'))
              }
              proposals={proposals}
              activeProposal={activeProposal}
              onSelectProposal={(id) => {
                setActiveProposalId(id);
                setSelectedElement(null);
                setSelectedPatchId(null);
              }}
              onOpenNewProposal={() => setNewProposalOpen(true)}
              baselineCompare={baselineCompare}
              onToggleBaselineCompare={() => setBaselineCompare((v) => !v)}
              patches={patches}
              saveStatus={saveStatus}
              onOpenDiffModal={() => setDiffModalOpen(true)}
              onOpenExportModal={() => {
                setExportResultPath('');
                setExportModalOpen(true);
              }}
              onCollapse={() => setLeftOpen(false)}
            />
          )}

          {activeApp && activeViewport && (
            <LiveStage
              apps={apps}
              activeApp={activeApp}
              viewport={activeViewport}
              onSelectViewport={(vpId) =>
                setViewportByApp((prev) => ({ ...prev, [activeApp.id]: vpId }))
              }
              activePageTitle={stateInfo?.page.title || activeApp.name}
              activeState={stateInfo?.state || null}
              activeRouteKey={currentRouteKey}
              viewMode={viewMode}
              onExitReviseMode={() => setViewMode('demo')}
              baselineCompare={baselineCompare}
              onToggleBaselineCompare={() => setBaselineCompare((v) => !v)}
              showHiddenGhosts={showHiddenGhosts}
              onToggleShowHiddenGhosts={() => setShowHiddenGhosts((v) => !v)}
              showNoteBadges={showNoteBadges}
              onToggleShowNoteBadges={() => setShowNoteBadges((v) => !v)}
              iframeRefs={iframeRefs}
              onIframeLoad={(loadedAppId) => {
                postToAppIframe(loadedAppId, { type: 'WB_PING' });
                const targetStateId =
                  stateByApp[loadedAppId] || statesByApp[loadedAppId]?.defaultStateId || '';
                const info = findStateInfo(statesByApp[loadedAppId] || null, targetStateId);
                window.setTimeout(() => {
                  if (info) {
                    syncBridgeForApp(loadedAppId, {
                      stateId: info.state.id,
                      payload: info.state.payload,
                    });
                  } else {
                    syncBridgeForApp(loadedAppId);
                  }
                }, 140);
              }}
              onReloadState={() => {
                if (activeApp && stateInfo) {
                  postToAppIframe(activeApp.id, {
                    type: 'WB_APPLY_STATE',
                    stateId: stateInfo.state.id,
                    payload: stateInfo.state.payload,
                  });
                }
              }}
              cameFromFlowStep={cameFromFlowStep}
              onReturnToFlow={() => setViewMode('flow')}
              offlineDemoHtml={bootstrap.offlineDemoHtml}
              demoStatus={bootstrap.demoStatus}
              leftOpen={leftOpen}
              onOpenLeft={() => setLeftOpen(true)}
              rightOpen={rightOpen}
              onOpenRight={() => setRightOpen(true)}
              onToggleFocusCanvas={() => {
                if (leftOpen || rightOpen) {
                  setLeftOpen(false);
                  setRightOpen(false);
                } else {
                  setLeftOpen(true);
                  setRightOpen(true);
                }
              }}
              isVisible={viewMode !== 'flow'}
            />
          )}

          {rightOpen && (
            <RightInspector
              viewMode={viewMode}
              activeApp={activeApp}
              activePage={stateInfo?.page || null}
              activeState={stateInfo?.state || null}
              onSelectState={handleSelectState}
              miniRole={miniRole}
              onChangeMiniRole={handleChangeMiniRole}
              flows={flows}
              onOpenFlowWithStep={(fid, sid) => {
                setActiveFlowId(fid);
                setHighlightedStepId(sid || null);
                setViewMode('flow');
              }}
              selectedElement={selectedElement}
              selectedPatch={selectedPatch}
              patches={patches}
              onUpsertPatchForElement={handleUpsertPatch}
              onSelectPatch={handleSelectPatchFromList}
              onDeletePatch={handleDeletePatch}
              onOpenDiffModal={() => setDiffModalOpen(true)}
              onOpenExportModal={() => {
                setExportResultPath('');
                setExportModalOpen(true);
              }}
              onCollapse={() => setRightOpen(false)}
              offlineMode={offlineMode}
            />
          )}
        </div>

      {/* Diff & AI Prompt Modal */}
      <DiffExportModal
        open={diffModalOpen}
        onClose={() => setDiffModalOpen(false)}
        proposal={activeProposal}
        apps={apps}
        statesByApp={statesByApp}
        workbenchRoot={bootstrap.workbenchRoot}
        offlineMode={offlineMode}
        onNotify={notify}
      />

      {/* New Proposal Modal */}
      {newProposalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#111827]/45 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleCreateProposal}
            className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-[#e5e7eb] overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-[#f0f1f4] flex items-center justify-between">
              <div className="text-[14px] font-semibold text-[#111827] flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-[#e11d48]" />
                <span>新建独立修订方案</span>
              </div>
              <button
                type="button"
                onClick={() => setNewProposalOpen(false)}
                className="text-[#9ca3af] hover:text-[#374151] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              <div className="space-y-1">
                <label className="text-[12px] font-medium text-[#374151]">方案名称 *</label>
                <input
                  type="text"
                  required
                  value={newPropName}
                  onChange={(e) => setNewPropName(e.target.value)}
                  placeholder="例如：上传流程二次评审 / 学员端App首版修订"
                  className="w-full h-9 px-3 text-[12.5px] rounded-lg border border-[#e5e7eb] focus:border-[#e11d48] outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[12px] font-medium text-[#374151]">方案说明</label>
                <textarea
                  rows={2}
                  value={newPropDesc}
                  onChange={(e) => setNewPropDesc(e.target.value)}
                  placeholder="记录本次修改范围与评审目标"
                  className="w-full p-2.5 text-[12px] rounded-lg border border-[#e5e7eb] focus:border-[#e11d48] outline-none resize-none"
                />
              </div>
              <label className="flex items-center gap-2 text-[12px] text-[#4b5563] cursor-pointer">
                <input
                  type="checkbox"
                  checked={copyCurrentProp}
                  onChange={(e) => setCopyCurrentProp(e.target.checked)}
                  className="accent-[#e11d48]"
                />
                <span>复制当前方案「{activeProposal?.name}」的修改记录</span>
              </label>
            </div>
            <div className="px-5 py-3 bg-[#fafafa] border-t border-[#f0f1f4] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewProposalOpen(false)}
                className="h-8 px-3 rounded-lg border border-[#e5e7eb] bg-white text-[12px] text-[#4b5563] cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                className="h-8 px-4 rounded-lg bg-[#18181b] hover:bg-[#e11d48] text-white text-[12px] font-medium cursor-pointer transition-colors"
              >
                创建方案
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Export Offline HTML Modal */}
      {exportModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#111827]/45 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-[#e5e7eb] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#f0f1f4] flex items-center justify-between">
              <div className="text-[14px] font-semibold text-[#111827] flex items-center gap-1.5">
                <Download className="w-4 h-4 text-[#e11d48]" />
                <span>导出离线单文件评审包</span>
              </div>
              <button
                type="button"
                onClick={() => setExportModalOpen(false)}
                className="text-[#9ca3af] hover:text-[#374151] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              <p className="text-[12px] text-[#6b7280] leading-relaxed">
                将三栏工作台、实时 Demo、交互流程图及当前方案「<strong className="text-[#111827]">{activeProposal?.name}</strong>」的可视化修改打成单个离线 HTML。
              </p>
              <div className="space-y-1.5">
                {[
                  { id: 'all', label: '双端完整评审包（PC后台 + 用户端小程序）', hint: '约 2.1 MB' },
                  { id: 'admin', label: '仅导出 PC 管理后台评审包', hint: '约 1.4 MB，打开轻快' },
                  { id: 'miniprogram', label: '仅导出用户端小程序评审包', hint: '约 0.9 MB' },
                ].map((opt) => (
                  <label
                    key={opt.id}
                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                      exportScope === opt.id
                        ? 'bg-[#fff1f2] border-[#fecdd3]'
                        : 'bg-white border-[#eaecef] hover:bg-[#fafafa]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="exportScope"
                      checked={exportScope === opt.id}
                      onChange={() => setExportScope(opt.id)}
                      className="mt-0.5 accent-[#e11d48]"
                    />
                    <div className="text-[12px]">
                      <div className="font-medium text-[#111827]">{opt.label}</div>
                      <div className="text-[11px] text-[#6b7280]">{opt.hint}</div>
                    </div>
                  </label>
                ))}
              </div>

              {exportResultPath && (
                <div className="p-3 rounded-xl bg-[#f0fdf4] border border-[#bbf7d0] text-[11.5px] text-[#166534] space-y-1">
                  <div className="font-semibold flex items-center gap-1">
                    <CheckCircle2 className="w-4 h-4 text-[#16a34a]" />
                    <span>离线评审包已生成</span>
                  </div>
                  <div className="font-mono break-all text-[11px]">{exportResultPath}</div>
                </div>
              )}
            </div>
            <div className="px-5 py-3 bg-[#fafafa] border-t border-[#f0f1f4] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setExportModalOpen(false)}
                className="h-8 px-3 rounded-lg border border-[#e5e7eb] bg-white text-[12px] text-[#4b5563] cursor-pointer"
              >
                关闭
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={handleRunExportHtml}
                className="h-8 px-4 rounded-lg bg-[#18181b] hover:bg-[#e11d48] disabled:opacity-45 text-white text-[12px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                <span>{exporting ? '正在打包...' : '导出单文件 HTML'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtle Floating Toast */}
      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[70] px-4 py-2 rounded-full bg-[#18181b]/92 text-white text-[12px] font-medium shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
