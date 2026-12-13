import camelcaseKeys from 'camelcase-keys';
import request from './request';
import type { RouterAgent } from '../types/chat';

// 获取路由 Agent 可调用的代理列表
export async function getRouterAgents(): Promise<RouterAgent[]> {
  const res = await request.get('/router/chat/agents');
  return camelcaseKeys(res?.data ?? [], { deep: true }) as RouterAgent[];
}
