import camelcaseKeys from 'camelcase-keys';
import request from './request';
import type { MessageResponse, GenerateTitleResponse } from '../types/message';

export async function createChat(): Promise<string> {
  return request.post('/message/chat/create').then((res: any) => res.data);
}

export async function getAllChats(): Promise<MessageResponse[]> {
  return request.get('/message/all').then((res: any) => camelcaseKeys(res.data, { deep: true }) as MessageResponse[]);
}

export async function getChatMessages(chatId: string): Promise<MessageResponse> {
  return request.get(`/message/chat/${chatId}`).then((res: any) => camelcaseKeys(res.data, { deep: true }) as MessageResponse);
}

// 异步生成会话标题，传入 chatId 时后端会同时把标题写回该对话。
export async function generateChatTitle(content: string, chatId?: string): Promise<string> {
  const res = await request.post('/message/chat/generate-title', { content, chat_id: chatId ?? null });
  const data = res.data as GenerateTitleResponse | undefined;
  return data?.title ?? '';
}

export async function deleteChat(chatId: string): Promise<boolean> {
  return request.delete(`/message/chat/${chatId}`).then((res: any) => res.data);
}

export async function deleteAllChats(): Promise<boolean> {
  return request.delete('/message/all').then((res: any) => res.data);
}
