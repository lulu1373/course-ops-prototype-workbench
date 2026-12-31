import React, { useMemo, useState } from 'react';
import { X, Copy, Check, Save, Download, FileDiff, Bot } from 'lucide-react';
import type { AppRegistryItem, AppStatesManifest, ProposalItem } from '../types';
import { buildAiCodePrompt, buildDiffReportMarkdown } from '../utils/diffGenerator';

interface DiffExportModalProps {
  open: boolean;
  onClose: () => void;
  proposal: ProposalItem | null;
  apps: AppRegistryItem[];
  statesByApp: Record<string, AppStatesManifest>;
  workbenchRoot: string;
  offlineMode: boolean;
  onNotify: (msg: string) => void;
}

export const DiffExportModal: React.FC<DiffExportModalProps> = ({
  open,
  onClose,
  proposal,
  apps,
  statesByApp,
  workbenchRoot,
  offlineMode,
  onNotify,
}) => {
  const [tab, setTab] = useState<'diff' | 'ai'>('diff');
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);

  const diffMd = useMemo(() => {
    if (!proposal) return '';
    return buildDiffReportMarkdown({ proposal, apps, statesByApp });
  }, [proposal, apps, statesByApp]);

  const aiPrompt = useMemo(() => {
    if (!proposal) return '';
    return buildAiCodePrompt({ proposal, apps, statesByApp, workbenchRoot });
  }, [proposal, apps, statesByApp, workbenchRoot]);

  if (!open || !proposal) return null;

  const content = tab === 'diff' ? diffMd : aiPrompt;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(content);
    setCopied(true);
    onNotify(tab === 'diff' ? '已复制研发变更交付单 Markdown' : '已复制 AI 精准改源码提示词');
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadMd = () => {
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${proposal.id}-${tab === 'diff' ? 'diff-report' : 'ai-prompt'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveToRepo = async () => {
    if (offlineMode) {
      handleDownloadMd();
      return;
    }
    setSaving(true);
    try {
      const resp = await fetch(`/api/proposals/${encodeURIComponent(proposal.id)}/save-diff`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ markdown: diffMd }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || '保存失败');
      onNotify(`已保存至 ${data.path}`);
    } catch (err) {
      onNotify(`保存失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
    >
      <div className="w-full max-w-3xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[86vh]">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <div className="text-[15px] font-bold text-slate-900">变更交付清单 & AI 改源码指令</div>
            <div className="text-[11.5px] text-slate-500">
              方案：{proposal.name} · 共 {proposal.patches.length} 项可视化修改
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex bg-slate-100 p-0.5 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => setTab('diff')}
              className={`h-8 px-3 rounded-md text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                tab === 'diff' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              <FileDiff className="w-3.5 h-3.5 text-rose-600 shrink-0" />
              <span>研发变更单</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('ai')}
              className={`h-8 px-3 rounded-md text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                tab === 'ai' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              <Bot className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span>AI 改源码提示词</span>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="h-8 px-3 rounded-lg bg-slate-900 hover:bg-blue-600 text-white text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? '已复制' : '复制全文'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadMd}
              className="h-8 px-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-[12px] font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>下载 .md</span>
            </button>
            {!offlineMode && (
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveToRepo}
                className="h-8 px-2.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[12px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? '写入中...' : '写入方案目录'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="p-5 flex-1 overflow-y-auto">
          <pre className="w-full p-4 rounded-xl bg-slate-950 text-slate-100 text-[12px] font-mono leading-relaxed whitespace-pre-wrap break-words overflow-x-auto">
            {content}
          </pre>
        </div>
      </div>
    </div>
  );
};
