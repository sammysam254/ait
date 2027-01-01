import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Smartphone,
  Server,
  Radio,
  DownloadCloud,
  CheckCircle2,
  ArrowUpRight,
  Shield,
  Play,
  Sliders,
  Lock,
} from 'lucide-react';
import { ApiService } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { Device, Agent } from '../types';

export const DashboardOverview: React.FC = () => {
  const { user } = useAuth();
  const [devices, setDevices] = useState<Device[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadData();
  }, [user]);

  const loadData = async () => {
    setLoading(true);
    try {
      const devRes = await ApiService.getDevices();
      setDevices(devRes.devices || []);

      if (user?.role === 'customer' || user?.role === 'admin') {
        const agtRes = await ApiService.getAgents();
        setAgents(agtRes.agents || []);
      }
    } catch (err) {
      console.error('Failed to load dashboard data:', err);
    } finally {
      setLoading(false);
    }
  };

  const totalDevices = devices.length;
  const onlineDevices = devices.filter((d) => d.status === 'online' || d.status === 'streaming').length;
  const offlineDevices = devices.filter((d) => d.status === 'offline').length;
  const streamingDevices = devices.filter((d) => d.status === 'streaming').length;
  const onlineAgents = agents.filter((a) => a.status === 'online').length;
  const uptimePct = totalDevices > 0 ? Math.round((onlineDevices / totalDevices) * 100) : 100;

  return (
    <div className="space-y-8">
      {/* Executive Welcome Hero Card */}
      <div className="relative overflow-hidden rounded-3xl bg-[#0e101a] border border-white/[0.08] p-6 md:p-8 shadow-2xl">
        <div className="pointer-events-none absolute -top-24 -right-24 w-80 h-80 rounded-full bg-indigo-600/15 blur-[90px]" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 w-72 h-72 rounded-full bg-emerald-500/10 blur-[90px]" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-2xl space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.04] border border-white/[0.09] text-indigo-200 text-[11px] font-semibold">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_#34d399]" />
              <span>Host-Direct 60 FPS Streaming Engine Active</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-black text-white tracking-tight">
              Welcome back, {user?.fullName || user?.email?.split('@')[0]}
            </h1>
            <p className="text-sm text-gray-400 leading-relaxed max-w-xl">
              Monitor your connected Android fleet, launch ultra-low-latency browser sessions, and manage PIN-protected team access from one console.
            </p>
            {(user?.role === 'customer' || user?.role === 'admin') ? (
              <div className="pt-2 flex flex-wrap gap-3">
                <a
                  href={ApiService.getDownloadScriptUrl()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs sm:text-sm shadow-lg shadow-indigo-600/25 transition active:scale-95"
                >
                  <DownloadCloud className="h-4 w-4" />
                  <span>Download Setup Script (.bat)</span>
                </a>
                <Link
                  to="/devices"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] text-gray-100 border border-white/10 font-semibold text-xs sm:text-sm transition"
                >
                  <span>Manage Fleet</span>
                  <ArrowUpRight className="h-4 w-4 text-gray-400" />
                </Link>
              </div>
            ) : (
              <div className="pt-2 flex flex-wrap gap-3">
                <Link
                  to="/devices"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs sm:text-sm shadow-lg shadow-indigo-600/25 transition active:scale-95"
                >
                  <Smartphone className="h-4 w-4" />
                  <span>Open Assigned Devices</span>
                  <ArrowUpRight className="h-4 w-4 text-white/80" />
                </Link>
              </div>
            )}
          </div>

          {/* Right Quick Fleet Health Ring Card */}
          <div className="lg:w-64 shrink-0 rounded-2xl bg-[#090b12]/90 border border-white/[0.07] p-4 space-y-3">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-gray-400 font-semibold uppercase tracking-wider">Fleet Readiness</span>
              <span className="font-mono font-bold text-emerald-400">{uptimePct}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-white/[0.06] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-cyan-400 to-emerald-400 transition-all duration-500"
                style={{ width: `${uptimePct}%` }}
              />
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
              <div className="p-2 rounded-xl bg-white/[0.03] border border-white/[0.05]">
                <div className="text-gray-500">Online</div>
                <div className="text-base font-bold font-mono text-emerald-400">{onlineDevices}</div>
              </div>
              <div className="p-2 rounded-xl bg-white/[0.03] border border-white/[0.05]">
                <div className="text-gray-500">Hosts</div>
                <div className="text-base font-bold font-mono text-cyan-300">{onlineAgents}</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Executive KPI Metrics Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-[#0e101a] border border-white/[0.07] hover:border-white/[0.14] transition space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Total Devices</span>
            <div className="w-8 h-8 rounded-xl bg-indigo-500/15 border border-indigo-400/20 flex items-center justify-center text-indigo-300">
              <Smartphone className="h-4 w-4" />
            </div>
          </div>
          <div className="text-3xl font-black font-mono text-white">{loading ? '—' : totalDevices}</div>
          <div className="text-xs text-gray-400 flex items-center gap-1.5">
            <span className="text-emerald-400 font-semibold">{onlineDevices} online</span>
            <span className="text-gray-600">•</span>
            <span className="text-gray-500">{offlineDevices} offline</span>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-[#0e101a] border border-white/[0.07] hover:border-white/[0.14] transition space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Active Streams</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-400/20 flex items-center justify-center text-emerald-300">
              <Radio className="h-4 w-4" />
            </div>
          </div>
          <div className="text-3xl font-black font-mono text-white">{loading ? '—' : streamingDevices}</div>
          <div className="text-xs text-gray-400">Zero-hop Host-Direct H.264</div>
        </div>

        <div className="p-5 rounded-2xl bg-[#0e101a] border border-white/[0.07] hover:border-white/[0.14] transition space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Windows Hosts</span>
            <div className="w-8 h-8 rounded-xl bg-cyan-500/15 border border-cyan-400/20 flex items-center justify-center text-cyan-300">
              <Server className="h-4 w-4" />
            </div>
          </div>
          <div className="text-3xl font-black font-mono text-white">{loading ? '—' : agents.length}</div>
          <div className="text-xs text-gray-400">
            <span className="text-emerald-400 font-semibold">{onlineAgents} connected</span>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-[#0e101a] border border-white/[0.07] hover:border-white/[0.14] transition space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Security</span>
            <div className="w-8 h-8 rounded-xl bg-violet-500/15 border border-violet-400/20 flex items-center justify-center text-violet-300">
              <Shield className="h-4 w-4" />
            </div>
          </div>
          <div className="text-3xl font-black text-white">Protected</div>
          <div className="text-xs text-emerald-400 font-medium flex items-center gap-1">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Isolated Tenant Active</span>
          </div>
        </div>
      </div>

      {/* Connected Devices Grid */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Smartphone className="h-4 w-4 text-indigo-400" />
            <span>Connected Devices</span>
            <span className="px-2 py-0.5 rounded-full bg-white/[0.05] text-xs font-mono text-gray-300">
              {devices.length}
            </span>
          </h2>
          <Link to="/devices" className="text-xs font-semibold text-indigo-400 hover:text-indigo-300 transition">
            View Full Fleet &rarr;
          </Link>
        </div>

        {devices.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-white/[0.1] bg-[#0c0e17] p-10 text-center space-y-3">
            <Smartphone className="h-10 w-10 text-gray-600 mx-auto" />
            <h3 className="text-base font-semibold text-gray-200">
              {user?.role === 'assigned_user' ? 'No devices assigned yet' : 'No Android devices connected yet'}
            </h3>
            <p className="text-xs text-gray-400 max-w-sm mx-auto leading-relaxed">
              {user?.role === 'assigned_user'
                ? 'Your account owner has not assigned any active devices to you yet. Once assigned, they appear here automatically.'
                : 'Run your personalized setup.bat on your Windows PC and plug in USB-debugged Android phones.'}
            </p>
            {user?.role === 'customer' && (
              <a
                href={ApiService.getDownloadScriptUrl()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition"
              >
                <DownloadCloud className="h-3.5 w-3.5" />
                <span>Download Setup Script</span>
              </a>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {devices.map((device) => {
              const isLocked = !!device.plan_locked;
              return (
                <div
                  key={device.id}
                  className={`p-5 rounded-2xl bg-[#0e101a] border transition flex flex-col justify-between space-y-4 ${
                    isLocked ? 'border-amber-500/35' : 'border-white/[0.07] hover:border-indigo-400/35'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`h-10 w-10 rounded-xl flex items-center justify-center border shrink-0 ${
                        isLocked
                          ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                          : 'bg-white/[0.04] text-indigo-300 border-white/[0.08]'
                      }`}>
                        {isLocked ? <Lock className="h-4 w-4" /> : <Smartphone className="h-5 w-5" />}
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-white truncate">{device.device_name}</div>
                        <div className="text-xs text-gray-500 truncate">
                          {device.manufacturer} • Android {device.android_version}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide border shrink-0 ${
                        isLocked
                          ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                          : device.status === 'online'
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
                            : device.status === 'streaming'
                              ? 'bg-indigo-500/15 text-indigo-300 border-indigo-400/30'
                              : 'bg-white/[0.04] text-gray-400 border-white/10'
                      }`}
                    >
                      {isLocked ? 'Locked' : device.status}
                    </span>
                  </div>

                  <div className="text-xs text-gray-400 space-y-1.5 bg-[#080910] p-3 rounded-xl border border-white/[0.05]">
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-gray-500">Serial</span>
                      <span className="font-mono text-emerald-300 font-semibold select-all bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/20 text-[11px] truncate">
                        {device.adb_serial || 'Unknown'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-500">Resolution</span>
                      <span className="font-mono text-gray-300">{device.screen_width}×{device.screen_height}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-500">Transport</span>
                      <span className="uppercase text-[10px] font-mono text-cyan-300">{device.connection_type} • Direct</span>
                    </div>
                  </div>

                  {isLocked ? (
                    <Link
                      to="/subscription"
                      className="w-full text-center py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-gray-950 font-bold text-xs transition"
                    >
                      Upgrade Plan to Unlock
                    </Link>
                  ) : (
                    <div className="flex items-center gap-2">
                      <Link
                        to={`/viewer/${device.id}`}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs shadow-md shadow-indigo-600/20 transition"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>Open Device</span>
                      </Link>
                      {device.permissions?.can_control && (
                        <Link
                          to={`/viewer/${device.id}?control=true`}
                          className="px-3.5 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-gray-200 border border-white/10 font-semibold text-xs inline-flex items-center gap-1.5 transition"
                        >
                          <Sliders className="h-3.5 w-3.5 text-indigo-300" />
                          <span>Control</span>
                        </Link>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
