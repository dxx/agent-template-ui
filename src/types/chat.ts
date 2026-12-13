export type RequestMsgType = 'normal' | 'decision';

export type ResponseMsgType = 'normal' | 'process' | 'approve' | 'error';

export interface TextBlock {
  type: 'text';
  text: string;
}

export interface ImageBlock {
  type: 'image_url';
  imageUrl: Record<string, unknown>;
}

export interface VideoBlock {
  type: 'video_url';
  videoUrl: Record<string, unknown>;
}

export type MultimodalBlock = TextBlock | ImageBlock | VideoBlock;

export type ChatContent = string | MultimodalBlock[];

export interface ApproveItem {
  name: string;
  description: string;
  decisions: string[];
}

export interface Approve {
  approveId: string;
  items: ApproveItem[];
}

export interface DecisionItem {
  decisionType: string;
  description: string;
}

export interface Decision {
  decisionId: string;
  items: DecisionItem[];
}

export interface ChatRequest {
  msgType: RequestMsgType;
  content: ChatContent;
  decision?: Decision | null;
}

// 指定调用的代理及任务内容，指定后后端跳过路由模型的路由判断
export interface AgentTask {
  name: string;
  query: string;
}

// 后端可路由的代理列表
export interface RouterAgent {
  name: string;
  description: string;
}

export type AgentModeId = 'subagent' | 'router' | 'subagent_permission' | 'router_permission';

export interface AgentMode {
  id: AgentModeId;
  label: string;
  shortLabel: string;
  description: string;
  // 流式对话接口路径
  endpoint: string;
  // 是否支持手动指定代理任务（仅路由模式）
  supportsAgentTasks: boolean;
  // 是否带工具权限
  withPermission: boolean;
}

export interface ChatResponse {
  msgId: string;
  msgType: ResponseMsgType;
  content?: string | null;
  approve?: Approve | null;
  created: number;
}
