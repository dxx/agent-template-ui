import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import ReactMarkdown, { defaultUrlTransform } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import './Chat.scss';
import './Markdown.scss';
import reactIcon from '../assets/react.svg';
import { createChat, getAllChats, deleteChat, generateChatTitle } from '../api/message';
import { streamChat } from '../api/chat';
import { getRouterAgents } from '../api/router';
import { useMessage } from '../components/Message';
import ModeBar from '../components/chat/ModeBar';
import AgentTaskPanel from '../components/chat/AgentTaskPanel';
import { AGENT_MODE_STORAGE_KEY, getAgentMode, getStoredRoles, resolveAgentNames, storeRoles } from '../constants/agent-modes';
import {
  convertInputMediaUrlsToMsgTags,
  convertMsgMediaUrlsToMarkdown,
  parseInputContent,
  resolveMediaTypes,
  VIDEO_EXTENSIONS
} from '../utils/chat-content';
import type { MessageResponse } from '../types/message';
import type { AgentMode, AgentTask, Approve, ChatRequest, Decision, RouterAgent } from '../types/chat';

interface HandleItem {
  type: 'process' | 'error';
  content: string;
}

// 单条消息结构
interface UIMessage {
  id: string;
  text: string;
  isUser: boolean;
  handleList: HandleItem[];
}

// 对话会话结构，包含多个消息
interface ChatItem {
  chatId: string;
  title: string;
  // 第一条消息的时间，用于列表排序
  created: number;
  messages: UIMessage[];
}

function HandleList({ items, streaming = false }: { items: HandleItem[]; streaming?: boolean }) {
  // 流式进行中默认展开，流结束自动收起；用户手动展开/收起后不再被自动切换覆盖
  const [isExpanded, setIsExpanded] = useState(streaming);
  const prevStreamingRef = useRef(streaming);

  useEffect(() => {
    if (prevStreamingRef.current !== streaming) {
      prevStreamingRef.current = streaming;
      setIsExpanded(streaming);
    }
  }, [streaming]);

  if (items.length === 0) return null;

  return (
    <div className={`handle-list ${isExpanded ? 'is-expanded' : 'is-collapsed'}`}>
      <div className={`handle-collapse ${items.length > 1 ? '' : 'is-hidden'}`} onClick={() => setIsExpanded(false)}>
        <span className="handle-arrow">▼</span>
        <span>收起</span>
      </div>
      <div className="handle-items">
        <div className="handle-items-inner">
          {items.map((item, idx) => (
            <div key={idx} className={`handle-item ${item.type}`}>
              <span className="handle-icon">{item.type === 'process' ? '🔧' : '❌'}</span>
              <span className="handle-content">{item.content}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="handle-summary" onClick={() => setIsExpanded(true)}>
        <span className="handle-arrow">▶</span>
        <span>处理过程 ({items.length} 条隐藏)</span>
      </div>
    </div>
  );
}

// 新对话的占位标题
const NEW_CHAT_TITLE = '新对话';

// 根据首条用户消息生成对话标题
function generateTitle(messages: UIMessage[]): string {
  if (messages.length === 0) return NEW_CHAT_TITLE;
  const firstUserMsg = messages.find(m => m.isUser);
  if (!firstUserMsg) return NEW_CHAT_TITLE;
  const content = firstUserMsg.text;
  return content.length > 50 ? content.slice(0, 50) : content;
}

// 将 API 响应转换为本地 ChatItem 格式
function convertResponseToChatItem(response: MessageResponse): ChatItem {
  const validMessages = response.messages.filter(msg => msg.content && !/^[\s\n]+$/.test(msg.content));
  const messages: UIMessage[] = validMessages.map(msg => ({
    id: msg.messageId,
    // 历史消息里媒体以自定义标签保存，进入 UI 前先转成 Markdown 可渲染格式。
    text: convertMsgMediaUrlsToMarkdown(msg.content.trim()),
    isUser: msg.messageType === 'user',
    handleList: [],
  }));
  return {
    chatId: response.chatId,
    // 标题优先取接口返回的，取不到再按首条用户消息截取
    title: response.title || generateTitle(messages),
    // 取第一条消息的时间
    created: validMessages[0]?.created ?? 0,
    messages,
  };
}

export default function Chat() {
  const navigate = useNavigate();
  const { showMessage } = useMessage();
  const [chatList, setChatList] = useState<ChatItem[]>([]);
  const [activeChatId, setActiveChatId] = useState<string>('');
  const [sidebarVisible, setSidebarVisible] = useState(true);
  const [input, setInput] = useState('');
  const [isMessageAreaAtBottom, setIsMessageAreaAtBottom] = useState(true);
  const [userMenuVisible, setUserMenuVisible] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [pendingApprove, setPendingApprove] = useState<Approve | null>(null);
  // 当前 Agent 模式，不同模式走不同的流式对话接口
  const [mode, setMode] = useState<AgentMode>(() => getAgentMode(localStorage.getItem(AGENT_MODE_STORAGE_KEY)));
  // 路由模式可选的代理列表
  const [routerAgents, setRouterAgents] = useState<RouterAgent[]>([]);
  // 手动指定的代理任务
  const [agentTasks, setAgentTasks] = useState<AgentTask[]>([]);
  const [agentPanelOpen, setAgentPanelOpen] = useState(false);
  // 权限模式下的用户角色，多个角色权限取并集
  const [roles, setRoles] = useState<string[]>(() => getStoredRoles());
  const [inputAreaHeight, setInputAreaHeight] = useState(0);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const messageAreaRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const inputColumnRef = useRef<HTMLDivElement>(null);
  const abortCtrlRef = useRef<AbortController | null>(null);
  const currentReplyIdRef = useRef<string>('');
  // 当前正在流式输出的消息 id，用于判断处理过程是否处于进行中
  const [streamingReplyId, setStreamingReplyId] = useState<string>('');

  const activeChat = chatList.find(chat => chat.chatId === activeChatId);
  const messages = activeChat?.messages || [];
  // 对话列表按第一条消息时间倒序排列
  const sortedChatList = useMemo(() => [...chatList].sort((a, b) => b.created - a.created), [chatList]);

  // 权限模式下只展示当前角色可调用的代理
  const visibleRouterAgents = useMemo(() => {
    if (!mode.withPermission) return routerAgents;
    const allowed = resolveAgentNames(roles, 'router');
    return routerAgents.filter(agent => allowed.has(agent.name));
  }, [mode.withPermission, roles, routerAgents]);

  // 消息、审批状态变化后滚动到底部；媒体加载完成后也会复用这个函数补滚动。
  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const messageArea = messageAreaRef.current;
    if (!messageArea) return;
    requestAnimationFrame(() => {
      const contentHeight = messageArea.scrollHeight;
      messageArea.scrollTo({ top: contentHeight, behavior });
      // 平滑滚动是异步的，期间内容可能继续变高（流式文本、媒体加载），结束后高度有变化再补滚一次
      setTimeout(() => {
        if (messageArea.scrollHeight !== contentHeight) {
          messageArea.scrollTo({ top: messageArea.scrollHeight, behavior });
        }
      }, 300);
    });
  }, []);

  const updateMessageAreaState = useCallback(() => {
    const messageArea = messageAreaRef.current;
    if (!messageArea) return;

    const bottomThreshold = 150;
    const distanceToBottom = messageArea.scrollHeight - messageArea.scrollTop - messageArea.clientHeight;
    setIsMessageAreaAtBottom(distanceToBottom <= bottomThreshold);
  }, []);

  const MESSAE_MAX_LEN = 100;

  useEffect(() => {
    scrollToBottom();
  }, [activeChatId, messages, pendingApprove, isLoading]);

  useEffect(() => {
    const messageArea = messageAreaRef.current;
    if (!messageArea) return;

    updateMessageAreaState();

    const resizeObserver = new ResizeObserver(updateMessageAreaState);
    resizeObserver.observe(messageArea);
    messageArea.addEventListener('scroll', updateMessageAreaState);
    window.addEventListener('resize', updateMessageAreaState);

    return () => {
      resizeObserver.disconnect();
      messageArea.removeEventListener('scroll', updateMessageAreaState);
      window.removeEventListener('resize', updateMessageAreaState);
    };
  }, [activeChatId, messages, pendingApprove, isLoading, updateMessageAreaState]);

  useEffect(() => {
    if (!isLoading && textareaRef.current) {
      textareaRef.current.focus();
    }
  }, [isLoading]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuVisible(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // 模式选择页切换模式后同步当前模式（同一路由内组件不会重新挂载，靠事件通知）
  useEffect(() => {
    const handleModeChange = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      setMode(getAgentMode(detail));
      // 切换模式后清空手动指定的代理任务
      setAgentTasks([]);
      setAgentPanelOpen(false);
    };
    window.addEventListener('agent-mode-change', handleModeChange);
    return () => window.removeEventListener('agent-mode-change', handleModeChange);
  }, []);

  // 路由模式下展开代理面板时再拉取代理列表
  useEffect(() => {
    if (!mode.supportsAgentTasks || !agentPanelOpen || routerAgents.length > 0) return;
    getRouterAgents()
      .then(list => setRouterAgents(list))
      .catch(err => {
        const msg = err instanceof Error ? err.message : String(err);
        showMessage('error', msg || '获取代理列表失败');
      });
  }, [mode.supportsAgentTasks, agentPanelOpen, routerAgents.length, showMessage]);

  // 输入区高度变化时同步主区域底部留白，避免消息被输入区遮挡
  useEffect(() => {
    const el = inputColumnRef.current;
    if (!el) return;
    const update = () => setInputAreaHeight(el.offsetHeight);
    update();
    const resizeObserver = new ResizeObserver(update);
    resizeObserver.observe(el);
    return () => resizeObserver.disconnect();
  }, []);

  useEffect(() => {
    const handleGetAllChats = async () => {
      setIsLoadingHistory(true);
      getAllChats()
        .then((data) => {
          // 按第一条消息时间倒序，默认选中最新的对话
          const items = (data || []).map(convertResponseToChatItem).sort((a, b) => b.created - a.created);
          setChatList(items);
          if (items.length > 0) {
            setActiveChatId(items[0].chatId);
          }
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          showMessage('error', msg || '获取最近对话失败');

          setChatList([]);
        })
        .finally(() => {
          setIsLoadingHistory(false);
        });
    }
    handleGetAllChats()
  }, []);

  // 发起流式对话请求
  const startStream = (chatId: string, body: ChatRequest) => {
    setIsLoading(true);
    setPendingApprove(null);

    // 首次消息时，创建空消息占位用于后续流式更新
    if (body.msgType === 'normal') {
      const replyId = String(Date.now()) + '_reply';
      currentReplyIdRef.current = replyId;
      setStreamingReplyId(replyId);
      setChatList(prev => prev.map(chat => {
        if (chat.chatId !== chatId) return chat;
        return { ...chat, messages: [...chat.messages, { id: replyId, text: '', isUser: false, handleList: [] }] };
      }));
    } else {
      // 审批决策等续流，过程内容仍追加到最后一条回复消息上
      setStreamingReplyId(currentReplyIdRef.current);
    }

    abortCtrlRef.current = new AbortController();

    // 路由模式下手动指定了代理任务时带上 agents，跳过后端路由模型的路由判断
    const streamBody: ChatRequest & { agents?: AgentTask[] } = { ...body };
    if (mode.supportsAgentTasks && agentTasks.length > 0) {
      streamBody.agents = agentTasks.map(task => ({ name: task.name, query: task.query }));
    }

    // 权限模式下用 user-role 请求头传递角色，多个角色逗号分隔、权限取并集
    const headers: Record<string, string> = {};
    if (mode.withPermission && roles.length > 0) {
      headers['user-role'] = roles.join(',');
    }

    streamChat({
      chatId,
      endpoint: mode.endpoint,
      body: streamBody,
      headers,
      signal: abortCtrlRef.current.signal,
      // 处理流式返回的消息
      onMessage(data) {
        if (data.msgType === 'normal' || data.msgType === 'process' || data.msgType === 'error') {
          setChatList(prev => prev.map(chat => {
            if (chat.chatId !== chatId) return chat;
            return {
              ...chat,
              messages: chat.messages.map(m => {
                if (m.id === currentReplyIdRef.current) {
                  const content = data.content || '';
                  // process/error 不展示在正文里，而是折叠到处理过程列表。
                  if (data.msgType === 'process' || data.msgType === 'error') {
                    const display = content.length > MESSAE_MAX_LEN ?
                      content.slice(0, MESSAE_MAX_LEN) + '...' : content;
                    return { ...m, handleList: [...(m.handleList || []), { type: data.msgType as 'process' | 'error', content: display }] };
                  }
                  // normal 是 SSE 增量文本，需要持续拼接到当前回复占位消息。
                  const newText = m.text ? m.text + content : content;
                  return { ...m, text: newText };
                }
                return m;
              }),
            };
          }));
        } else if (data.msgType === 'approve') {
          // 需要用户审批
          if (data.approve) {
            setPendingApprove(data.approve);
          }
        }
      },
      // 流式请求出错
      onError(err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        setChatList(prev => prev.map(chat => {
          if (chat.chatId !== chatId) return chat;
          return {
            ...chat,
            messages: chat.messages.map(m => {
              if (m.id === currentReplyIdRef.current) {
                return { ...m, handleList: [...m.handleList, { type: 'error' as const, content: errorMsg }] };
              }
              return m;
            }),
          };
        }));
        setIsLoading(false);
      },
      // 流式请求结束
      onClose() {
        setIsLoading(false);
      },
    });
  };

  // 取消正在进行的流式请求
  const handleCancel = () => {
    if (abortCtrlRef.current) {
      const chatId = activeChatId;
      abortCtrlRef.current.abort();
      if (chatId) {
        setChatList(prev => prev.map(chat => {
          if (chat.chatId !== chatId) return chat;
          return {
            ...chat,
            messages: chat.messages.map(m => {
              if (m.id === currentReplyIdRef.current) {
                return { ...m, handleList: [...m.handleList, { type: 'process' as const, content: '处理已被取消' }] };
              }
              return m;
            }),
          };
        }));
      }
      setIsLoading(false);
    }
  };

  // 用户提交审批决策（同意/拒绝）
  const handleApproveDecision = (decisionType: string, description: string) => {
    if (!pendingApprove || !activeChatId) return;
    const decision: Decision = {
      decisionId: pendingApprove.approveId,
      items: pendingApprove.items.map(() => ({
        decisionType: decisionType,
        description,
      })),
    };
    setPendingApprove(null);
    startStream(activeChatId, { msgType: 'decision', content: '', decision });
  };

  // 发送消息
  const handleSend = async () => {
    if (!input.trim() || isLoading) return;
    const text = input.trim();
    setInput('');

    let targetChatId = activeChatId;
    // 新对话还没有标题，首条消息发出后由后端异步生成
    const currentTitle = chatList.find(chat => chat.chatId === targetChatId)?.title;
    const needGenerateTitle = !currentTitle || currentTitle === NEW_CHAT_TITLE;

    // 没有选中对话时，先创建新对话
    if (!targetChatId) {
      try {
        targetChatId = await createChat();
        const newChat: ChatItem = {
          chatId: targetChatId,
          title: NEW_CHAT_TITLE,
          created: Date.now(),
          messages: [],
        };
        setChatList(prev => [newChat, ...prev]);
        setActiveChatId(targetChatId);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        showMessage('error', msg || '创建会话失败');
        return;
      }
    }

    // 添加用户消息到列表
    const newMessage: UIMessage = {
      id: String(Date.now()),
      // 本地立即展示用户消息：先转历史标签格式，再转 Markdown，和历史消息渲染保持一致。
      text: convertMsgMediaUrlsToMarkdown(convertInputMediaUrlsToMsgTags(text)),
      isUser: true,
      handleList: [],
    };
    setChatList(prev => prev.map(chat => {
      if (chat.chatId !== targetChatId) return chat;
      const updatedMessages = [...chat.messages, newMessage];
      // 首次消息时更新对话标题
      const title = chat.title === NEW_CHAT_TITLE ? generateTitle(updatedMessages) : chat.title;
      return { ...chat, messages: updatedMessages, title };
    }));

    // 异步生成标题，生成完成后覆盖本地截取的标题
    if (needGenerateTitle) {
      generateChatTitle(text, targetChatId)
        .then((title) => {
          if (!title) return;
          setChatList(prev => prev.map(chat => chat.chatId === targetChatId ? { ...chat, title } : chat));
        })
        .catch(() => {
          // 标题生成失败时保留本地截取的标题
        });
    }

    // 无后缀的媒体链接用 HEAD 探测 Content-Type 兜底，识别到后再补全本地消息的媒体展示
    const mediaTypes = await resolveMediaTypes(text);
    if (mediaTypes.size > 0) {
      const taggedText = convertMsgMediaUrlsToMarkdown(convertInputMediaUrlsToMsgTags(text, mediaTypes));
      setChatList(prev => prev.map(chat => {
        if (chat.chatId !== targetChatId) return chat;
        return {
          ...chat,
          messages: chat.messages.map(m => m.id === newMessage.id ? { ...m, text: taggedText } : m),
        };
      }));
    }

    // 发起流式请求：纯文本保持 string，包含图片/视频链接时转为多模态 content 数组。
    startStream(targetChatId, { msgType: 'normal', content: parseInputContent(text, mediaTypes) });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
  };

  // 创建新对话
  const handleNewChat = async () => {
    try {
      if (pendingApprove) {
        showMessage('warning', "请先进行审批");
        return;
      }
      const chatId = await createChat();
      const newChat: ChatItem = {
        chatId,
        title: '新对话',
        created: Date.now(),
        messages: [],
      };
      setChatList(prev => [newChat, ...prev]);
      setActiveChatId(chatId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showMessage('error', msg || '创建会话失败');
    }
  };

  // 删除指定对话
  const handleDeleteChat = async (chatId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (pendingApprove) {
      showMessage('warning', "请先进行审批");
      return;
    }
    try {
      await deleteChat(chatId);
      showMessage('success', '删除成功');
      setChatList(prev => {
        const filtered = prev.filter(c => c.chatId !== chatId);
        // 删除当前选中对话时，自动切换到其他对话
        if (activeChatId === chatId && filtered.length > 0) {
          setActiveChatId(filtered[0].chatId);
        } else if (filtered.length === 0) {
          setActiveChatId('');
        }
        return filtered;
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showMessage('error', msg || '删除失败');
    }
  };

  const markdownComponents = useMemo(() => ({
    // 图片加载后高度会变化，触发一次滚动确保最新消息仍在底部。
    img({ src, alt }: { src?: string; alt?: string }) {
      return (
        <img
          src={src || ''}
          alt={alt || '图片'}
          loading="lazy"
          className="markdown-image"
          onLoad={() => scrollToBottom()}
        />
      );
    },
    // 视频由 Markdown 链接转换而来，只对用户消息启用自定义渲染。
    a({ href, children }: { href?: string; children?: React.ReactNode }) {
      const pathname = href ? new URL(href, window.location.href).pathname.toLowerCase() : '';
      if (Array.from(VIDEO_EXTENSIONS).some(ext => pathname.endsWith(ext))) {
        return (
          <video
            src={href}
            controls
            preload="metadata"
            className="markdown-video"
            onLoadedMetadata={() => scrollToBottom()}
            onLoadedData={() => scrollToBottom()}
          />
        );
      }
      return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
    },
  }), [scrollToBottom]);

  // react-markdown 默认会过滤部分协议，这里只额外放行 base64 图片。
  const markdownUrlTransform = useCallback((url: string) => {
    if (/^data:image\/[a-zA-Z0-9.+-]+;base64,/i.test(url)) return url;
    return defaultUrlTransform(url);
  }, []);

  return (
    <div className='chat-layout'>
      {/* 左侧边栏 */}
      <aside className={`chat-sidebar ${sidebarVisible ? '' : 'collapsed'}`}>
        <div className="sidebar-header">
          <h1 className="brand-name">Agent Template</h1>
        </div>

        <button className="new-chat-btn" onClick={handleNewChat}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M12 5v14M5 12h14" />
          </svg>
          <span>新建对话</span>
        </button>

        <nav className="sidebar-nav">
          <div className="chat-list-header">
            <span className="chat-list-title">最近对话</span>
          </div>
          <div className="chat-list">
            {sortedChatList.length === 0 ? (
              <div className="chat-empty">{isLoadingHistory ? '正在加载...' : '暂无对话'}</div>
            ) : (
              sortedChatList.map(chat => (
                <div
                  key={chat.chatId}
                  className={`chat-item ${chat.chatId === activeChatId ? 'active' : ''}`}
                  onClick={() => {
                    if (pendingApprove) {
                      showMessage('warning', "请先进行审批");
                      return;
                    }
                    setActiveChatId(chat.chatId)}
                  }
                >
                  <span className="chat-title">{chat.title}</span>
                  <button
                    className="chat-delete-btn"
                    onClick={(e) => handleDeleteChat(chat.chatId, e)}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                    </svg>
                  </button>
                </div>
              ))
            )}
          </div>
        </nav>

        <div className="sidebar-footer">
          <a className="footer-text" href="https://github.com/dxx/agent-template" target="_blank" rel="noopener noreferrer">关于 Agent Template</a>
        </div>
      </aside>

      {/* 主内容区 */}
      <main className="chat-main" style={{ paddingBottom: inputAreaHeight + 44 }}>
        <div className="expand-sidebar" onClick={() => setSidebarVisible(!sidebarVisible)}>
          <svg viewBox="0 0 24 24" width="20" height="20" style={{ overflow: 'hidden', cursor: 'pointer' }}>
            <rect x="4" y="4" width="16" height="16" rx="3" ry="3" fill="none" stroke="currentColor" strokeWidth="1.5"/>
            <line x1="9" y1="4" x2="9" y2="20" stroke="currentColor" strokeWidth="1.5"/>
            {sidebarVisible ? (
              <polyline points="15,9 11.5,12 15,15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            ) : (
              <polyline points="11.5,9 15,12 11.5,15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            )}
          </svg>
        </div>
        <div className="main-header">
          <div className="header-spacer">
            <ModeBar
              mode={mode}
              roles={roles}
              onRolesChange={nextRoles => {
                setRoles(nextRoles);
                storeRoles(nextRoles);
              }}
            />
          </div>
          <div className="header-notice">内容由AI生成，可能不准确，请注意核实</div>
          <div className="user-info">
            <span
              className="user-name"
              onClick={() => setUserMenuVisible(!userMenuVisible)}
            >
              Hi, 你好
            </span>
            {userMenuVisible && (
              <div className="user-dropdown" ref={userMenuRef}>
                <button onClick={() => {
                  localStorage.removeItem('user_token');
                  navigate('/login');
                }}>退出登录</button>
              </div>
            )}
          </div>
        </div>
        {/* 消息区域 */}
        <div ref={messageAreaRef} className="chat-message-area">
          <div className="chat-messages">
            {messages.length === 0 ? (
              <div className="welcome-screen">
                <div className="welcome-logo">
                  <img src={reactIcon} width="100%" height="100%" />
                </div>
                <h2 className="welcome-title">你好，有什么可以帮你的？</h2>
              </div>
            ) : (
              <>
                {messages.map((msg) => (
                  <div key={msg.id} className={`message ${msg.isUser ? 'user' : 'assistant'}`}>
                    <div className="message-content">
                      {msg.isUser ? (
                        <div className="markdown-content markdown-body">
                          <ReactMarkdown
                            remarkPlugins={[remarkGfm]}
                            components={markdownComponents}
                            urlTransform={markdownUrlTransform}
                          >{msg.text}</ReactMarkdown>
                        </div>
                      ) : (
                        <>
                          {msg.handleList && msg.handleList.length > 0 && (
                            <HandleList items={msg.handleList} streaming={msg.id === streamingReplyId && isLoading} />
                          )}
                          {msg.text ? (
                            <div className="markdown-content markdown-body">
                              <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.text}</ReactMarkdown>
                            </div>
                          ) : isLoading ? (
                            <div className="markdown-content">处理中...</div>
                          ) : null}
                        </>
                      )}
                    </div>
                  </div>
                ))}
                {isLoading && !pendingApprove && (
                  <div className="message loading-message">
                    <span className="loading-dot" />
                    <span className="loading-dot" />
                    <span className="loading-dot" />
                  </div>
                )}
                {pendingApprove && (
                  <div className='message-content approve-message'>
                    <div className="approve-card">
                      {pendingApprove.items.map((item, idx) => (
                        <div key={idx} className="approve-item">
                          <div className="approve-name">动作: {item.name}</div>
                          <div className="approve-desc markdown-body">
                            <ReactMarkdown remarkPlugins={[remarkGfm]}>{item.description}</ReactMarkdown>
                          </div>
                        </div>
                      ))}
                      <div className="approve-actions">
                        <button className="approve-btn approve" onClick={() => handleApproveDecision('approve', '同意')}>
                          同意
                        </button>
                        <button className="approve-btn reject" onClick={() => handleApproveDecision('reject', '拒绝')}>
                          拒绝
                        </button>
                      </div>
                    </div>
                  </div>
                )}
                <div className='message-end' ref={messagesEndRef} />
              </>
            )}
          </div>
        </div>
        {!isMessageAreaAtBottom && (
          <button type="button" className="scroll-bottom-btn" onClick={() => scrollToBottom('smooth')} aria-label="滚动到底部">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 4v16" />
              <path d="M5 13l7 7 7-7" />
            </svg>
          </button>
        )}
        {/* 输入区域 */}
        <div className="chat-input-area">
          <div className="input-column" ref={inputColumnRef}>
            {mode.supportsAgentTasks && (
              <div className="agent-task-area">
                <button
                  type="button"
                  className="agent-task-toggle"
                  onClick={() => setAgentPanelOpen(!agentPanelOpen)}
                >
                  {agentPanelOpen ? '收起代理任务' : '指定代理任务'}
                  {agentTasks.length > 0 && <span className="agent-task-count">{agentTasks.length}</span>}
                </button>
                {agentPanelOpen && (
                  <AgentTaskPanel agents={visibleRouterAgents} tasks={agentTasks} onTasksChange={setAgentTasks} />
                )}
              </div>
            )}
            <div className="input-container">
              <textarea
                id="chat-input"
                ref={textareaRef}
                value={input}
                onChange={handleInput}
                onKeyDown={handleKeyDown}
                placeholder="向智能体提问"
                disabled={isLoading || !!pendingApprove}
                className='chat-input'
              />
              <button className={`send-btn ${isLoading ? 'loading' : input.trim() ? 'active' : ''}`}
                onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
                onClick={isLoading ? handleCancel : handleSend}
                disabled={!!pendingApprove && !isLoading}>
                {isLoading ? (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                    <rect x="6" y="6" width="12" height="12" rx="2" />
                  </svg>
                ) : (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M10.6254 20.3752V6.69549L5.47304 11.8478C4.93607 12.3848 4.0647 12.3848 3.52773 11.8478C2.99076 11.3109 2.99076 10.4395 3.52773 9.90252L11.0277 2.40252L11.1322 2.30877C11.6723 1.86801 12.4695 1.89901 12.973 2.40252L20.473 9.90252L20.5668 10.007C21.0075 10.5471 20.9766 11.3443 20.473 11.8478C19.9695 12.3513 19.1723 12.3823 18.6322 11.9416L18.5277 11.8478L13.3754 6.69549V20.3752C13.3754 21.1346 12.7598 21.7502 12.0004 21.7502C11.241 21.7502 10.6254 21.1346 10.6254 20.3752Z"></path>
                  </svg>
                )}
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
