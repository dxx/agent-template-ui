export interface Message {
  messageId: string;
  messageType: 'user' | 'agent';
  content: string;
  created: number;
}

export interface MessageResponse {
  chatId: string;
  // 会话标题，尚未生成时为空
  title?: string | null;
  messages: Message[];
}

export interface GenerateTitleResponse {
  title: string;
}
