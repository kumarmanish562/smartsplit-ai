import { useEffect, useState } from 'react';
import { Activity, CheckCircle2, XCircle } from 'lucide-react';

type BackendStatus = 'checking' | 'connected' | 'offline';

interface HealthPayload {
  status: string;
  service: string;
  timestamp: string;
}

export default function App() {
  const [status, setStatus] = useState<BackendStatus>('checking');
  const [health, setHealth] = useState<HealthPayload | null>(null);

  useEffect(() => {
    let active = true;

    fetch('http://localhost:8080/api/health')
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: HealthPayload = await res.json();
        if (active) {
          setHealth(data);
          setStatus(data.status === 'ok' ? 'connected' : 'offline');
        }
      })
      .catch(() => {
        if (active) {
          setHealth(null);
          setStatus('offline');
        }
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/80 p-8 shadow-xl">
        <div className="flex items-center gap-3 mb-3">
          <div className="h-10 w-10 rounded-xl bg-indigo-500/20 text-indigo-400 flex items-center justify-center">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              SmartSplit AI
            </h1>
            <p className="text-sm text-slate-400">
              Web Dashboard (Vite + React)
            </p>
          </div>
        </div>

        <div className="mt-6 rounded-xl border border-slate-800 bg-slate-950/70 p-4 flex items-center justify-between">
          <span className="text-sm font-medium text-slate-300">
            Backend API
          </span>

          {status === 'checking' && (
            <span className="text-xs font-medium text-slate-400">
              Checking...
            </span>
          )}

          {status === 'connected' && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Connected
            </span>
          )}

          {status === 'offline' && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/15 px-3 py-1 text-xs font-semibold text-rose-400">
              <XCircle className="h-3.5 w-3.5" />
              Offline
            </span>
          )}
        </div>

        {health && (
          <p className="mt-3 text-xs text-slate-500">
            Service: {health.service} · {health.timestamp}
          </p>
        )}
      </div>
    </main>
  );
}
