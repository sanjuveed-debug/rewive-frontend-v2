import { useState } from 'react';
import { ChatPanel } from './ChatPanel';
import { PreviewPanel } from './PreviewPanel';
import type { CreatedAgent } from '../../api/agentBuilder';

export interface AgentFormState {
  name: string;
  focusArea: string;
  category: string;
  model: string;
  maxTurns: number;
  toolNames: string[];
}

const initialForm: AgentFormState = {
  name: '',
  focusArea: '',
  category: 'finance',
  model: 'claude-sonnet-4-6',
  maxTurns: 10,
  toolNames: [],
};

export function CreateAgentScreen() {
  const [form, setForm] = useState<AgentFormState>(initialForm);
  const [createdAgent, setCreatedAgent] = useState<CreatedAgent | null>(null);

  return (
    <section className="screen">
      <h1 className="page">Create an agent</h1>
      <div className="sub">Name it, describe what it does, and choose the tools it can call — Rewive builds the agent from a real form, no wizard required.</div>

      <div className="grid create-wrap">
        <ChatPanel
          form={form}
          onFormChange={setForm}
          onAgentCreated={setCreatedAgent}
        />
        <PreviewPanel form={form} createdAgent={createdAgent} />
      </div>
    </section>
  );
}
