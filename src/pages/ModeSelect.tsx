import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AGENT_MODES, AGENT_MODE_STORAGE_KEY, getStoredRoles, storeRoles } from '../constants/agent-modes';
import RolePicker from '../components/chat/RolePicker';
import './ModeSelect.scss';

export default function ModeSelect() {
  const navigate = useNavigate();
  // 权限模式通过 user-role 请求头传角色，这里选择并本地保存
  const [roles, setRoles] = useState<string[]>(() => getStoredRoles());

  const handleSelect = (modeId: string) => {
    localStorage.setItem(AGENT_MODE_STORAGE_KEY, modeId);
    storeRoles(roles);
    // 聊天页已在时组件不会重新挂载，用事件通知当前页面切换模式
    window.dispatchEvent(new CustomEvent('agent-mode-change', { detail: modeId }));
    navigate('/chat');
  };

  const handleRolesChange = (nextRoles: string[]) => {
    setRoles(nextRoles);
    storeRoles(nextRoles);
  };

  return (
    <div className="mode-select-container">
      <div className="mode-select-header">
        <h1 className="mode-select-title">选择 Agent 模式</h1>
        <p className="mode-select-desc">不同模式使用不同的流式对话接口，四种模式共用同一份对话历史记录。</p>
      </div>
      <div className="mode-role-area">
        <span className="mode-role-label">用户角色</span>
        <RolePicker scope="router" value={roles} onChange={handleRolesChange} />
        <span className="mode-role-hint">带权限的模式会通过 user-role 请求头发送角色，多角色权限取并集</span>
      </div>
      <div className="mode-card-list">
        {AGENT_MODES.map(mode => (
          <button key={mode.id} className="mode-card" onClick={() => handleSelect(mode.id)}>
            <div className="mode-card-head">
              <span className="mode-card-title">{mode.label}</span>
              {mode.withPermission && <span className="mode-card-tag permission">带权限</span>}
              {mode.supportsAgentTasks && <span className="mode-card-tag router">可指定代理</span>}
            </div>
            <p className="mode-card-desc">{mode.description}</p>
            <span className="mode-card-endpoint">{mode.endpoint}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
