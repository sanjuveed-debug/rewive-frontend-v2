import { Avatar } from '../../components/shared/Avatar';
import { getCurrentUser } from '../../api/auth';
import type { CreatedAgent } from '../../api/agentBuilder';
import type { AgentFormState } from './index';

function initialsFor(name: string) {
  const parts = name.trim().split(/\s+/);
  return parts.slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('') || 'U';
}

export function PreviewPanel({ form, createdAgent }: { form: AgentFormState; createdAgent: CreatedAgent | null }) {
  const user = getCurrentUser();
  const isLive = !!createdAgent;
  const toolNames = isLive ? createdAgent.tool_names : form.toolNames;

  return (
    <div className="card preview">
      <div className="ph">
        ⚡ Agent preview
        <span className={`pill ${isLive ? 'green' : 'gray'}`} style={{ marginLeft: 'auto' }}>
          {isLive ? 'Live' : 'Draft'}
        </span>
      </div>
      <div className="pv-row"><span className="l">Name</span><span className="v">{(isLive ? createdAgent.name : form.name) || '—'}</span></div>
      <div className="pv-row"><span className="l">Focus area</span><span className="v">{(isLive ? createdAgent.focus_area : form.focusArea) || '—'}</span></div>
      <div className="pv-row"><span className="l">Category</span><span className="v">{isLive ? createdAgent.category : form.category}</span></div>
      <div className="pv-row"><span className="l">Model</span><span className="v">{isLive ? createdAgent.model : form.model}</span></div>
      <div className="pv-row"><span className="l">Max turns</span><span className="v">{isLive ? createdAgent.max_turns : form.maxTurns}</span></div>
      <div className="pv-row">
        <span className="l">Tools</span>
        <span className="v">{toolNames.length} selected{toolNames.length ? ` — ${toolNames.join(', ')}` : ''}</span>
      </div>
      <div className="pv-row">
        <span className="l">Owner</span>
        <span className="v">
          {user ? (
            <span className="human">
              <Avatar initials={initialsFor(user.name)} background="#4F46E5" size={20} fontSize={9} />
              {user.name}
            </span>
          ) : (
            '—'
          )}
        </span>
      </div>
      <div className="pv-foot">
        <div style={{ fontSize: 11.5, color: 'var(--ink-3)', lineHeight: 1.5 }}>
          Every run is logged to the Decision Ledger with its outcome, owner and impact — that's the accountability contract.
        </div>
      </div>
    </div>
  );
}
