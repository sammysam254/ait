import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ShieldCheck, FileText, ArrowLeft, Lock } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export const TERMS_OF_SERVICE: { title: string; body: string }[] = [
  { title: '1. Acceptance of Terms', body: 'By accessing or using Vertext Digital (vertext.online and all customer subdomains), you agree to be bound by these Terms of Service and our Privacy Policy, including the Trust & Safety enforcement policies set out in Terms 26\u201338.' },
  { title: '2. Platform Description', body: 'Vertext Digital provides cloud-orchestrated Android device management, browser-based H.264 video streaming, remote input control, and multi-tenant team access tools.' },
  { title: '3. Eligibility & Account Registration', body: 'You must be at least 18 years old and provide accurate registration details. You are responsible for maintaining the confidentiality of your login credentials.' },
  { title: '4. Dedicated Subdomain Portals', body: 'Root access at vertext.online is reserved for platform administration and public entry; each customer organization operates on its assigned dedicated subdomain portal.' },
  { title: '5. Authorized Device Ownership', body: 'You represent and warrant that you own, or have explicit legal authorization from the owner to connect and remotely manage, every Android device and Windows host linked to your account.' },
  { title: '6. Lawful Use & Prohibited Conduct', body: 'You may not use Vertext Digital for unauthorized surveillance, fraud, spam, malware distribution, bypassing security controls of third-party property, or any unlawful activity.' },
  { title: '7. Windows Host Agent & ADB Bridge', body: 'Connecting devices requires running the Vertext Digital Host Agent on your Windows computer with USB Debugging enabled on your Android hardware.' },
  { title: '8. Device Transfer & Script Re-Enrollment', body: 'Running a new organization setup script on an existing Windows host automatically unlinks devices from the prior workspace and registers them under the new enrolling account.' },
  { title: '9. Agent Revocation', body: 'Platform or organization administrators may revoke a host agent at any time; revocation immediately disconnects the agent and removes its associated devices from the dashboard.' },
  { title: '10. Team Members & Role Permissions', body: 'Account owners are responsible for all actions performed by invited workers and assigned users within their organization portal.' },
  { title: '11. PIN-Protected Share Links', body: 'Public share links grant temporary device view or control access to anyone possessing the URL and PIN. You are responsible for revoking links when access is no longer needed.' },
  { title: '12. Subscription Plans & Device Quotas', body: 'Each plan (Starter, Enterprise, or Custom) enforces maximum active devices and Windows host limits as displayed in your Subscription dashboard.' },
  { title: '13. 5-Day Free Trial', body: 'Eligible new accounts may activate a 5-day starter trial after accepting subscription terms. Trial durations may be adjusted or ended by platform administrators.' },
  { title: '14. Billing & Payment Processing', body: 'Paid subscriptions are billed in USD (or local equivalent) via our authorized payment processor (Paystack). Access renews only upon successful payment.' },
  { title: '15. Overdue & Suspended Accounts', body: 'When a trial expires or a paid billing period ends without renewal, live device streaming is automatically suspended until payment is completed.' },
  { title: '16. Zero-Idle-Bandwidth Streaming', body: 'To conserve resources, Vertext Digital transmits live video frames only when at least one authorized viewer is actively connected to a device stream.' },
  { title: '17. Service Availability & Failover', body: 'While Vertext Digital uses multi-server failover routing for high availability, uninterrupted uptime is not guaranteed during maintenance, ISP outages, or upstream provider disruptions.' },
  { title: '18. Hardware & Network Dependencies', body: 'Stream smoothness depends on your local Windows host CPU, USB cables/hubs, Android hardware encoder health, and internet upload/download stability.' },
  { title: '19. Intellectual Property', body: 'All Vertext Digital branding, logos, web interfaces, backend software, and agent scripts remain the exclusive intellectual property of Vertext Digital.' },
  { title: '20. Account Suspension & Termination', body: 'Vertext Digital reserves the right to suspend or terminate accounts that violate these terms, abuse infrastructure, or engage in chargebacks or payment fraud.' },
  { title: '21. Data Backup Responsibility', body: 'You are solely responsible for backing up any important data, media, or configurations stored on your physical Android phones and host PCs.' },
  { title: '22. Third-Party Services', body: 'Vertext Digital integrates with third-party infrastructure providers (including Supabase, Cloudflare, Netlify, and Paystack), each governed by their own terms.' },
  { title: '23. Limitation of Liability', body: 'To the maximum extent permitted by law, Vertext Digital shall not be liable for indirect, incidental, consequential, or lost-profit damages arising from platform use.' },
  { title: '24. Modifications to Terms', body: 'Vertext Digital may update these Terms of Service at any time. Continued use of the platform after updates constitutes acceptance of the revised terms.' },
  { title: '25. Governing Law & Contact', body: 'These terms are governed by applicable commercial law. For legal, billing, or compliance inquiries, contact Vertext Digital support via your dashboard.' },

  // \u2500\u2500 TRUST & SAFETY ENFORCEMENT ENGINE \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
  {
    title: '26. Automated Trust & Safety Monitoring',
    body: 'Vertext Digital operates a continuous, automated Trust & Safety enforcement engine that monitors all platform activity \u2014 including authentication, device access, agent enrollments, sharing URL usage, API requests, WebRTC signaling, and subscription payments \u2014 for violations of these Terms of Service. The engine applies a hybrid rule-based and anomaly-detection algorithm to detect, score, and enforce against prohibited behaviour without requiring manual administrator review of every event.',
  },
  {
    title: '27. Prohibited: Unauthorized Device Access (Category A)',
    body: 'You must not: (a) attempt to access, view, or control devices belonging to another customer organization; (b) attempt to bypass multi-tenant isolation or authentication controls; (c) manipulate device ownership records; (d) access another tenant\u2019s dashboard or data without authorization; (e) abuse PIN-protected sharing URLs to gain unauthorized device access; (f) conduct PIN brute-force attacks against sharing links; or (g) attempt to bypass session expiration or extend sessions beyond their authorized duration.',
  },
  {
    title: '28. Prohibited: Malicious Remote Device Activity (Category B)',
    body: 'You must not use Vertext Digital to: (a) operate devices you do not own or have explicit authorization to control; (b) conduct unauthorized surveillance or covert monitoring of any device or person; (c) control devices belonging to other individuals without their knowledge and consent; (d) attempt to access device data beyond the scope of your authorization; (e) use remote-control functionality for any malicious, harmful, or non-consensual purpose; or (f) disable, suppress, or circumvent visible remote-access indicators or required consent mechanisms. Standard Android automation, screen mirroring for authorized devices, and legitimate development testing do not constitute violations under this category.',
  },
  {
    title: '29. Prohibited: Security Manipulation (Category C)',
    body: 'You must not: (a) attempt to extract platform secrets, JWT signing keys, service-role credentials, or backend API secrets; (b) attempt to obtain unauthorized database or administrative privileges; (c) manipulate, clone, or reuse revoked enrollment tokens or agent credentials; (d) tamper with agent authentication flows; (e) circumvent API authorization or rate-limit controls; (f) attempt to exploit known or unknown API vulnerabilities; or (g) conduct repeated unauthorized API access attempts intended to discover or exploit system weaknesses.',
  },
  {
    title: '30. Prohibited: Account Abuse (Category D)',
    body: 'You must not: (a) create new or replacement accounts after enforcement action to evade a suspension, warning, or restriction; (b) submit repeated fraudulent registrations using false identity or organization details; (c) share account credentials with unauthorized parties in ways that circumvent multi-tenant access controls; (d) transfer your account or organization access to another party without authorization; (e) abuse assigned-user permissions to access devices or features beyond those explicitly granted by the organization owner; or (f) use account manipulation to access another customer\u2019s devices or data.',
  },
  {
    title: '31. Prohibited: Platform Abuse (Category E)',
    body: 'You must not: (a) conduct excessive unauthorized connection attempts that place abnormal load on platform infrastructure; (b) deliberately disrupt, degrade, or deny service to other platform users; (c) conduct resource exhaustion attacks targeting streaming servers, signaling relays, or backend APIs; (d) execute automated attacks, credential stuffing, or scripted abuse against any Vertext Digital endpoint; or (e) maliciously manipulate or abuse sharing session mechanisms in ways that harm the platform or other users.',
  },
  {
    title: '32. Prohibited: Fraud (Category F)',
    body: 'You must not: (a) manipulate payment transactions, exploit billing systems, or attempt to obtain services without valid payment; (b) abuse payment dispute or chargeback processes where corroborating evidence establishes fraudulent intent; (c) deliberately impersonate another person, organization, or Vertext Digital personnel; or (d) obtain or attempt to obtain platform access, features, or resources through deliberate misrepresentation or fraudulent means. Failed payments resulting from genuine technical or financial issues, temporary network failures, and legitimate billing disputes are not automatically classified as fraud.',
  },
  {
    title: '33. Automated Enforcement & Graduated Penalties',
    body: 'All detected activity is independently scored on a Risk Score (0\u2013100, measuring violation severity) and a Confidence Score (0\u2013100, measuring evidence certainty). These scores are evaluated separately; a high-risk allegation supported only by weak evidence will not automatically result in severe penalties. Graduated enforcement applies: (a) Score 0\u201319: activity recorded and monitored; (b) Score 20\u201339: warning issued or additional verification required; (c) Score 40\u201359: specific operation restricted or account temporarily suspended pending verification; (d) Score 60\u201379: temporary account suspension with automated evidence review; (e) Score 80\u2013100: permanent suspension where the violation is confirmed and confidence requirements are met. For first-time minor violations the progression is: warning \u2192 restriction \u2192 temporary suspension \u2192 permanent suspension for escalating or unresolved breaches.',
  },
  {
    title: '34. Immediate Permanent Suspension for Critical Violations',
    body: 'Certain confirmed critical violations may result in immediate permanent account suspension without prior warning when direct evidence is established and the confidence score meets the required threshold. These include: (a) confirmed malicious remote access to devices without authorization; (b) confirmed exploitation of platform security vulnerabilities to access another customer\u2019s resources; (c) deliberate extraction of platform secrets or service-role credentials; (d) deliberate circumvention of security controls to gain unauthorized device access; (e) confirmed unauthorized surveillance or serious privacy abuse; (f) repeated serious violations following prior enforcement action; and (g) confirmed fraudulent identity use or account takeover.',
  },
  {
    title: '35. Effects of Account Suspension',
    body: 'Upon permanent suspension, the following are immediately revoked and terminated: (a) all active authenticated sessions and refresh tokens; (b) all active device sharing sessions and PIN-protected sharing URLs; (c) all Windows Host Agent credentials and enrollment tokens; (d) all device-control and streaming permissions; (e) all active real-time streams; and (f) all assigned-user access under the suspended organization. The suspended account email address is blocked from re-registration to prevent enforcement evasion. All enforcement evidence, audit history, and violation records are retained as required for appeal review and compliance purposes.',
  },
  {
    title: '36. Fair Enforcement Protections',
    body: 'The Trust & Safety engine is designed to avoid penalizing legitimate usage. The following are explicitly not treated as Terms of Service violations or grounds for enforcement action: (a) VPN or proxy usage; (b) dynamic or frequently changing IP addresses; (c) shared or public IP addresses (such as from cellular carriers or corporate networks); (d) owning or connecting multiple Android devices; (e) high-volume but legitimate streaming activity within subscription plan limits; (f) failed subscription payments resulting from genuine technical issues; (g) temporary network connectivity failures; (h) false-positive anomaly detection without corroborating rule violations; and (i) unusual but lawful usage patterns. All customers are evaluated under identical published rules regardless of subscription plan, geographic location, or any personal characteristic.',
  },
  {
    title: '37. Right to Appeal Automated Enforcement Decisions',
    body: 'If you believe an automated enforcement decision was made in error, you may submit an appeal directly from your Vertext Digital account dashboard. Appeals are independently reviewed. During investigation of a confirmed serious security risk, access restrictions may remain active while the review is conducted. If an appeal is upheld and the enforcement decision is overturned, full account access will be restored and a complete audit record of the appeal outcome will be maintained. Vertext Digital will notify you of the appeal outcome via the email address registered to your account.',
  },
  {
    title: '38. Enforcement Evidence & Transparency',
    body: 'Every automated enforcement decision is recorded with: (a) the specific Terms of Service rule that was triggered; (b) structured evidence references supporting the finding; (c) the calculated Risk Score and Confidence Score; (d) a severity classification; (e) the automated decision reason; and (f) a UTC timestamp. Customers may view their account enforcement status, active warnings, restriction history, and appeal outcomes from the account dashboard. Internal security evidence related to other customers\u2019 violations is never disclosed. Vertext Digital security logs are retained for a defined period, restricted to authorized platform administrators, and do not store unnecessary personal data beyond what is required for violation investigation and enforcement.',
  },
];

export const PRIVACY_TERMS: { title: string; body: string }[] = [
  { title: '1. Overview & Commitment', body: 'Vertext Digital respects your privacy and is committed to protecting the personal, organization, and device metadata processed across vertext.online and customer portals.' },
  { title: '2. Account Information Collected', body: 'When you register, we collect your name, email address, organization name, and chosen subdomain prefix to provision and secure your workspace.' },
  { title: '3. Authentication & Password Security', body: 'User passwords are never stored in plain text by Vertext Digital; authentication and password updates are handled securely through Supabase Auth.' },
  { title: '4. Device Metadata Collected', body: 'For connected Android devices, we store hardware identifiers needed for operation, including ADB serial, model, manufacturer, Android/SDK version, and screen resolution.' },
  { title: '5. Host Agent Telemetry', body: 'When a Windows Host Agent runs, we record computer name, OS version, architecture, agent version, IP address, and periodic online heartbeat timestamps.' },
  { title: '6. Real-Time Video & Control Streams', body: 'Live H.264 video frames and touch/key inputs are relayed in real time over encrypted TLS/WSS connections and are not recorded or archived on Vertext Digital servers.' },
  { title: '7. Zero-Idle-Bandwidth Privacy', body: 'When no viewer is watching a device, the host agent does not transmit video frames to Vertext Digital cloud servers.' },
  { title: '8. Share Link & Access Logs', body: 'We log share-link authentications, IP addresses, timestamps, and administrative changes in your organization Activity Logs for security auditing.' },
  { title: '9. Worker & Invitation Data', body: 'When you invite team members, we store their work email, full name, assigned role, and per-device view/control/share permissions.' },
  { title: '10. Payment Information', body: 'Card and mobile-money payment details are processed directly by Paystack. Vertext Digital stores only transaction references, plan tier, and billing dates.' },
  { title: '11. Local Browser Storage', body: 'We use browser localStorage strictly for essential session tokens (vtx_token) and active portal preferences\u2014never for third-party advertising trackers.' },
  { title: '12. Multi-Tenant Data Isolation', body: 'Each organization\u2019s devices, agents, workers, and audit logs are strictly scoped to its organization ID and dedicated subdomain.' },
  { title: '13. Data Sharing & Third Parties', body: 'We do not sell, rent, or trade your personal or device data. Data is shared only with essential infrastructure providers (Cloudflare, Supabase, Netlify, Paystack).' },
  { title: '14. Transport Encryption', body: 'All web traffic, API calls, and WebSocket control/video streams are encrypted in transit using HTTPS and WSS (TLS).' },
  { title: '15. Tokenized Agent Authentication', body: 'Host agents authenticate using hashed enrollment and agent tokens; raw secret tokens are never exposed in public API responses.' },
  { title: '16. Cross-Subdomain Session Handoff', body: 'When signing in on vertext.online, your short-lived session token is securely transferred to your dedicated subdomain and cleared from the root domain.' },
  { title: '17. Data Retention', body: 'Organization, device, and audit records are retained while your account remains active or as required for security, billing, and dispute resolution.' },
  { title: '18. Immediate Revocation & Deletion', body: 'Revoking a host agent or deleting a share link immediately invalidates active sessions and removes associated device records from your active fleet.' },
  { title: '19. Right to Access & Correction', body: 'You may view your profile, team members, devices, and activity logs at any time from your Vertext Digital dashboard and update your password in Settings.' },
  { title: '20. Right to Deletion', body: 'Organization owners may request full account and workspace deletion by contacting Vertext Digital support, subject to legal billing retention rules.' },
  { title: '21. International Data Transfers', body: 'Our multi-server relay cluster may route encrypted API and stream traffic through regional edge nodes (including EU, Middle East, and US servers) for low latency and failover.' },
  { title: '22. DNS & Network Resolution', body: 'Clients and host agents query Cloudflare DNS-over-HTTPS (pool.vertext.online) solely to discover healthy backend servers during failover.' },
  { title: '23. Children\u2019s Privacy', body: 'Vertext Digital is a business and developer platform not intended for individuals under 18 years of age, and we do not knowingly collect data from minors.' },
  { title: '24. Security Incident Response', body: 'If we detect unauthorized access affecting your workspace, we will revoke compromised tokens and notify affected organization owners promptly.' },
  { title: '25. Privacy Policy Updates', body: 'We may update these 25 Privacy Policy terms as our platform evolves. Material changes will be reflected on this page with an updated effective date.' },
];

export const LegalPage: React.FC<{ defaultTab?: 'terms' | 'privacy' }> = ({ defaultTab = 'terms' }) => {
  const location = useLocation();
  const { user } = useAuth();
  const isPrivacy = location.pathname === '/privacy' || (location.pathname !== '/terms' && defaultTab === 'privacy');
  const items = isPrivacy ? PRIVACY_TERMS : TERMS_OF_SERVICE;

  return (
    <div className="min-h-screen bg-[#0a0a0f] text-[#e8e8f0]">
      <header className="sticky top-0 z-40 bg-[#0a0a0f]/85 backdrop-blur-xl border-b border-white/[0.07]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link to={user ? '/dashboard' : '/'} className="flex items-center gap-2.5">
            <img src="/logo.jpg" alt="Vertext Digital" className="h-9 w-9 rounded-xl object-cover ring-1 ring-white/15" />
            <span className="font-extrabold text-sm sm:text-base tracking-tight text-white">
              VERTEXT <span className="text-indigo-400">DIGITAL</span>
            </span>
          </Link>

          <div className="flex items-center gap-2">
            <Link
              to="/terms"
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                !isPrivacy ? 'bg-indigo-600 text-white' : 'text-gray-400 hover:text-white hover:bg-white/5'
              }`}
            >
              Terms (38)
            </Link>
            <Link
              to="/privacy"
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                isPrivacy ? 'bg-indigo-600 text-white' : 'text-gray-400 hover:text-white hover:bg-white/5'
              }`}
            >
              Privacy (25)
            </Link>
            <Link
              to={user ? '/dashboard' : '/'}
              className="ml-2 px-3 py-1.5 rounded-lg border border-white/15 text-xs font-semibold text-gray-200 hover:bg-white/5 flex items-center gap-1.5"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{user ? 'Dashboard' : 'Home'}</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-8">
        <div className="space-y-3 border-b border-white/10 pb-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/25 text-indigo-300 text-xs font-semibold">
            {isPrivacy ? <Lock className="h-3.5 w-3.5" /> : <FileText className="h-3.5 w-3.5" />}
            <span>Vertext Digital Legal &amp; Compliance</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tight">
            {isPrivacy ? 'Privacy Policy (25 Terms)' : 'Terms of Service (38 Terms)'}
          </h1>
          <p className="text-sm text-gray-400">
            Effective Date: November 29, 2026 &bull; Applies to <span className="text-gray-200 font-mono">vertext.online</span> and all Vertext Digital customer portals.
          </p>
        </div>

        <div className="space-y-4">
          {items.map((item) => (
            <div
              key={item.title}
              className="p-5 rounded-2xl bg-[#111118] border border-white/[0.08] space-y-1.5 hover:border-indigo-500/30 transition"
            >
              <h2 className="text-sm sm:text-base font-bold text-white">{item.title}</h2>
              <p className="text-sm text-gray-400 leading-relaxed">{item.body}</p>
            </div>
          ))}
        </div>

        <div className="pt-6 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-gray-400">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span>&copy; {new Date().getFullYear()} Vertext Digital. All rights reserved.</span>
          </div>
          <div className="flex items-center gap-4">
            <Link to="/terms" className="hover:text-white underline">Terms of Service</Link>
            <Link to="/privacy" className="hover:text-white underline">Privacy Policy</Link>
            <Link to={user ? '/dashboard' : '/login'} className="text-indigo-400 hover:text-indigo-300 font-semibold">
              {user ? 'Back to Dashboard' : 'Sign In'}
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
};

export default LegalPage;
