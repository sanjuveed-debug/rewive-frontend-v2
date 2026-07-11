import { useRef, useState } from 'react';
import {
  CONNECTOR_TYPES,
  useConnections,
  useCreateConnection,
  useDeleteConnection,
  useTestConnection,
  useUploadExcel,
  type ConnectorType,
} from '../../api/connections';
import { Loading, ErrorMessage } from '../../components/shared/StateMessage';
import { useToast } from '../../components/shared/Toast';

function relativeTime(iso: string) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diffMs / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

export function ConnectionsScreen() {
  const { data: connections, isLoading, isError } = useConnections();
  const createConnection = useCreateConnection();
  const deleteConnection = useDeleteConnection();
  const testConnection = useTestConnection();
  const uploadExcel = useUploadExcel();
  const { showToast } = useToast();

  const [activeConnector, setActiveConnector] = useState<ConnectorType | null>(null);
  const [name, setName] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const openConnector = (connector: ConnectorType) => {
    setActiveConnector(connector);
    setName('');
  };

  const handleExcelChoose = () => fileInputRef.current?.click();

  const handleExcelFile = (file: File | undefined) => {
    if (!file) return;
    uploadExcel.mutate(file, {
      onSuccess: (conn) => {
        showToast(`${conn.name} connected`);
        setActiveConnector(null);
      },
      onError: () => showToast('Upload failed'),
    });
  };

  const handleCreate = () => {
    if (!activeConnector || !name.trim()) return;
    createConnection.mutate(
      { name: name.trim(), type: activeConnector.type },
      {
        onSuccess: (conn) => {
          showToast(`${conn.name} connected`);
          setActiveConnector(null);
        },
        onError: () => showToast('Could not create connection'),
      }
    );
  };

  return (
    <section className="screen">
      <h1 className="page">Connections</h1>
      <div className="sub">Connect the data sources Rewive's agents pull from — the database is already wired in by default.</div>

      <div className="card" style={{ padding: 20, marginBottom: 16 }}>
        <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 14 }}>Add a connection</div>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
          {CONNECTOR_TYPES.map((c) => (
            <div
              key={c.type}
              className="card"
              style={{ padding: 14, cursor: 'pointer', border: activeConnector?.type === c.type ? '1.5px solid var(--accent)' : undefined }}
              onClick={() => openConnector(c)}
            >
              <div style={{ fontSize: 22, marginBottom: 8 }}>{c.icon}</div>
              <div style={{ fontWeight: 600, fontSize: 13 }}>{c.label}</div>
              <div style={{ fontSize: 11.5, color: 'var(--ink-2)', marginTop: 2 }}>{c.description}</div>
            </div>
          ))}
        </div>

        {activeConnector && (
          <div style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
            <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 10 }}>
              Connect {activeConnector.label}
            </div>
            {activeConnector.type === 'excel' ? (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  style={{ display: 'none' }}
                  onChange={(e) => handleExcelFile(e.target.files?.[0])}
                />
                <button className="btn primary" onClick={handleExcelChoose} disabled={uploadExcel.isPending}>
                  {uploadExcel.isPending ? 'Uploading…' : 'Choose file'}
                </button>
              </>
            ) : (
              <div style={{ display: 'flex', gap: 10 }}>
                <input
                  placeholder={`${activeConnector.label} connection name`}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  style={{
                    flex: 1,
                    padding: '9px 12px',
                    border: '1px solid var(--border)',
                    borderRadius: 9,
                    fontSize: 13.5,
                    fontFamily: 'inherit',
                  }}
                />
                <button className="btn primary" onClick={handleCreate} disabled={createConnection.isPending || !name.trim()}>
                  {createConnection.isPending ? 'Connecting…' : 'Connect'}
                </button>
                <button className="btn ghost" onClick={() => setActiveConnector(null)}>
                  Cancel
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="card" style={{ overflow: 'hidden' }}>
        <div className="sec-head">
          <h3>Connected sources</h3>
        </div>
        {isLoading && <Loading label="Loading connections…" />}
        {isError && <ErrorMessage message="Couldn't load connections." />}
        {connections && connections.length === 0 && (
          <div className="state-msg">No connections yet — add one above.</div>
        )}
        {connections && connections.length > 0 && (
          <table className="t">
            <thead>
              <tr>
                <th>Name</th>
                <th>Type</th>
                <th>Status</th>
                <th>Added</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {connections.map((c) => (
                <tr className="row-h" key={c.id}>
                  <td style={{ fontWeight: 600 }}>
                    {c.name}
                    {c.is_default && <span className="pill indigo" style={{ marginLeft: 8 }}>Default</span>}
                  </td>
                  <td>{CONNECTOR_TYPES.find((t) => t.type === c.type)?.label ?? c.type}</td>
                  <td>
                    <span className={`pill ${c.status === 'connected' ? 'green' : 'red'}`}>{c.status}</span>
                  </td>
                  <td style={{ color: 'var(--ink-3)' }}>{relativeTime(c.created_at)}</td>
                  <td style={{ textAlign: 'right' }}>
                    <button
                      className="btn ghost sm"
                      style={{ marginRight: 8 }}
                      disabled={testConnection.isPending}
                      onClick={() =>
                        testConnection.mutate(c.id, {
                          onSuccess: (res) => showToast(`${c.name}: ${res.status}`),
                          onError: () => showToast('Test failed'),
                        })
                      }
                    >
                      Test
                    </button>
                    {!c.is_default && (
                      <button
                        className="btn ghost sm"
                        disabled={deleteConnection.isPending}
                        onClick={() => deleteConnection.mutate(c.id, { onSuccess: () => showToast(`${c.name} removed`) })}
                      >
                        Remove
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
