import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  useTools,
  useCreateAgent,
  describeAgentFocus,
  CATEGORY_OPTIONS,
  MODEL_OPTIONS,
  type CreatedAgent,
  type Tool,
} from '../../api/agentBuilder';
import { Loading, ErrorMessage } from '../../components/shared/StateMessage';
import { useToast } from '../../components/shared/Toast';
import type { AgentFormState } from './index';

const fieldStyle: React.CSSProperties = {
  width: '100%',
  border: '1px solid var(--border-strong)',
  borderRadius: 10,
  padding: '10px 14px',
  fontSize: 13.5,
  fontFamily: 'inherit',
  outline: 'none',
  color: 'var(--ink)',
  background: '#fff',
};

const categoryPillTone: Record<string, string> = {
  Finance: 'indigo',
  Data: 'teal',
  Output: 'amber',
  Ops: 'red',
  Research: 'green',
};

function toolTone(category: string) {
  return categoryPillTone[category] ?? 'gray';
}

export function ChatPanel({
  form,
  onFormChange,
  onAgentCreated,
}: {
  form: AgentFormState;
  onFormChange: (updater: AgentFormState | ((prev: AgentFormState) => AgentFormState)) => void;
  onAgentCreated: (agent: CreatedAgent) => void;
}) {
  const { data: tools, isLoading: toolsLoading, isError: toolsError } = useTools();
  const createAgent = useCreateAgent();
  const { showToast } = useToast();

  const [assistPrompt, setAssistPrompt] = useState('');
  const [assisting, setAssisting] = useState(false);
  const [created, setCreated] = useState<CreatedAgent | null>(null);
  const defaultsApplied = useRef(false);

  useEffect(() => {
    if (tools && !defaultsApplied.current) {
      defaultsApplied.current = true;
      const defaults = tools.filter((t) => t.is_default).map((t) => t.name);
      onFormChange((prev) => (prev.toolNames.length > 0 ? prev : { ...prev, toolNames: defaults }));
    }
  }, [tools, onFormChange]);

  const set = <K extends keyof AgentFormState>(key: K, value: AgentFormState[K]) => {
    onFormChange((prev) => ({ ...prev, [key]: value }));
  };

  const toggleTool = (name: string) => {
    onFormChange((prev) => ({
      ...prev,
      toolNames: prev.toolNames.includes(name)
        ? prev.toolNames.filter((n) => n !== name)
        : [...prev.toolNames, name],
    }));
  };

  const handleAssist = async () => {
    const prompt = assistPrompt.trim();
    if (!prompt) return;
    setAssisting(true);
    const text = await describeAgentFocus(prompt);
    setAssisting(false);
    if (text) {
      set('focusArea', text);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.focusArea.trim() || createAgent.isPending) return;

    createAgent.mutate(
      {
        name: form.name.trim(),
        focus_area: form.focusArea.trim(),
        category: form.category,
        max_turns: form.maxTurns,
        model: form.model,
        tool_names: form.toolNames,
        is_active: true,
      },
      {
        onSuccess: (agent) => {
          setCreated(agent);
          onAgentCreated(agent);
          showToast(`${agent.name} is live`);
        },
      },
    );
  };

  return (
    <form className="card chat" onSubmit={handleSubmit}>
      <div className="chat-head">
        <div className="logo-mark" style={{ width: 26, height: 26, fontSize: 12, borderRadius: 7 }}>R</div>
        <div style={{ fontWeight: 700, fontSize: 13.5 }}>New agent</div>
      </div>

      <div className="chat-body">
        <div>
          <div className="mini" style={{ marginBottom: 6 }}>Agent name</div>
          <input
            style={fieldStyle}
            placeholder="e.g. Cashflow Agent"
            value={form.name}
            onChange={(e) => set('name', e.target.value)}
            required
          />
        </div>

        <div>
          <div className="mini" style={{ marginBottom: 6 }}>Describe what you want (optional)</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              style={fieldStyle}
              placeholder="e.g. Track working capital and flag liquidity risk weekly"
              value={assistPrompt}
              onChange={(e) => setAssistPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAssist();
                }
              }}
            />
            <button type="button" className="btn ghost" onClick={handleAssist} disabled={assisting || !assistPrompt.trim()}>
              {assisting ? 'Thinking…' : 'Generate'}
            </button>
          </div>
        </div>

        <div>
          <div className="mini" style={{ marginBottom: 6 }}>Focus area</div>
          <textarea
            style={{ ...fieldStyle, minHeight: 90, resize: 'vertical' }}
            placeholder="What this agent does — the job it's accountable for."
            value={form.focusArea}
            onChange={(e) => set('focusArea', e.target.value)}
            required
          />
        </div>

        <div style={{ display: 'flex', gap: 14 }}>
          <div style={{ flex: 1 }}>
            <div className="mini" style={{ marginBottom: 6 }}>Category</div>
            <select style={fieldStyle} value={form.category} onChange={(e) => set('category', e.target.value)}>
              {CATEGORY_OPTIONS.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: 1 }}>
            <div className="mini" style={{ marginBottom: 6 }}>Model</div>
            <select style={fieldStyle} value={form.model} onChange={(e) => set('model', e.target.value)}>
              {MODEL_OPTIONS.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>
          <div style={{ width: 120 }}>
            <div className="mini" style={{ marginBottom: 6 }}>Max turns</div>
            <input
              type="number"
              min={1}
              max={50}
              style={fieldStyle}
              value={form.maxTurns}
              onChange={(e) => set('maxTurns', Number(e.target.value) || 1)}
            />
          </div>
        </div>

        <div>
          <div className="mini" style={{ marginBottom: 6 }}>Tools</div>
          {toolsLoading && <Loading label="Loading tools…" />}
          {toolsError && <ErrorMessage message="Couldn't load tools." />}
          {tools && (
            <div style={{ border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden' }}>
              {tools.map((tool: Tool) => (
                <label
                  key={tool.id}
                  className="pv-row"
                  style={{ alignItems: 'flex-start', gap: 12, cursor: 'pointer' }}
                >
                  <span style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                    <input
                      type="checkbox"
                      checked={form.toolNames.includes(tool.name)}
                      onChange={() => toggleTool(tool.name)}
                      style={{ marginTop: 3 }}
                    />
                    <span>
                      <div style={{ fontWeight: 600, fontSize: 12.5 }}>{tool.name}</div>
                      <div style={{ color: 'var(--ink-3)', fontSize: 11.5, marginTop: 2 }}>{tool.description}</div>
                    </span>
                  </span>
                  <span className={`pill ${toolTone(tool.category)}`}>{tool.category}</span>
                </label>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="chat-input">
        <button
          type="submit"
          className="btn primary"
          disabled={createAgent.isPending || !!created || !form.name.trim() || !form.focusArea.trim()}
        >
          {created ? '✓ Agent created' : createAgent.isPending ? 'Creating agent…' : 'Create agent'}
        </button>
        {createAgent.isError && <ErrorMessage message="Couldn't create the agent. Try again." />}
      </div>
    </form>
  );
}
