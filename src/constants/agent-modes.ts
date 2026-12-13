import type { AgentMode, AgentModeId } from '../types/chat';

// 四种 Agent 模式，差异只体现在流式对话接口与是否支持手动指定代理任务
export const AGENT_MODES: AgentMode[] = [
  {
    id: 'subagent',
    label: 'Subagent 模式',
    shortLabel: 'Subagent',
    description: '主 Agent 自行拆解任务并调度子 Agent，接口 /chat/stream。',
    endpoint: '/chat/stream',
    supportsAgentTasks: false,
    withPermission: false,
  },
  {
    id: 'router',
    label: 'Router 模式',
    shortLabel: 'Router',
    description: '由路由 Agent 决定调用哪个代理，接口 /router/chat/stream，可手动指定代理任务。',
    endpoint: '/router/chat/stream',
    supportsAgentTasks: true,
    withPermission: false,
  },
  {
    id: 'subagent_permission',
    label: 'Subagent 模式（带权限）',
    shortLabel: 'Subagent+权限',
    description: '主 Agent 调用工具时带权限校验，接口 /permission/chat/stream。',
    endpoint: '/permission/chat/stream',
    supportsAgentTasks: false,
    withPermission: true,
  },
  {
    id: 'router_permission',
    label: 'Router 模式（带权限）',
    shortLabel: 'Router+权限',
    description: '路由 Agent 调用工具时带权限校验，接口 /router/permission/chat/stream，可手动指定代理任务。',
    endpoint: '/router/permission/chat/stream',
    supportsAgentTasks: true,
    withPermission: true,
  },
];

export const DEFAULT_AGENT_MODE_ID: AgentModeId = 'subagent';

// 模式选择的本地存储 key
export const AGENT_MODE_STORAGE_KEY = 'agent_mode';

// 用户角色的本地存储 key
export const USER_ROLES_STORAGE_KEY = 'user_roles';

// 角色说明，与后端 agent/permission/roles.py、tools.py、agents.py 的角色表一致
export interface PermissionRole {
  id: string;
  label: string;
  description: string;
  // 该角色只在对应体系可用，router 体系多一个 reviewer
  scopes: ('subagent' | 'router')[];
}

export const PERMISSION_ROLES: PermissionRole[] = [
  {
    id: 'guest',
    label: 'guest',
    description: '无工具与代理权限',
    scopes: ['subagent', 'router'],
  },
  {
    id: 'reader',
    label: 'reader',
    description: '可读文件与读取用户信息',
    scopes: ['subagent', 'router'],
  },
  {
    id: 'writer',
    label: 'writer',
    description: '可读写文件与读写用户信息',
    scopes: ['subagent', 'router'],
  },
  {
    id: 'researcher',
    label: 'researcher',
    description: '可调用 arxiv 检索工具',
    scopes: ['subagent', 'router'],
  },
  {
    id: 'reviewer',
    label: 'reviewer',
    description: '可调用审阅代理（仅 router 体系）',
    scopes: ['router'],
  },
];

// 角色 → 可用代理映射，与后端 agent/permission/agents.py 保持一致
export const ROLE_AGENTS: Record<string, string[]> = {
  guest: [],
  reader: ['file_manager', 'greeting'],
  writer: ['file_manager', 'greeting', 'user'],
  researcher: ['research', 'greeting'],
};

export const ROLE_ROUTER_AGENTS: Record<string, string[]> = {
  guest: [],
  reader: ['file_manager', 'greeting', 'review'],
  writer: ['file_manager', 'greeting', 'writing'],
  researcher: ['research', 'greeting'],
  reviewer: ['review', 'greeting'],
};

// 多角色取并集，得到该模式下可调用的代理名集合
export function resolveAgentNames(roles: string[], scope: 'subagent' | 'router'): Set<string> {
  const table = scope === 'router' ? ROLE_ROUTER_AGENTS : ROLE_AGENTS;
  const names = new Set<string>();
  roles.forEach(role => {
    (table[role] || []).forEach(name => names.add(name));
  });
  return names;
}

export function getAgentMode(id: string | null | undefined): AgentMode {
  return AGENT_MODES.find(mode => mode.id === id) || AGENT_MODES[0];
}

// 读取本地保存的角色列表
export function getStoredRoles(): string[] {
  try {
    const raw = localStorage.getItem(USER_ROLES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(item => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

export function storeRoles(roles: string[]) {
  localStorage.setItem(USER_ROLES_STORAGE_KEY, JSON.stringify(roles));
}
