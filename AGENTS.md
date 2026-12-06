# AGENTS.md

本文件为 AI 编码助手在本仓库工作时的指南。

## 项目定位

Agent Template UI —— 用于调试和演示 [agent-template](https://github.com/dxx/agent-template) 后端的前端。

提供登录、会话管理、SSE 流式对话、工具调用过程展示、Human-in-the-Loop 审批能力。

**后端依赖**：默认对接 agent-template（默认 `http://localhost:8000`）。涉及接口、字段、SSE 事件结构的改动，先查后端仓库文档，不要凭空假设。

## 技术栈

React 19.3 / TypeScript 6 / Vite 8.4 (Rolldown) / React Router v7 / Sass / Axios / react-markdown + remark-gfm / @microsoft/fetch-event-source

## 包管理：只用 pnpm

项目已从 npm 迁移到 pnpm（`pnpm-lock.yaml`），**不要使用 npm / yarn**。

```bash
pnpm install          # 安装依赖
pnpm dev              # 启动开发服务（vite --mode dev，默认 5173）
pnpm build            # tsc -b && vite build --mode prod
pnpm lint             # ESLint
pnpm preview          # 本地预览构建产物
```

注意：

- `pnpm-workspace.yaml` 里用 `allowBuilds` 放行 `@parcel/watcher` 的构建脚本。pnpm 11 已不再读取 `package.json` 里的 `pnpm` 字段。
- 安全审计需显式指定 registry，npmmirror 不提供 audit 端点：`pnpm audit --registry=https://registry.npmjs.org/`
- `pnpm update` 会同步改写 `package.json` 的版本范围，提交前检查 diff。
- vite 8.4 有 command-lock：残留的后台 dev 进程会导致启动报错，先 `lsof -ti:<port>` 确认端口与进程。

## 目录结构

```text
src/
├── api/
│   ├── chat.ts              # SSE 流式对话（fetchEventSource）
│   ├── message.ts           # 会话/消息 CRUD
│   └── request.ts           # axios 实例 + 请求/响应拦截器
├── components/              # 通用组件，样式用 CSS Module（*.module.scss）
│   ├── AuthGuard.tsx        # 路由登录守卫
│   ├── Message.tsx          # 全局 toast（useMessage）
│   ├── ProgressBar.tsx      # 全局请求进度条
│   └── RouteTitle.tsx       # 按路由设置 document.title
├── pages/
│   ├── Chat.tsx             # 对话页（核心，所有消息渲染逻辑都在此单文件内）
│   ├── Chat.scss            # 对话页样式（全局类名，非 Module）
│   ├── Login.tsx / Login.scss
│   └── Markdown.scss        # 全局 markdown-body 样式
├── types/                   # chat.ts / message.ts 类型定义
├── utils/chat-content.ts    # 媒体 URL ↔ Markdown 标签互转
├── App.tsx                  # 路由配置
└── main.tsx
```

## 架构要点

### 数据流
`Chat.tsx` 是唯一的状态中心：`chatList: ChatItem[]` → `activeChatId` → 派生出 `messages` 渲染。所有更新都通过 `setChatList(prev => ...)` 不可变更新，**不要直接改 state**。

消息结构：
```ts
interface UIMessage { id: string; text: string; isUser: boolean; handleList: HandleItem[] }
interface HandleItem { type: 'process' | 'error'; content: string }
```

### SSE 流式对话（`api/chat.ts` + `Chat.tsx` 的 `startStream`）
- 请求体用 `snakecaseKeys` 转 snake_case，响应体用 `camelcaseKeys` 转 camelCase —— **接口字段方向相反，改动时注意别搞反**。
- 首条 `normal` 消息前会插入空占位消息（id 形如 `<ts>_reply`），流式内容通过 `currentReplyIdRef` 匹配并追加。
- `msgType === 'process' | 'error'` 不进正文，收进 `handleList`（内容截断到 100 字），由 `HandleList` 折叠展示。
- 取消流式用 `AbortController`（`abortCtrlRef`）。
- `openWhenHidden: true`，切后台不断流。

### 审批流（Human-in-the-Loop）
后端下发 `msgType === 'approve'` → 存入 `pendingApprove` → 渲染 `.approve-card` → 用户点同意/拒绝 → 以 `msgType: 'decision'` 再次发流式请求。

### 消息渲染
- 用户消息和 AI 正文都走 `ReactMarkdown` + `remarkGfm`，类名 `markdown-content markdown-body`。
- `HandleList` 是 `Chat.tsx` 内的局部组件，用 `grid-template-rows: 1fr → 0fr` 做折叠动画，**不要改成 `max-height` 方案**，会破坏动画。
- 图片/视频：`utils/chat-content.ts` 在输入与展示之间互转标签；`markdownComponents` 里把视频链接转成 `<video className="markdown-video">`。

### 样式约定
- 页面级样式：与页面同名的 `.scss`，用全局类名（非 CSS Module）。
- 通用组件：`*.module.scss`。
- markdown 渲染样式集中在 `pages/Markdown.scss`。
- 类名一律 kebab-case，嵌套用 SCSS 嵌套语法。
- **长文本必须能断行**：`.message-content` / `.markdown-body` / `a` / `td` 都设了 `overflow-wrap: anywhere`，新增会渲染用户输入或后端文本的容器时必须继承这一规则，否则长串会撑破布局并产生横向滚动条。

## 代码约定

- 注释、日志文案、UI 文案统一用中文。
- 组件用函数式组件 + Hooks，TS 类型显式声明，勿用 `any`（ESLint `no-explicit-any`）。
- API 层返回已解包 `response.data`（拦截器里剥掉了 axios 包装），业务层不要再 `.data`。
- 登录态：手机号写入 `localStorage.user_token`，请求头 `user-token` 由拦截器自动带上。

## 改动后的验证

```bash
pnpm lint     # 结果数量应与改动前一致
pnpm build    # 必须通过（tsc -b + vite build）
pnpm dev      # 确认能启动
```

需要真实后端才能回归的链路：登录 → 会话列表 → SSE 流式对话 → 审批卡片 → Markdown/媒体渲染。改到这些部分时，编译通过不等于功能正确，需连后端实测。
