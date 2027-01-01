import React, { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Smartphone,
  Server,
  DownloadCloud,
  Share2,
  Users,
  FileText,
  Settings,
  CreditCard,
  ShieldCheck,
  LayoutDashboard,
  LogOut,
  Menu,
  X,
  AlertTriangle,
  MessageCircle,
  Radio,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ApiService } from '../services/api';
import { TrustSafetyBanner } from '../components/TrustSafetyBanner';

const PAGE_TITLES: Record<string, { title: string; subtitle: string }> = {
  '/dashboard': { title: 'Overview', subtitle: 'Real-time fleet telemetry and quick controls' },
  '/devices': { title: 'Device Fleet', subtitle: 'Manage, stream, share, and assign connected Android phones' },
  '/agents': { title: 'Windows Agents', subtitle: 'Host computers running the Host-Direct streaming engine' },
  '/setup-script': { title: 'Setup Script', subtitle: 'Personalized Windows installer & USB debugging guide' },
  '/shared-access': { title: 'Shared Access', subtitle: 'PIN-protected device share links with instant revocation' },
  '/assigned-users': { title: 'Assigned Users', subtitle: 'Role-based team permissions and worker accounts' },
  '/activity-logs': { title: 'Activity Logs', subtitle: 'Security events, logins, and share audit history' },
  '/subscription': { title: 'Subscription & Billing', subtitle: 'Manage your plan, renewal cycle, and upgrades' },
  '/settings': { title: 'Settings', subtitle: 'Portal domain, workspace profile, and security' },
  '/admin': { title: 'Admin Portal', subtitle: 'Global platform operations and custom account pricing' },
};

const WHATSAPP_HELP_URL =
  'https://wa.me/254706499848?text=Hello%20Vertext%20Digital%20Support%2C%20I%20need%20assistance%20with%20my%20device%20fleet.';

export const DashboardLayout: React.FC = () => {
  const { user, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [subscriptionExpired, setSubscriptionExpired] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  React.useEffect(() => {
    if (user && user.role === 'customer') {
      ApiService.getSubscriptionStatus()
        .then((res) => {
          if (!res.active) {
            setSubscriptionExpired(true);
          }
        })
        .catch(() => {});
    }
  }, [user]);

  const isCustomer = user?.role === 'customer';
  const isSuperAdminEmail = user?.email?.toLowerCase().trim() === 'sammyseth260@gmail.com';
  const isAdmin = isSuperAdminEmail && user?.role === 'admin';

  const navItems = [
    { name: 'Overview', to: '/dashboard', icon: LayoutDashboard, visible: true },
    { name: 'Devices', to: '/devices', icon: Smartphone, visible: true },
    { name: 'Windows Agents', to: '/agents', icon: Server, visible: isCustomer || isAdmin },
    { name: 'Setup Script', to: '/setup-script', icon: DownloadCloud, visible: isCustomer || isAdmin },
    { name: 'Shared Access', to: '/shared-access', icon: Share2, visible: isCustomer || isAdmin },
    { name: 'Assigned Users', to: '/assigned-users', icon: Users, visible: isCustomer || isAdmin },
    { name: 'Activity Logs', to: '/activity-logs', icon: FileText, visible: true },
    { name: 'Subscription', to: '/subscription', icon: CreditCard, visible: isCustomer },
    { name: 'Settings', to: '/settings', icon: Settings, visible: true },
    { name: 'Admin Portal', to: '/admin', icon: ShieldCheck, visible: isAdmin },
  ].filter((i) => i.visible);

  const pageMeta =
    PAGE_TITLES[location.pathname] ||
    (location.pathname.startsWith('/viewer/')
      ? { title: 'Live Device Viewer', subtitle: '60 FPS Host-Direct remote session' }
      : { title: 'Vertext Digital', subtitle: 'Cloud Android Device Platform' });

  const initials = (user?.fullName || user?.email || 'VD')
    .split(/[\s@]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0].toUpperCase())
    .join('');

  return (
    <div className="min-h-screen bg-[#07080d] text-[#e8ebf4] flex flex-col md:flex-row">
      {/* Sleek Obsidian Desktop Sidebar */}
      <aside className="hidden md:flex flex-col w-64 border-r border-white/[0.06] bg-[#0a0b12] shrink-0 justify-between sticky top-0 h-screen">
        <div className="p-4 space-y-5 overflow-y-auto">
          {/* Brand Logo */}
          <Link to="/dashboard" className="flex items-center gap-3 px-2 py-1 group">
            <img
              src="/logo.jpg"
              alt="Vertext Digital"
              className="h-9 w-9 rounded-xl object-cover ring-1 ring-white/15 shadow-lg group-hover:scale-105 transition-transform"
            />
            <div>
              <div className="font-extrabold text-sm tracking-tight text-white leading-none">
                VERTEXT <span className="text-indigo-400">DIGITAL</span>
              </div>
              <div className="text-[10px] text-gray-500 tracking-widest uppercase mt-1">
                Cloud Device Platform
              </div>
            </div>
          </Link>

          {/* Active Organization Card */}
          <div className="px-3.5 py-3 rounded-2xl bg-white/[0.025] border border-white/[0.07] text-xs space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-gray-500 font-semibold uppercase tracking-widest text-[9px]">
                Workspace
              </span>
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-[10px] font-semibold text-emerald-400 capitalize">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                {user?.plan || 'starter'}
              </span>
            </div>
            <div className="font-semibold text-gray-100 truncate">
              {user?.organizationName || 'Cloud Device Farm'}
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="space-y-0.5">
            <div className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-widest text-gray-500">
              Platform
            </div>
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium transition-all ${
                      isActive
                        ? 'bg-indigo-500/[0.14] text-white border border-indigo-400/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                        : 'text-gray-400 hover:text-gray-100 hover:bg-white/[0.035] border border-transparent'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-indigo-400" />
                      )}
                      <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-indigo-300' : 'text-gray-500'}`} />
                      <span>{item.name}</span>
                    </>
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>

        {/* Bottom User & Support Footer */}
        <div className="p-4 border-t border-white/[0.06] space-y-3 bg-[#08090f]">
          {isAdmin && (
            <div className="px-3 py-1.5 rounded-xl bg-violet-500/10 border border-violet-500/25 text-[11px] text-violet-300 flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-semibold">
                <ShieldCheck className="h-3.5 w-3.5 text-violet-400" />
                <span>Super Admin</span>
              </span>
              <span className="text-[10px] font-mono text-violet-200">ROOT</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-500/30 to-cyan-500/20 border border-white/10 flex items-center justify-center text-xs font-bold text-indigo-200 shrink-0">
                {initials}
              </div>
              <div className="truncate">
                <div className="text-xs font-semibold text-gray-100 truncate">
                  {user?.fullName || user?.email}
                </div>
                <div className="text-[10px] text-gray-500 truncate">{user?.email}</div>
              </div>
            </div>
            <button
              onClick={() => {
                logout();
                navigate('/login');
              }}
              className="p-2 text-gray-400 hover:text-rose-400 hover:bg-rose-500/10 rounded-xl transition shrink-0"
              title="Sign Out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center justify-center gap-3 pt-1 text-[10px] text-gray-500">
            <Link to="/terms" className="hover:text-gray-300 transition">Terms</Link>
            <span>•</span>
            <Link to="/privacy" className="hover:text-gray-300 transition">Privacy</Link>
            <span>•</span>
            <a href={WHATSAPP_HELP_URL} target="_blank" rel="noreferrer" className="text-emerald-400/90 hover:text-emerald-300 transition">
              Support
            </a>
          </div>
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="md:hidden flex items-center justify-between px-4 py-3 border-b border-white/[0.07] bg-[#0a0b12]/95 backdrop-blur-xl sticky top-0 z-40">
        <div className="flex items-center gap-2.5">
          <img src="/logo.jpg" alt="Vertext Digital" className="h-7 w-7 rounded-lg object-cover ring-1 ring-white/15" />
          <span className="font-extrabold text-sm tracking-tight text-white">
            VERTEXT <span className="text-indigo-400">DIGITAL</span>
          </span>
        </div>
        <button
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="p-2 rounded-xl bg-white/[0.05] border border-white/10 text-gray-300"
          aria-label="Toggle Menu"
        >
          {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-b border-white/[0.07] bg-[#0b0c14] p-4 space-y-3 z-50">
          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                      isActive ? 'bg-indigo-500/20 text-white border border-indigo-400/30' : 'text-gray-400 hover:text-white'
                    }`
                  }
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.name}</span>
                </NavLink>
              );
            })}
          </nav>
          <div className="pt-3 border-t border-white/[0.07] flex justify-between items-center text-xs">
            <span className="text-gray-400 truncate max-w-[180px]">{user?.email}</span>
            <div className="flex items-center gap-3">
              <Link to="/terms" onClick={() => setMobileMenuOpen(false)} className="text-gray-400 hover:text-gray-200">Terms</Link>
              <Link to="/privacy" onClick={() => setMobileMenuOpen(false)} className="text-gray-400 hover:text-gray-200">Privacy</Link>
              <button
                onClick={() => {
                  logout();
                  navigate('/login');
                }}
                className="text-rose-400 font-semibold hover:underline"
              >
                Logout
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area with Executive Top Utility Bar */}
      <div className="flex-1 flex flex-col min-w-0 bg-[#07080d]">
        {/* Desktop Top Utility Bar */}
        <div className="hidden md:flex items-center justify-between px-8 h-16 border-b border-white/[0.06] bg-[#090a11]/80 backdrop-blur-xl sticky top-0 z-30">
          <div className="min-w-0">
            <div className="text-sm font-bold text-white leading-tight">{pageMeta.title}</div>
            <div className="text-[11px] text-gray-500 truncate">{pageMeta.subtitle}</div>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/[0.08] border border-emerald-500/20 text-[11px] font-medium text-emerald-300">
              <Radio className="h-3.5 w-3.5 text-emerald-400 animate-pulse" />
              <span>Host-Direct Engine Active</span>
            </div>
            {(isCustomer || isAdmin) && (
              <Link
                to="/setup-script"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-semibold text-gray-200 transition"
              >
                <DownloadCloud className="h-3.5 w-3.5 text-indigo-400" />
                <span>Host Agent</span>
              </Link>
            )}
            <a
              href={WHATSAPP_HELP_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-500/30 text-xs font-semibold text-emerald-300 transition"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>0706499848</span>
            </a>
          </div>
        </div>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6 md:p-8 flex flex-col max-w-[1440px] w-full mx-auto">
          <TrustSafetyBanner />
          {subscriptionExpired && isCustomer && (
            <div className="mb-6 p-4 rounded-2xl bg-gradient-to-r from-amber-500/10 via-rose-500/10 to-indigo-500/10 border border-amber-400/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg">
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-xl bg-amber-500/15 border border-amber-400/25 text-amber-300 flex items-center justify-center shrink-0">
                  <AlertTriangle className="h-4 w-4" />
                </div>
                <div className="text-xs">
                  <div className="font-semibold text-white">Subscription Expired</div>
                  <div className="text-gray-300">
                    Your plan has ended and live device access is temporarily paused. Renew to resume immediately.
                  </div>
                </div>
              </div>
              <button
                onClick={() => navigate('/subscription')}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs shadow-md shadow-indigo-600/25 transition whitespace-nowrap"
              >
                Renew Plan
              </button>
            </div>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  );
};
