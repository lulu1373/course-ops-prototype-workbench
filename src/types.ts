export type ViewMode = 'demo' | 'flow' | 'revise';

export interface ViewportSpec {
  id: string;
  label: string;
  width: number;
  height: number;
  frame: 'browser' | 'phone' | 'landscape';
}

export interface AppRegistryItem {
  id: string;
  name: string;
  shortName: string;
  badge: string;
  accent: string;
  sourceDir: string;
  iframeUrl: string;
  defaultViewport: string;
  viewports: ViewportSpec[];
  description: string;
}

export interface StatePreset {
  id: string;
  label: string;
  tag?: string;
  payload: Record<string, unknown>;
  rules: string[];
  triggers: string[];
}

export interface PageEntry {
  id: string;
  routeKey: string;
  title: string;
  sourceFile: string;
  summary: string;
  states: StatePreset[];
}

export interface StateModuleGroup {
  id: string;
  title: string;
  pages: PageEntry[];
}

export interface AppStatesManifest {
  appId: string;
  defaultStateId: string;
  modules: StateModuleGroup[];
}

export interface FlowStep {
  id: string;
  stepNum: number;
  title: string;
  stateLabel: string;
  appId: string;
  stateId: string;
  cardAspect?: 'pc' | 'mobile';
  edgeLabelOut?: string;
  caption: string;
}

export interface FlowBranch {
  id: string;
  label: string;
  steps: FlowStep[];
}

export interface FlowDecision {
  id: string;
  title: string;
  defaultBranchId: string;
  branches: FlowBranch[];
}

export interface FlowDefinition {
  id: string;
  title: string;
  parentTitle: string;
  isSubFlow?: boolean;
  date: string;
  appId: string;
  cardAspect: 'pc' | 'mobile';
  subtitle: string;
  steps: FlowStep[];
  decision?: FlowDecision;
  afterSteps?: FlowStep[];
}

export type PatchCategory = '文案调整' | '交互逻辑' | '精简隐藏' | '样式优化' | '新增需求';

export interface VisualPatch {
  id: string;
  appId: string;
  routeKey: string;
  stateId?: string;
  stateLabel?: string;
  selector: string;
  tagName: string;
  originalText: string;
  newText?: string;
  hidden?: boolean;
  style?: {
    color?: string;
    backgroundColor?: string;
    borderColor?: string;
    fontWeight?: string;
  };
  category?: PatchCategory;
  note?: string;
  badgeNumber?: number;
  updatedAt: string;
}

export interface ProposalItem {
  id: string;
  name: string;
  description: string;
  baselineVersion: string;
  createdAt: string;
  updatedAt: string;
  patches: VisualPatch[];
}

export interface SelectedElementInfo {
  appId: string;
  routeKey: string;
  selector: string;
  tagName: string;
  text: string;
  computedBg?: string;
  computedColor?: string;
  dataWbId?: string;
  existingPatchId?: string;
  rect?: { left: number; top: number; width: number; height: number };
}

export interface BootstrapPayload {
  apps: AppRegistryItem[];
  statesByApp: Record<string, AppStatesManifest>;
  flows: FlowDefinition[];
  proposals: ProposalItem[];
  demoStatus: Record<string, { ready: boolean; sizeKB: number }>;
  workbenchRoot: string;
  offlineMode?: boolean;
  offlineDemoHtml?: Record<string, string>;
}

declare global {
  interface Window {
    __WB_OFFLINE_BOOTSTRAP__?: BootstrapPayload;
  }
}
