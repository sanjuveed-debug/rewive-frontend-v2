import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import { RequireAuth } from './components/layout/RequireAuth';
import { ToastProvider } from './components/shared/Toast';
import { LoginScreen } from './screens/Login';
import { CommandCenterScreen } from './screens/CommandCenter';
import { CreateAgentScreen } from './screens/CreateAgent';
import { RunsScreen } from './screens/Runs';
import { DecisionsScreen } from './screens/Decisions';
import { PeopleScreen } from './screens/People';
import { OutcomesScreen } from './screens/Outcomes';
import { ConnectionsScreen } from './screens/Connections';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 10_000 },
  },
});

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="login" element={<LoginScreen />} />
            <Route element={<RequireAuth />}>
              <Route element={<AppLayout />}>
                <Route index element={<CommandCenterScreen />} />
                <Route path="create" element={<CreateAgentScreen />} />
                <Route path="runs" element={<RunsScreen />} />
                <Route path="decisions" element={<DecisionsScreen />} />
                <Route path="people" element={<PeopleScreen />} />
                <Route path="outcomes" element={<Navigate to="/outcomes/latest" replace />} />
                <Route path="outcomes/:runId" element={<OutcomesScreen />} />
                <Route path="connections" element={<ConnectionsScreen />} />
              </Route>
            </Route>
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
}

export default App;
