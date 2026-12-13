import type { AgentTask, RouterAgent } from '../../types/chat';
import styles from './AgentTaskPanel.module.scss';

interface Props {
  agents: RouterAgent[];
  tasks: AgentTask[];
  onTasksChange: (tasks: AgentTask[]) => void;
}

// 路由模式专属：手动指定要调用的代理及各自任务，不选则由后端路由模型自动判断
export default function AgentTaskPanel({ agents, tasks, onTasksChange }: Props) {
  const isChecked = (name: string) => tasks.some(task => task.name === name);

  const handleToggle = (name: string) => {
    if (isChecked(name)) {
      onTasksChange(tasks.filter(task => task.name !== name));
      return;
    }
    onTasksChange([...tasks, { name, query: '' }]);
  };

  const handleQueryChange = (name: string, query: string) => {
    onTasksChange(tasks.map(task => (task.name === name ? { ...task, query } : task)));
  };

  if (agents.length === 0) {
    return (
      <div className={styles.panel}>
        <div className={styles.hint}>暂无可用代理，将由路由模型自动判断</div>
      </div>
    );
  }

  return (
    <div className={styles.panel}>
      <div className={styles.agentList}>
        {agents.map(agent => (
          <div key={agent.name} className={styles.agentRow}>
            <label className={styles.agentLabel}>
              <input
                type="checkbox"
                checked={isChecked(agent.name)}
                onChange={() => handleToggle(agent.name)}
              />
              <span className={styles.agentName}>{agent.name}</span>
            </label>
            <span className={styles.agentDesc} title={agent.description}>{agent.description}</span>
            {isChecked(agent.name) && (
              <input
                className={styles.queryInput}
                placeholder={`给 ${agent.name} 的任务描述`}
                value={tasks.find(task => task.name === agent.name)?.query ?? ''}
                onChange={(e) => handleQueryChange(agent.name, e.target.value)}
              />
            )}
          </div>
        ))}
      </div>
      {tasks.length > 0 && (
        <div className={styles.hint}>已指定 {tasks.length} 个代理任务，其余请求交给路由模型判断</div>
      )}
    </div>
  );
}
