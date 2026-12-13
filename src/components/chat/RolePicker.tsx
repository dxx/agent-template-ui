import { useEffect, useRef, useState } from 'react';
import { PERMISSION_ROLES } from '../../constants/agent-modes';
import styles from './RolePicker.module.scss';

interface Props {
  scope: 'subagent' | 'router';
  value: string[];
  onChange: (roles: string[]) => void;
}

// 权限模式的角色选择器，多选角色取并集，最终以 user-role 请求头传给后端
export default function RolePicker({ scope, value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const availableRoles = PERMISSION_ROLES.filter(role => role.scopes.includes(scope));

  const toggle = (roleId: string) => {
    if (value.includes(roleId)) {
      onChange(value.filter(item => item !== roleId));
      return;
    }
    onChange([...value, roleId]);
  };

  const label = value.length > 0 ? value.join(',') : '未选择';

  return (
    <div className={styles.wrapper} ref={wrapperRef}>
      <button type="button" className={styles.trigger} onClick={() => setOpen(!open)}>
        <span className={styles.triggerLabel}>角色: {label}</span>
        <span className={styles.arrow}>▼</span>
      </button>
      {open && (
        <div className={styles.panel}>
          {availableRoles.map(role => (
            <label key={role.id} className={styles.roleRow}>
              <input
                type="checkbox"
                checked={value.includes(role.id)}
                onChange={() => toggle(role.id)}
              />
              <span className={styles.roleName}>{role.label}</span>
              <span className={styles.roleDesc}>{role.description}</span>
            </label>
          ))}
          <div className={styles.hint}>多角色权限取并集，通过 user-role 请求头发送</div>
        </div>
      )}
    </div>
  );
}
