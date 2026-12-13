import { useNavigate } from 'react-router-dom';
import type { AgentMode } from '../../types/chat';
import RolePicker from './RolePicker';
import styles from './ModeBar.module.scss';

interface Props {
  mode: AgentMode;
  roles: string[];
  onRolesChange: (roles: string[]) => void;
}

// 顶部模式标识，点击可进入模式选择页
export default function ModeBar({ mode, roles, onRolesChange }: Props) {
  const navigate = useNavigate();

  return (
    <div className={styles.modeBar}>
      <span className={styles.modeName} title={mode.label}>{mode.shortLabel}</span>
      {mode.withPermission && (
        <>
          <span className={styles.permissionTag}>带权限</span>
          <RolePicker
            scope={mode.supportsAgentTasks ? 'router' : 'subagent'}
            value={roles}
            onChange={onRolesChange}
          />
        </>
      )}
      <button type="button" className={styles.switchBtn} onClick={() => navigate('/mode')}>切换模式</button>
    </div>
  );
}
