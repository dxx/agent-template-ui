import { fetchEventSource } from '@microsoft/fetch-event-source';
import camelcaseKeys from 'camelcase-keys';
import snakecaseKeys from 'snakecase-keys';
import type { AgentTask, ChatRequest, ChatResponse } from '../types/chat';

export interface StreamChatOptions {
  chatId: string;
  // 流式对话接口路径，不同模式对应不同接口
  endpoint: string;
  body: ChatRequest & { agents?: AgentTask[] | null };
  // 附加请求头，权限模式用 user-role 传递角色
  headers?: Record<string, string>;
  onMessage: (data: ChatResponse) => void;
  onError?: (err: Error) => void;
  onClose?: () => void;
  signal?: AbortSignal;
}

export function streamChat(options: StreamChatOptions) {
  const token = localStorage.getItem('user_token') || '';
  const baseURL = import.meta.env.APP_API_BASE_URL || '';

  return fetchEventSource(`${baseURL}${options.endpoint}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'user-token': token,
      'chat-id': options.chatId,
      ...(options.headers || {}),
    },
    body: JSON.stringify(snakecaseKeys(options.body as unknown as Record<string, unknown>, { deep: true })),
    signal: options.signal,
    openWhenHidden: true,
    async onopen(response) {
      const contentType = response.headers.get('content-type');
      if (contentType && !contentType.includes('text/event-stream')) {
        const text = await response.text();
        let errMsg = '请求失败';
        try {
          const json = JSON.parse(text);
          errMsg = json.message || json.msg || json.detail || json.error || text;
        } catch {
          errMsg = text || `HTTP ${response.status}`;
        }
        throw new Error(errMsg);
      }
    },
    onmessage(msg) {
      if (msg.event === 'message' || msg.event === '') {
        try {
          const data = camelcaseKeys(JSON.parse(msg.data), { deep: true }) as ChatResponse;
          options.onMessage(data);
        } catch {
          console.warn('SSE 消息解析失败:', msg.data);
        }
      }
    },
    onerror(err) {
      options.onError?.(err);
      throw err;
    },
    onclose() {
      options.onClose?.();
    },
  });
}
