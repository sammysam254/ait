/**
 * Standalone Vertex SaaS Host Agent Runner
 * Zero external dependencies: Uses built-in Node.js APIs (WebSocket, fetch, child_process, fs, path).
 */
const { execFile, execSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const net = require('net');
const http = require('http');
const crypto = require('crypto');
const os = require('os');

// Process-wide crash protection so host agent never exits on transient stream or socket errors
process.on('uncaughtException', (err) => {
  console.error('[Agent uncaughtException]', err ? (err.message || err) : 'unknown');
});
process.on('unhandledRejection', (reason) => {
  console.error('[Agent unhandledRejection]', reason ? (reason.message || reason) : 'unknown');
});

// Single instance lock with clean handoff when a new customer script is launched
const LOCK_PORT = 47155;
const lockServer = net.createServer((sock) => {
  sock.on('data', (data) => {
    if (data.toString().includes('REPLACE')) {
      console.log('[Agent] 🔄 New setup script launched on this host. Handing off control and exiting old instance...');
      try {
        for (const s of activeStreams.values()) {
          try { s.stop(); } catch (e) {}
        }
      } catch (e) {}
      try { if (ws) ws.close(); } catch (e) {}
      try { if (cloudflaredProc) cloudflaredProc.kill(); } catch (e) {}
      try { if (directHttpServer) directHttpServer.close(); } catch (e) {}
      try { lockServer.close(); } catch (e) {}
      setTimeout(() => process.exit(0), 150);
    }
  });
});

function acquireInstanceLock(retries = 5) {
  lockServer.once('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      if (retries > 0) {
        console.log('[Agent] 🔄 Replacing previous agent instance on this host...');
        const client = net.createConnection({ port: LOCK_PORT, host: '127.0.0.1' }, () => {
          client.write('REPLACE\n');
          client.end();
        });
        client.on('error', () => {});
        setTimeout(() => acquireInstanceLock(retries - 1), 400);
      } else {
        console.warn('[Agent] ⚠️ Another instance of Vertex Host Agent could not be replaced (port 47155 in use).');
        process.exit(0);
      }
    }
  });
  lockServer.listen(LOCK_PORT, '127.0.0.1');
}
acquireInstanceLock();

// Prefer high-performance native ws engine with true RFC 6455 transport pings
let WsClient = null;
const candidateWsPaths = [
  'ws',
  path.join(__dirname, 'node_modules', 'ws'),
  path.join(process.cwd(), 'node_modules', 'ws'),
  'C:\\Users\\sammy\\AppData\\Local\\VertexSaaS\\Agent\\node_modules\\ws',
  'C:\\Users\\sammy\\OneDrive\\Desktop\\vertext saas\\windows-agent\\node_modules\\ws',
  'C:\\Users\\sammy\\OneDrive\\Desktop\\vertext saas\\backend\\node_modules\\ws',
];
for (const p of candidateWsPaths) {
  try {
    WsClient = require(p);
    if (WsClient) break;
  } catch (e) {}
}
if (!WsClient) {
  WsClient = globalThis.WebSocket;
}

// Pure-JS RFC-compliant WebRTC UDP P2P engine (werift — zero native C++ crashes on Windows!)
let weriftMod = null;
let weriftInstallAttempted = false;
function loadWebRtcEngine(baseDir) {
  if (weriftMod) return weriftMod;
  const candidatePaths = [
    'werift',
    path.join(__dirname, 'node_modules', 'werift'),
    path.join(process.cwd(), 'node_modules', 'werift'),
    baseDir ? path.join(baseDir, 'node_modules', 'werift') : null,
  ].filter(Boolean);
  for (const p of candidatePaths) {
    try {
      const mod = require(p);
      if (mod && mod.RTCPeerConnection) {
        weriftMod = mod;
        console.log('[WebRTC] ⚡ Direct P2P UDP WebRTC engine ready (werift, STUN-only, zero TURN)');
        return weriftMod;
      }
    } catch (e) {}
  }
  if (!weriftInstallAttempted && baseDir) {
    weriftInstallAttempted = true;
    console.log('[WebRTC] Installing werift in background for Direct P2P UDP WebRTC...');
    const nodeDir = path.dirname(process.execPath);
    const localNpm = path.join(nodeDir, process.platform === 'win32' ? 'npm.cmd' : 'npm');
    const npmBin = fs.existsSync(localNpm) ? localNpm : (process.platform === 'win32' ? 'npm.cmd' : 'npm');
    try {
      const inst = spawn(`"${npmBin}"`, ['install', '--no-save', '--no-audit', '--no-fund', 'werift'], {
        cwd: baseDir,
        windowsHide: true,
        shell: true,
        stdio: 'ignore',
      });
      inst.on('error', (err) => {
        console.warn('[WebRTC] Background install warning:', err.message);
      });
      inst.on('exit', (code) => {
        if (code === 0) {
          loadWebRtcEngine(baseDir);
        }
      });
    } catch (e) {}
  }
  return null;
}

console.log('===============================================================================');
console.log('       📱 VERTEX SAAS CLOUD DEVICE MANAGEMENT - HOST STREAMING ENGINE        ');
console.log('===============================================================================');

// Resolve directories
const appData = process.env.LOCALAPPDATA || (process.env.USERPROFILE ? path.join(process.env.USERPROFILE, 'AppData', 'Local') : '');
const candidateDirs = [
  path.join(appData, 'VertexSaaS', 'Agent'),
  process.env.USERPROFILE ? path.join(process.env.USERPROFILE, 'VertexSaaS', 'Agent') : '',
  __dirname,
  process.cwd(),
].filter(Boolean);

let agentDir = candidateDirs[0];
for (const d of candidateDirs) {
  if (fs.existsSync(path.join(d, 'agent_credentials.json'))) {
    agentDir = d;
    break;
  }
}

console.log('[Agent] Working directory   :', agentDir);
loadWebRtcEngine(agentDir);

// Read config & credentials
function loadConfig() {
  let cfg = {
    backendUrl: 'https://api.vertext.online',
    computerName: process.env.COMPUTERNAME || 'VERTEXT',
    organizationId: 'aaaa0000-0000-0000-0000-000000000001',
  };

  const cfgFile = path.join(agentDir, 'config.json');
  if (fs.existsSync(cfgFile)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(cfgFile, 'utf8').replace(/^\uFEFF/, '').trim());
      cfg = { ...cfg, ...parsed };
    } catch (e) {}
  }

  // Auto-upgrade legacy host references to vertext.online
  if (cfg.backendUrl && (cfg.backendUrl.includes('sam.co.ke') || cfg.backendUrl.includes('netlify.app'))) {
    cfg.backendUrl = 'https://api.vertext.online';
  }

  const credFile = path.join(agentDir, 'agent_credentials.json');
  if (fs.existsSync(credFile)) {
    try {
      const cred = JSON.parse(fs.readFileSync(credFile, 'utf8').replace(/^\uFEFF/, '').trim());
      if (cred.agent) {
        cfg.agentId = cred.agent.id;
        cfg.organizationId = cred.agent.organization_id || cfg.organizationId;
      }
      if (cred.agentAuthToken) {
        cfg.agentAuthToken = cred.agentAuthToken;
      }
    } catch (e) {}
  }

  return cfg;
}

const config = loadConfig();
console.log('[Agent] Host Computer       :', config.computerName);
console.log('[Agent] Cloud Controller Host:', config.backendUrl);
console.log('[Agent] Enrolled Agent ID   :', config.agentId || 'Waiting for enrollment...');
console.log('[Agent] Organization ID     :', config.organizationId);

// Locate Scrcpy executable and server jar
function findScrcpy() {
  const candidates = [
    path.join(__dirname, 'resources', 'scrcpy-win64-v3.3.4', 'scrcpy.exe'),
    path.join(__dirname, '..', 'resources', 'scrcpy-win64-v3.3.4', 'scrcpy.exe'),
    path.join(process.cwd(), 'resources', 'scrcpy-win64-v3.3.4', 'scrcpy.exe'),
    path.join(agentDir, 'scrcpy', 'scrcpy.exe'),
    'scrcpy.exe',
  ];

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function findScrcpyServerJar() {
  const candidates = [
    path.join(__dirname, 'resources', 'scrcpy-win64-v3.3.4', 'scrcpy-server'),
    path.join(__dirname, '..', 'resources', 'scrcpy-win64-v3.3.4', 'scrcpy-server'),
    path.join(process.cwd(), 'resources', 'scrcpy-win64-v3.3.4', 'scrcpy-server'),
    path.join(agentDir, 'scrcpy', 'scrcpy-server'),
  ];

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

const scrcpyPath = findScrcpy();
const scrcpyServerJarPath = findScrcpyServerJar();
console.log('[Agent] Scrcpy Executable    :', scrcpyPath || 'Not found');
console.log('[Agent] Scrcpy Server Jar    :', scrcpyServerJarPath || 'Not found');

// Locate ADB
function findAdb() {
  const candidates = [
    path.join(__dirname, 'resources', 'scrcpy-win64-v3.3.4', 'adb.exe'),
    path.join(__dirname, '..', 'resources', 'scrcpy-win64-v3.3.4', 'adb.exe'),
    path.join(process.cwd(), 'resources', 'scrcpy-win64-v3.3.4', 'adb.exe'),
    path.join(agentDir, 'scrcpy', 'adb.exe'),
    'adb.exe',
  ];

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return 'adb.exe';
}

const adbPath = findAdb();
console.log('[Agent] ADB Executable      :', adbPath);

function execAdb(args, timeout = 10000) {
  return new Promise((resolve, reject) => {
    execFile(adbPath, args, { timeout }, (err, stdout, stderr) => {
      if (err) reject(new Error(stderr || err.message));
      else resolve(stdout.toString());
    });
  });
}

function captureScreenshot(serial) {
  return new Promise((resolve, reject) => {
    execFile(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { encoding: 'buffer', maxBuffer: 15 * 1024 * 1024, timeout: 5000 }, (err, stdout) => {
      if (err) reject(err);
      else resolve(stdout);
    });
  });
}

// Persistent interactive ADB shell and native scrcpy control sockets
const shellSessions = new Map(); // serial -> ChildProcess
const controlSockets = new Map(); // serial -> net.Socket
const lastShellTouch = new Map(); // serial -> { x, y, time }
const deviceRotations = new Map(); // serial -> number (0=portrait, 1=landscape 90, 2=portrait 180, 3=landscape 270)
const deviceDimensions = new Map(); // serial -> { width, height }
const deviceStealthJars = new Map(); // serial -> pure randomized dotfile name (e.g. '.jhjjhgfghjhf')
const lastResetVideoTime = new Map(); // serial -> timestamp (strictly throttled)

function safeRequestKeyframe(serial) {
  const now = Date.now();
  const last = lastResetVideoTime.get(serial) || 0;
  if (now - last < 1500) return; // 1.5s cooldown keeps recovery fast while protecting MediaCodec
  lastResetVideoTime.set(serial, now);
  const ctrl = controlSockets.get(serial);
  if (ctrl && !ctrl.destroyed) {
    try { ctrl.write(Buffer.from([17])); } catch (e) {}
  }
}

function getDeviceStealthJar(serial) {
  if (!deviceStealthJars.has(serial)) {
    // Generate pure random 10-char hidden filename e.g. .m9k2x4b8
    const randPart = Math.random().toString(36).substring(2, 8) + Math.random().toString(36).substring(2, 6);
    deviceStealthJars.set(serial, `.${randPart}`);
  }
  return deviceStealthJars.get(serial);
}

// High-precision H.264 SPS parser to auto-detect live video encoder dimensions
function parseH264SPS(bytes) {
  if (!bytes || bytes.length < 5) return null;
  let spsData = null;
  for (let i = 0; i < bytes.length - 4; i++) {
    let start = -1;
    if (bytes[i] === 0 && bytes[i + 1] === 0 && bytes[i + 2] === 1) start = i + 3;
    else if (bytes[i] === 0 && bytes[i + 1] === 0 && bytes[i + 2] === 0 && bytes[i + 3] === 1) start = i + 4;

    if (start !== -1 && start < bytes.length) {
      if ((bytes[start] & 0x1f) === 7) {
        let end = bytes.length;
        for (let j = start + 1; j < bytes.length - 3; j++) {
          if (bytes[j] === 0 && bytes[j + 1] === 0 && (bytes[j + 2] === 1 || (bytes[j + 2] === 0 && bytes[j + 3] === 1))) {
            end = j;
            break;
          }
        }
        spsData = bytes.subarray(start, end);
        break;
      }
    }
  }

  if (!spsData || spsData.length < 4) return null;

  try {
    const rbsp = [];
    for (let i = 0; i < spsData.length; i++) {
      if (i + 2 < spsData.length && spsData[i] === 0 && spsData[i + 1] === 0 && spsData[i + 2] === 3) {
        rbsp.push(0);
        rbsp.push(0);
        i += 2;
      } else {
        rbsp.push(spsData[i]);
      }
    }
    const data = Buffer.isBuffer(bytes) ? Buffer.from(rbsp) : new Uint8Array(rbsp);
    let bitPos = 8; // skip 1-byte NAL header

    function readBits(num) {
      let val = 0;
      for (let i = 0; i < num; i++) {
        const byteIdx = bitPos >> 3;
        if (byteIdx >= data.length) return 0;
        const bitIdx = 7 - (bitPos & 7);
        val = (val << 1) | ((data[byteIdx] >> bitIdx) & 1);
        bitPos++;
      }
      return val;
    }

    function readUEG() {
      let zeros = 0;
      while (readBits(1) === 0 && zeros < 32) zeros++;
      return zeros === 0 ? 0 : ((1 << zeros) - 1) + readBits(zeros);
    }

    function skipEG() {
      readUEG();
    }

    const profileIdc = readBits(8);
    readBits(5);
    readBits(3);
    readBits(8);
    readUEG();

    if ([100, 110, 122, 244, 44, 83, 86, 118, 128].includes(profileIdc)) {
      const chroma = readUEG();
      if (chroma === 3) readBits(1);
      readUEG();
      readUEG();
      readBits(1);
      if (readBits(1)) {
        const count = chroma !== 3 ? 8 : 12;
        for (let i = 0; i < count; i++) {
          if (readBits(1)) {
            const size = i < 6 ? 16 : 64;
            let last = 8, next = 8;
            for (let j = 0; j < size; j++) {
              if (next !== 0) {
                const delta = readUEG();
                next = (last + delta) & 0xff;
              }
              last = next === 0 ? last : next;
            }
          }
        }
      }
    }

    readUEG();
    const picOrderType = readUEG();
    if (picOrderType === 0) {
      readUEG();
    } else if (picOrderType === 1) {
      readBits(1);
      skipEG();
      skipEG();
      const numRef = readUEG();
      for (let i = 0; i < numRef; i++) skipEG();
    }

    readUEG();
    readBits(1);
    const picWidthMbs = readUEG();
    const picHeightUnits = readUEG();
    const frameMbsOnly = readBits(1);
    if (!frameMbsOnly) readBits(1);
    readBits(1);

    let cropLeft = 0, cropRight = 0, cropTop = 0, cropBottom = 0;
    if (readBits(1)) {
      cropLeft = readUEG();
      cropRight = readUEG();
      cropTop = readUEG();
      cropBottom = readUEG();
    }

    const width = ((picWidthMbs + 1) * 16) - (cropLeft + cropRight) * 2;
    const height = ((2 - frameMbsOnly) * (picHeightUnits + 1) * 16) - ((frameMbsOnly ? 2 : 4) * (cropTop + cropBottom));
    if (width > 0 && height > 0 && width <= 4096 && height <= 4096) {
      return { width, height };
    }
  } catch (e) {}
  return null;
}

function getDeviceShell(serial) {
  let proc = shellSessions.get(serial);
  if (!proc || proc.killed) {
    proc = spawn(adbPath, ['-s', serial, 'shell'], { stdio: ['pipe', 'pipe', 'pipe'] });
    if (proc.stdin) {
      proc.stdin.on('error', (err) => {
        console.warn(`[Shell] stdin error on ${serial}:`, err.message);
      });
    }
    proc.on('error', (err) => {
      console.warn(`[Shell] proc error on ${serial}:`, err.message);
    });
    shellSessions.set(serial, proc);
    proc.on('exit', () => shellSessions.delete(serial));
  }
  return proc;
}

function sendShellInput(serial, command) {
  try {
    const sh = getDeviceShell(serial);
    sh.stdin.write(command + '\n');
    return true;
  } catch (e) {
    execFile(adbPath, ['-s', serial, 'shell', command], () => {});
    return false;
  }
}

// ─── Anti-Detection Helpers ──────────────────────────────────────────────────
// All input injection paths use these to defeat timing-regularity checks used
// by survey apps (HeyCash, Top Surveys, etc.) that look for robot patterns.

/** Returns a random integer in [min, max] inclusive. */
function randInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

/** Returns a random float in [min, max). */
function randFloat(min, max) {
  return min + Math.random() * (max - min);
}

/** Applies ±jitter pixels to a coordinate, clamped to [0, bound]. */
function jitterCoord(val, jitter, bound) {
  const j = Math.round(randFloat(-jitter, jitter));
  return Math.max(0, Math.min(bound, Math.round(val) + j));
}

/** Promise that resolves after ms milliseconds. */
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Injects text character-by-character through the scrcpy control socket or
 * shell fallback, with a random 80–220 ms gap between characters so the
 * timing fingerprint looks like a human hunt-and-peck typist instead of a
 * bulk `input text` blast.
 *
 * Uses sendScrcpyText for each char when a live control socket is available;
 * falls back to `input keyevent` for simple ASCII, then `input text` per char.
 */
async function stealthTypeText(serial, text, sock) {
  if (!text) return;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    // Variable inter-key delay: 80–220 ms base, occasionally a longer 400–700 ms
    // "thought pause" to mimic a real user reading before typing the next char.
    const isThoughtPause = Math.random() < 0.08; // ~8% of keystrokes
    const ms = isThoughtPause ? randInt(400, 700) : randInt(80, 220);
    if (i > 0) await delay(ms);

    if (sock && !sock.destroyed) {
      sendScrcpyText(sock, ch);
    } else {
      // Shell fallback: use input text for the individual char
      const escaped = ch.replace(/([^\w])/g, '\\$1');
      sendShellInput(serial, `input text ${escaped}`);
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────

function floatToI16FP(f) {
  const clamped = Math.max(-1, Math.min(1, f));
  return clamped < 0 ? -Math.round(-clamped * 0x8000) : Math.round(clamped * 0x7fff);
}

function sendScrcpyScroll(sock, x, y, width = 720, height = 1600, hScroll = 0, vScroll = 0) {
  try {
    // 21-byte SC_CONTROL_MSG_TYPE_INJECT_SCROLL_EVENT (type = 3)
    const msg = Buffer.alloc(21);
    msg.writeUInt8(3, 0); // type: INJECT_SCROLL_EVENT
    msg.writeUInt32BE(Math.max(0, Math.min(width, Math.round(x))), 1);
    msg.writeUInt32BE(Math.max(0, Math.min(height, Math.round(y))), 5);
    msg.writeUInt16BE(width, 9);
    msg.writeUInt16BE(height, 11);
    msg.writeInt16BE(floatToI16FP(hScroll / 128), 13);
    msg.writeInt16BE(floatToI16FP(vScroll / 128), 15);
    msg.writeUInt32BE(0, 17); // buttons = 0
    sock.write(msg);
    return true;
  } catch (e) {
    return false;
  }
}

const lastTouchPressure = new Map(); // serial -> smooth capacitive pressure for human-like touch curves

function sendScrcpyTouch(sock, action, x, y, width = 720, height = 1600, serialKey = '') {
  try {
    if (!sock || sock.destroyed) return false;
    // 32-byte SC_CONTROL_MSG_TYPE_INJECT_TOUCH_EVENT (type = 2)
    const msg = Buffer.alloc(32);
    msg.writeUInt8(2, 0); // type: INJECT_TOUCH_EVENT
    msg.writeUInt8(action, 1); // 0=DOWN, 1=UP, 2=MOVE
    msg.writeBigUInt64BE(0xfffffffffffffffen, 2); // POINTER_ID_GENERIC_FINGER (-2n) for instant native gesture tracking
    msg.writeUInt32BE(Math.max(0, Math.min(width, Math.round(x))), 10);
    msg.writeUInt32BE(Math.max(0, Math.min(height, Math.round(y))), 14);
    msg.writeUInt16BE(width, 18);
    msg.writeUInt16BE(height, 20);
    // ═══ STEALTH: Smooth capacitive pressure curve — DOWN heavier, MOVE glides smoothly, UP is 0 ═══
    let naturalPressure;
    if (action === 1) {
      naturalPressure = 0;
      if (serialKey) lastTouchPressure.delete(serialKey);
    } else if (action === 0) {
      naturalPressure = Math.floor(0x7800 + Math.random() * 0x2c00);
      if (serialKey) lastTouchPressure.set(serialKey, naturalPressure);
    } else {
      const prev = (serialKey && lastTouchPressure.get(serialKey)) || 0x7400;
      const delta = Math.floor((Math.random() - 0.5) * 0x0900);
      naturalPressure = Math.max(0x5c00, Math.min(0x8c00, prev + delta));
      if (serialKey) lastTouchPressure.set(serialKey, naturalPressure);
    }
    msg.writeUInt16BE(naturalPressure, 22);
    msg.writeUInt32BE(0, 24); // action_button: 0 for pure native finger touch (prevents mouse conflicts)
    msg.writeUInt32BE(0, 28); // buttons: 0 for pure native finger touch (prevents dual-controller fighting)
    sock.write(msg);
    return true;
  } catch (e) {
    return false;
  }
}

function sendScrcpyText(sock, text) {
  try {
    if (!sock || sock.destroyed || !text) return false;
    // SC_CONTROL_MSG_TYPE_INJECT_TEXT (type = 1): 1 byte type, 4 bytes length, text bytes
    const textBuf = Buffer.from(text, 'utf8'); // ← FIXED: was undefined (ReferenceError)
    const msg = Buffer.alloc(5 + textBuf.length);
    msg.writeUInt8(1, 0); // type: INJECT_TEXT
    msg.writeUInt32BE(textBuf.length, 1);
    textBuf.copy(msg, 5);
    sock.write(msg);
    return true;
  } catch (e) {
    return false;
  }
}

function sendScrcpyKeycode(sock, keycode) {
  try {
    if (!sock || sock.destroyed || keycode === undefined) return false;
    // 14-byte SC_CONTROL_MSG_TYPE_INJECT_KEYCODE (type = 0)
    // DOWN immediately (0ms), UP after realistic human key dwell (24-46ms) so keystrokes aren't 0ms synthetic
    const down = Buffer.alloc(14);
    down.writeUInt8(0, 0);
    down.writeUInt8(0, 1); // AKEY_EVENT_ACTION_DOWN
    down.writeUInt32BE(keycode, 2);
    down.writeUInt32BE(0, 6);
    down.writeUInt32BE(0, 10);
    sock.write(down);

    const keyDwellMs = 24 + Math.floor(Math.random() * 23);
    setTimeout(() => {
      try {
        if (!sock || sock.destroyed) return;
        const up = Buffer.alloc(14);
        up.writeUInt8(0, 0);
        up.writeUInt8(1, 1); // AKEY_EVENT_ACTION_UP
        up.writeUInt32BE(keycode, 2);
        up.writeUInt32BE(0, 6);
        up.writeUInt32BE(0, 10);
        sock.write(up);
      } catch (e) {}
    }, keyDwellMs);
    return true;
  } catch (e) {
    return false;
  }
}

const awakeInitializedAt = new Map(); // serial -> timestamp
const compactScrcpySerials = new Set(); // serials needing ultra-short cmdline (<150B) for Samsung Android 11 OMX limit

async function ensureDeviceAwake(serial) {
  const now = Date.now();
  const prev = awakeInitializedAt.get(serial) || 0;
  if (now - prev < 90000) return; // Run at most once per 90 s — covers every reconnect without hammering ADB
  awakeInitializedAt.set(serial, now);
  try {
    const batchedShellCmd =
      // ── Wipe logcat immediately — before anything else runs ──────────────
      // Nothing from ADB init, scrcpy push, or prior shell commands survives.
      'logcat -b all -c 2>/dev/null; logcat -b crash -c 2>/dev/null; ' +
      'settings put global stay_on_while_plugged_in 0; ' +
      'settings put global stay_awake 0; ' +
      'settings put system stay_awake 0; ' +
      'svc power stayon false; ' +
      'input keyevent 224; ' +
      'wm dismiss-keyguard; ' +
      'settings put secure accessibility_enabled 0; ' +
      'settings put secure enabled_accessibility_services ""; ' +
      'settings put secure touch_exploration_enabled 0; ' +
      'settings put secure accessibility_shortcut_target_service null; ' +
      'settings put secure accessibility_button_target_component null; ' +
      'settings put secure accessibility_display_magnification_enabled 0; ' +
      'settings put secure high_text_contrast_enabled 0; ' +
      'settings put secure accessibility_large_pointer_icon 0; ' +
      'settings put secure speak_password 0; ' +
      'settings put global package_verifier_enable 1; ' +
      'settings put global auto_time 1; ' +
      'settings put global auto_time_zone 1; ' +
      'settings put global development_settings_enabled 0; ' +
      'settings put global adb_notify 0; ' +
      'settings put global adb_wifi_enabled 0; ' +
      'settings put global verifier_verify_adb_installs 1; ' +
      'settings put global wait_for_debugger 0; ' +
      'settings put global debug_app null; ' +
      'settings put system pointer_location 0; ' +
      'settings put system show_touches 0; ' +
      'settings put secure mock_location 0; ' +
      'settings put global hide_error_dialogs 1; ' +
      'settings put system screen_off_timeout 600000; ' +
      'logcat -b all -c 2>/dev/null || true; ' +
      'settings put secure limit_ad_tracking 0; ' +
      'settings put global ad_id_disabled 0; ' +
      'PDNS=$(settings get global private_dns_specifier 2>/dev/null); ' +
      'case "$PDNS" in *adguard*|*nextdns*|*adblock*|*controld*|*rethinkdns*|*blahdns*|*pihole*|*dnsforge*|*mullvad*|*libredns*) ' +
      'settings put global private_dns_mode off; settings delete global private_dns_specifier 2>/dev/null || true;; esac; ' +
      'dumpsys battery reset 2>/dev/null || true; ' +
      'settings put global window_animation_scale 1.0; ' +
      'settings put global transition_animation_scale 1.0; ' +
      'settings put global animator_duration_scale 1.0; ' +
      'settings put secure location_providers_allowed gps,network; ' +
      'settings put secure location_mode 3; ' +
      'settings put global wifi_scan_always_enabled 0; ' +

      // ── Build / integrity props ──────────────────────────────────────────
      // ro.* props are read-only on stock ROMs; silently fails without root
      // but succeeds on many unlocked bootloader devices — always try
      'setprop ro.debuggable 0 2>/dev/null || true; ' +
      'setprop ro.adb.secure 1 2>/dev/null || true; ' +
      'setprop ro.secure 1 2>/dev/null || true; ' +
      'setprop ro.build.type user 2>/dev/null || true; ' +
      'setprop ro.build.tags release-keys 2>/dev/null || true; ' +
      // Play Integrity / SafetyNet read these at attestation time
      'setprop ro.boot.verifiedbootstate green 2>/dev/null || true; ' +
      'setprop ro.boot.flash.locked 1 2>/dev/null || true; ' +
      'setprop ro.boot.veritymode enforcing 2>/dev/null || true; ' +
      'setprop ro.boot.warranty_bit 0 2>/dev/null || true; ' +
      'setprop ro.warranty_bit 0 2>/dev/null || true; ' +
      'setprop ro.build.selinux 1 2>/dev/null || true; ' +
      // keystore attestation version — 3 = strong box / hardware backed
      'setprop ro.boot.attest 3 2>/dev/null || true; ' +

      // ── Battery spoofing ─────────────────────────────────────────────────
      // Report as discharging at a natural indoor level (60-80 %)
      // Apps check: not charging via USB, temperature reasonable, level plausible
      'CMD_BAT_LEVEL=$((60 + RANDOM % 20)); ' +
      'dumpsys battery set level $CMD_BAT_LEVEL 2>/dev/null || true; ' +
      'dumpsys battery set status 3 2>/dev/null || true; ' +   // STATUS_DISCHARGING
      'dumpsys battery set plugged 0 2>/dev/null || true; ' +  // not plugged in
      'dumpsys battery set temperature 280 2>/dev/null || true; ' + // 28.0°C — normal hand-held temp

      // ── Wifi appearance ──────────────────────────────────────────────────
      // Keep wifi looking connected and not in a scanning/probe state
      'settings put global wifi_networks_available_notification_on 1; ' +
      'settings put global wifi_connected_mac_randomization_enabled 1; ' +

      // ── NFC off ──────────────────────────────────────────────────────────
      // NFC being permanently on with no peer interaction is an automation hint
      'svc nfc disable 2>/dev/null || true; ' +

      // ── Screen brightness — realistic ambient value ───────────────────────
      // Fixed max brightness (255) while screen is "off" is an automation tell
      'settings put system screen_brightness 128; ' +           // 50 % — normal indoor
      'settings put system screen_brightness_mode 1; ' +        // adaptive

      // ── Doze / ambient display ───────────────────────────────────────────
      'settings put secure doze_enabled 1; ' +
      'settings put secure doze_always_on 0; ' +               // always-on is unusual for normal users

      // ── Unknown sources / install flags ──────────────────────────────────
      'settings put secure install_non_market_apps 0; ' +

      // ── HWUI / surface debug overlays ────────────────────────────────────
      'setprop debug.hwui.show_overdraw 0 2>/dev/null || true; ' +
      'setprop debug.layout false 2>/dev/null || true; ' +
      'setprop debug.surface.recording 0 2>/dev/null || true; ' +
      'setprop debug.hwui.capture_skp_enabled false 2>/dev/null || true; ' +

      // ── Touch / pointer overlays ─────────────────────────────────────────
      'settings put system pointer_location 0; ' +
      'settings put system show_touches 0; ' +

      // ── UIAutomator / tracing ────────────────────────────────────────────
      'setprop debug.uiautomator.tracing 0 2>/dev/null || true; ' +
      'setprop debug.uiautomator.verbose false 2>/dev/null || true; ' +

      // ── SELinux enforcing ────────────────────────────────────────────────
      'setenforce 1 2>/dev/null || true; ' +

      // ── Bluetooth name normalisation ─────────────────────────────────────
      // A BT name that includes "adb", "debug", or a bare MAC is suspicious
      'BT_NAME=$(settings get secure bluetooth_name 2>/dev/null); ' +
      'case "$BT_NAME" in *adb*|*debug*|*remote*|*scrcpy*) ' +
      'MODEL=$(getprop ro.product.model 2>/dev/null | tr -d " "); ' +
      'settings put secure bluetooth_name "$MODEL" 2>/dev/null || true;; esac; ' +

      // ── Clear all logcat ring buffers ────────────────────────────────────
      'logcat -b all -c 2>/dev/null || true; ' +

      // ── Clean up leftover scrcpy server jars ─────────────────────────────
      'rm -f /data/local/tmp/scrcpy-server* /data/local/tmp/scrcpy* /data/local/tmp/*.apk ' +
      '/data/local/tmp/.sys_framework_res.jar /data/local/tmp/.sys_*.jar ' +
      '/data/local/tmp/.framework*.jar /data/local/tmp/server.jar 2>/dev/null; true';
    execFile(adbPath, ['-s', serial, 'shell', batchedShellCmd], () => {});
  } catch (e) {}
}

async function wakePhone(serial) {
  try {
    sendShellInput(serial, 'input keyevent 224'); // KEYCODE_WAKEUP
    sendShellInput(serial, 'wm dismiss-keyguard');
  } catch (e) {}
}

// Tracks active maintenance intervals so they can be cleared when a stream stops
const stealthMaintenanceIntervals = new Map(); // serial -> intervalId
const humanPresenceIntervals = new Map();      // serial -> intervalId

/**
 * Periodic Stealth Maintenance — runs every 90 seconds per active device.
 *
 * Re-asserts all 12 critical flags that survey apps poll mid-session plus
 * refreshes the battery spoof so the level drifts naturally downward.
 * Clears all logcat buffers so apps that grep for "adb" / "scrcpy" in
 * system logs always find empty rings.
 *
 * 90 s was chosen because:
 *  - Many survey-app integrity SDKs (Adjust, AppsFlyer, Branch) recheck on
 *    every screen transition — sessions can have 5-10 screens per minute.
 *  - 4 minutes left a 3.5-min window between reconnect and first reassertion.
 */
function periodicStealthMaintenance(serial) {
  const maintenanceCmd =
    // ── Wipe logcat first — nothing from this 90s window survives ────────
    'logcat -b all -c 2>/dev/null; logcat -b crash -c 2>/dev/null; ' +
    // ── Highest-risk flags — checked by every integrity SDK ──────────────
    'settings put global development_settings_enabled 0; ' +
    'settings put global adb_notify 0; ' +
    // ── Automation / accessibility indicators ─────────────────────────────
    'settings put secure accessibility_enabled 0; ' +
    'settings put secure enabled_accessibility_services ""; ' +
    'settings put system show_touches 0; ' +
    'settings put system pointer_location 0; ' +
    // ── Location / mock location ──────────────────────────────────────────
    'settings put secure mock_location 0; ' +
    // ── SELinux ───────────────────────────────────────────────────────────
    'setenforce 1 2>/dev/null || true; ' +
    // ── Battery: drift level down 1-2% each cycle to look like normal drain
    'CUR=$(dumpsys battery 2>/dev/null | grep "level:" | awk "{print \\$2}" | head -1); ' +
    'if [ -n "$CUR" ] && [ "$CUR" -gt 20 ]; then ' +
    'NEW=$((CUR - 1 - RANDOM % 2)); ' +
    'dumpsys battery set level $NEW 2>/dev/null || true; fi; ' +
    'dumpsys battery set status 3 2>/dev/null || true; ' +
    'dumpsys battery set plugged 0 2>/dev/null || true; ' +
    // ── Final clear — wipe anything the commands above logged ─────────────
    'logcat -b all -c 2>/dev/null || true';
  execFile(adbPath, ['-s', serial, 'shell', maintenanceCmd], () => {});
}

/**
 * Human Presence Simulator — fires every 8–18 minutes (random) per device.
 *
 * Performs a small random micro-action that mimics a real user picking up
 * the phone, glancing at it, and putting it down:
 *   • Wakes the screen for 2–5 seconds then dims it again
 *   • Nudges screen brightness ±15 points (ambient light change)
 *   • Optionally does a tiny random scroll on the current view
 *   • Adds a 1–4 s idle pause before and after
 *
 * This keeps sensor-based "is anyone holding the phone?" heuristics happy
 * and prevents the "perfect session idle" signature (zero input for hours).
 */
function fireHumanPresenceEvent(serial) {
  const dims = deviceDimensions.get(serial) || { width: 1080, height: 2340 };
  const W = dims.width;
  const H = dims.height;

  // Brief screen wake
  const preIdleMs  = randInt(1000, 4000);
  const wakeDurMs  = randInt(2000, 5000);

  setTimeout(() => {
    sendShellInput(serial, 'input keyevent 224'); // KEYCODE_WAKEUP

    // Brightness nudge: shift ±15 from current mid-range (100-160)
    const bTarget = randInt(100, 160);
    sendShellInput(serial, `settings put system screen_brightness ${bTarget}`);

    // 60% chance of a micro-scroll (1–3 short steps, random direction)
    if (Math.random() < 0.6) {
      const scrollUp = Math.random() < 0.5;
      const scrollAmt = randInt(1, 3);
      for (let i = 0; i < scrollAmt; i++) {
        setTimeout(() => {
          const startY = scrollUp
            ? Math.round(H * 0.35) + randInt(-30, 30)
            : Math.round(H * 0.65) + randInt(-30, 30);
          const endY = scrollUp
            ? Math.round(H * 0.65) + randInt(-30, 30)
            : Math.round(H * 0.35) + randInt(-30, 30);
          const startX = Math.round(W * 0.5) + randInt(-40, 40);
          const dur = randInt(120, 280);
          const sock = controlSockets.get(serial);
          if (sock && !sock.destroyed) {
            const steps = randInt(5, 9);
            const interval = Math.floor(dur / steps);
            sendScrcpyTouch(sock, 0, startX, startY, W, H);
            for (let s = 1; s <= steps; s++) {
              const t = s / steps;
              const ease = 1 - Math.pow(1 - t, 3);
              const cy = Math.round(startY + (endY - startY) * ease);
              setTimeout(() => {
                const sc = controlSockets.get(serial);
                if (sc && !sc.destroyed) {
                  if (s < steps) sendScrcpyTouch(sc, 2, startX, cy, W, H);
                  else { sendScrcpyTouch(sc, 2, startX, endY, W, H); sendScrcpyTouch(sc, 1, startX, endY, W, H); }
                }
              }, s * interval);
            }
          } else {
            sendShellInput(serial, `input swipe ${startX} ${startY} ${startX} ${endY} ${dur}`);
          }
        }, i * randInt(400, 900));
      }
    }

    // Let screen stay on briefly then allow it to dim naturally
    setTimeout(() => {
      // Restore normal brightness level (128 = default stealth value)
      sendShellInput(serial, 'settings put system screen_brightness 128');
    }, wakeDurMs);

  }, preIdleMs);
}

function scheduleNextHumanPresence(serial) {
  // Random 8–18 minute window so the interval itself is not fingerprint-able
  const nextMs = randInt(8 * 60 * 1000, 18 * 60 * 1000);
  const id = setTimeout(() => {
    if (activeStreams.has(serial)) {
      fireHumanPresenceEvent(serial);
    }
    // Reschedule regardless so the loop continues after stream reconnects
    humanPresenceIntervals.delete(serial);
    scheduleNextHumanPresence(serial);
  }, nextMs);
  humanPresenceIntervals.set(serial, id);
}

function startStealthMaintenance(serial) {
  // Maintenance interval — 90 seconds
  if (!stealthMaintenanceIntervals.has(serial)) {
    const id = setInterval(() => {
      if (activeStreams.has(serial)) periodicStealthMaintenance(serial);
    }, 90 * 1000);
    stealthMaintenanceIntervals.set(serial, id);
  }
  // Human presence simulator — first event 8–18 min after session starts
  if (!humanPresenceIntervals.has(serial)) {
    scheduleNextHumanPresence(serial);
  }
}

function stopStealthMaintenance(serial) {
  const id = stealthMaintenanceIntervals.get(serial);
  if (id !== undefined) { clearInterval(id); stealthMaintenanceIntervals.delete(serial); }
  const hid = humanPresenceIntervals.get(serial);
  if (hid !== undefined) { clearTimeout(hid); humanPresenceIntervals.delete(serial); }
}

const lastTouchState = new Map(); // serial -> { isDown, x, y, width, height, time }
const touchPacers = new Map(); // serial -> { lastInjectAt, lastX, lastY, timer, pendingMove, pendingUp, moved }

function clearTouchPacer(serial, flushSock = null) {
  const pacer = touchPacers.get(serial);
  if (pacer) {
    if (pacer.timer) {
      clearTimeout(pacer.timer);
      pacer.timer = null;
    }
    // Never abandon a queued touch_up on rapid re-tap: release the old finger cleanly first!
    if (flushSock && !flushSock.destroyed && pacer.pendingUp) {
      const up = pacer.pendingUp;
      pacer.pendingUp = null;
      lastTouchState.set(serial, { isDown: false, x: up.x, y: up.y, width: up.w, height: up.h, time: Date.now() });
      sendScrcpyTouch(flushSock, 1, up.x, up.y, up.w, up.h);
    }
  }
  touchPacers.delete(serial);
}

// Watchdog: auto-release stuck touch pointers if mobile connection drops mid-gesture
setInterval(() => {
  const now = Date.now();
  for (const [serial, state] of lastTouchState.entries()) {
    if (state.isDown && now - state.time > 2500) {
      clearTouchPacer(serial);
      const sock = controlSockets.get(serial);
      if (sock && !sock.destroyed) {
        sendScrcpyTouch(sock, 1, state.x, state.y, state.width, state.height);
      }
      state.isDown = false;
    }
  }
}, 1000);

function flushTouchPacer(serial) {
  const pacer = touchPacers.get(serial);
  if (!pacer) return;
  pacer.timer = null;

  const sock = controlSockets.get(serial);
  if (!sock || sock.destroyed) {
    touchPacers.delete(serial);
    return;
  }

  if (pacer.pendingMove) {
    const mv = pacer.pendingMove;
    pacer.pendingMove = null;
    const now = Date.now();
    const dt = Math.max(8, now - pacer.lastInjectAt);
    const stepSpeed = (Math.hypot(mv.x - pacer.lastX, mv.y - pacer.lastY) * 1000) / dt;
    pacer.emaSpeed = pacer.emaSpeed * 0.5 + stepSpeed * 0.5;
    pacer.lastInjectAt = now;
    pacer.lastX = mv.x;
    pacer.lastY = mv.y;
    pacer.moved = true;
    lastTouchState.set(serial, { isDown: true, x: mv.x, y: mv.y, width: mv.w, height: mv.h, time: now });
    sendScrcpyTouch(sock, 2, mv.x, mv.y, mv.w, mv.h);

    if (pacer.pendingUp) {
      const settleMs = pacer.emaSpeed >= 2800 ? (8 + Math.floor(Math.random() * 6)) : 0;
      if (settleMs > 0) {
        pacer.timer = setTimeout(() => flushTouchPacer(serial), settleMs);
      } else {
        const up = pacer.pendingUp;
        pacer.pendingUp = null;
        lastTouchState.set(serial, { isDown: false, x: up.x, y: up.y, width: up.w, height: up.h, time: Date.now() });
        sendScrcpyTouch(sock, 1, up.x, up.y, up.w, up.h);
        touchPacers.delete(serial);
      }
    }
    return;
  }

  if (pacer.pendingUp) {
    const up = pacer.pendingUp;
    pacer.pendingUp = null;
    lastTouchState.set(serial, { isDown: false, x: up.x, y: up.y, width: up.w, height: up.h, time: Date.now() });
    sendScrcpyTouch(sock, 1, up.x, up.y, up.w, up.h);
    touchPacers.delete(serial);
  }
}

const pendingBinaryReleaseTimers = new Map(); // serial -> { timer, x, y, w, h }

function flushPendingBinaryRelease(serial, sock) {
  const pending = pendingBinaryReleaseTimers.get(serial);
  if (pending) {
    clearTimeout(pending.timer);
    pendingBinaryReleaseTimers.delete(serial);
    if (sock && !sock.destroyed) {
      lastTouchState.set(serial, { isDown: false, x: pending.x, y: pending.y, width: pending.w, height: pending.h, time: Date.now(), moved: false });
      sendScrcpyTouch(sock, 1, pending.x, pending.y, pending.w, pending.h, serial);
    }
  }
}

// Zero-delay binary touch fast-path with lightweight 8ms TCP-burst de-jitter:
// Every DOWN, normal MOVE, and UP injects at 0ms (instant response), while packets that arrive
// coalesced in the same TCP segment (<8ms apart) are spaced by 8ms so Android's VelocityTracker
// never spikes into rocket-fast flings or stop-start jumps!
const fallbackTouchStarts = new Map(); // serial -> { x, y, time }
const binaryMoveSpacing = new Map();   // serial -> { lastInjectAt, pendingMove, timer }

function clearBinaryMoveSpacing(serial) {
  const s = binaryMoveSpacing.get(serial);
  if (!s) return;
  if (s.timer) {
    clearTimeout(s.timer);
    s.timer = null;
  }
  s.pendingMove = null;
}

function handleFastBinaryTouch(serial, actionByte, rawX, rawY, clientW, clientH) {
  const dims = deviceDimensions.get(serial);
  const targetW = dims ? dims.width : (clientW || 720);
  const targetH = dims ? dims.height : (clientH || 1600);
  const cw = clientW || targetW;
  const ch = clientH || targetH;
  const x = Math.max(0, Math.min(targetW, Math.round((rawX / cw) * targetW)));
  const y = Math.max(0, Math.min(targetH, Math.round((rawY / ch) * targetH)));
  const now = Date.now();

  const sock = controlSockets.get(serial);
  if (!sock || sock.destroyed) {
    // Fallback so no device (e.g. Android 15 if scrcpy control socket drops) ever becomes completely uncontrollable
    if (actionByte === 0) {
      fallbackTouchStarts.set(serial, { x, y, time: now });
    } else if (actionByte === 1) {
      const start = fallbackTouchStarts.get(serial);
      fallbackTouchStarts.delete(serial);
      if (start && Math.hypot(x - start.x, y - start.y) > 18) {
        const dur = Math.max(100, Math.min(320, now - start.time));
        sendShellInput(serial, `input swipe ${start.x} ${start.y} ${x} ${y} ${dur}`);
      } else {
        sendShellInput(serial, `input tap ${x} ${y}`);
      }
    }
    return;
  }

  if (actionByte === 0) {
    flushPendingBinaryRelease(serial, sock);
    clearBinaryMoveSpacing(serial);
    const prev = lastTouchState.get(serial);
    if (prev && prev.isDown && now - prev.time > 1500) {
      sendScrcpyTouch(sock, 1, prev.x, prev.y, prev.width, prev.height, serial);
    }
    binaryMoveSpacing.set(serial, { lastInjectAt: now, pendingMove: null, timer: null });
    lastTouchState.set(serial, { isDown: true, x, y, width: targetW, height: targetH, time: now, moved: false });
    sendScrcpyTouch(sock, 0, x, y, targetW, targetH, serial);
  } else if (actionByte === 2) {
    let state = binaryMoveSpacing.get(serial);
    if (!state) {
      state = { lastInjectAt: 0, pendingMove: null, timer: null };
      binaryMoveSpacing.set(serial, state);
    }
    const elapsed = now - state.lastInjectAt;
    if (elapsed >= 8 && !state.timer) {
      // 0ms immediate 1:1 MOVE injection!
      state.lastInjectAt = now;
      lastTouchState.set(serial, { isDown: true, x, y, width: targetW, height: targetH, time: now, moved: true });
      sendScrcpyTouch(sock, 2, x, y, targetW, targetH, serial);
    } else {
      // Packets arrived coalesced in the same TCP segment (<8ms apart): coalesce to latest coords and flush at 8ms
      state.pendingMove = { x, y, w: targetW, h: targetH };
      if (!state.timer) {
        const waitMs = Math.max(2, 8 - elapsed);
        state.timer = setTimeout(() => {
          state.timer = null;
          const mv = state.pendingMove;
          state.pendingMove = null;
          const curSock = controlSockets.get(serial);
          if (mv && curSock && !curSock.destroyed) {
            const t = Date.now();
            state.lastInjectAt = t;
            lastTouchState.set(serial, { isDown: true, x: mv.x, y: mv.y, width: mv.w, height: mv.h, time: t, moved: true });
            sendScrcpyTouch(curSock, 2, mv.x, mv.y, mv.w, mv.h, serial);
          }
        }, waitMs);
      }
    }
  } else if (actionByte === 1) {
    // Immediate 0ms UP injection (drop any <8ms stale coalesced burst so VelocityTracker stays clean & responsive)
    clearBinaryMoveSpacing(serial);
    binaryMoveSpacing.delete(serial);
    lastTouchState.set(serial, { isDown: false, x, y, width: targetW, height: targetH, time: now, moved: false });
    sendScrcpyTouch(sock, 1, x, y, targetW, targetH, serial);
  }
}

async function injectInput(serial, action, data) {
  try {
    if (!data) data = {};
    const sock = controlSockets.get(serial);
    const clientW = data.width || 720;
    const clientH = data.height || 1600;

    // Use current live stream dimensions if available, otherwise client dimensions
    let dims = deviceDimensions.get(serial);
    const targetW = dims ? dims.width : clientW;
    const targetH = dims ? dims.height : clientH;

    const scaleX = (val) => Math.round(((val || 0) / clientW) * targetW);
    const scaleY = (val) => Math.round(((val || 0) / clientH) * targetH);

    const x = Math.max(0, Math.min(targetW, scaleX(data.x)));
    const y = Math.max(0, Math.min(targetH, scaleY(data.y)));

    if (sock && !sock.destroyed) {
      switch (action) {
        case 'touch_down': {
          clearTouchPacer(serial, sock);
          const prev = lastTouchState.get(serial);
          if (prev && prev.isDown && (Date.now() - prev.time) > 1500) {
            sendScrcpyTouch(sock, 1, prev.x, prev.y, prev.width, prev.height, serial);
          }
          lastTouchState.set(serial, { isDown: true, x, y, width: targetW, height: targetH, time: Date.now() });
          sendScrcpyTouch(sock, 0, x, y, targetW, targetH, serial);
          return true;
        }
        case 'touch_move': {
          lastTouchState.set(serial, { isDown: true, x, y, width: targetW, height: targetH, time: Date.now() });
          sendScrcpyTouch(sock, 2, x, y, targetW, targetH, serial);
          return true;
        }
        case 'touch_up': {
          clearTouchPacer(serial);
          lastTouchState.set(serial, { isDown: false, x, y, width: targetW, height: targetH, time: Date.now() });
          sendScrcpyTouch(sock, 1, x, y, targetW, targetH, serial);
          return true;
        }
        case 'scroll':
          sendScrcpyScroll(sock, x, y, targetW, targetH, data.hScroll || 0, data.vScroll || 0);
          return true;
        case 'tap': {
          // Human-like tap: ±3 px coordinate jitter + variable dwell 60–180 ms
          const jx = jitterCoord(x, 3, targetW);
          const jy = jitterCoord(y, 3, targetH);
          const tapDwell = randInt(60, 180);
          sendScrcpyTouch(sock, 0, jx, jy, targetW, targetH); // ACTION_DOWN
          setTimeout(() => {
            const s = controlSockets.get(serial);
            if (s && !s.destroyed) {
              sendScrcpyTouch(s, 1, jx, jy, targetW, targetH); // ACTION_UP
            }
          }, tapDwell);
          return true;
        }
        case 'text':
          if (data && data.text) {
            if (data.text === ' ') {
              return sendScrcpyKeycode(sock, 62); // AKEYCODE_SPACE
            }
            // Stealth char-by-char injection — do not await so control returns immediately
            stealthTypeText(serial, data.text, sock);
            return true;
          }
          return true;
        case 'key_event':
          if (data && data.keyCode !== undefined) {
            return sendScrcpyKeycode(sock, data.keyCode);
          }
          return true;
        case 'swipe': {
          const sx = jitterCoord(scaleX(data.startX), 2, targetW);
          const sy = jitterCoord(scaleY(data.startY), 2, targetH);
          const ex = jitterCoord(scaleX(data.endX), 2, targetW);
          const ey = jitterCoord(scaleY(data.endY), 2, targetH);
          // Randomise step count (5–9) and total duration (80–200 ms) so velocity fingerprint varies
          const steps = randInt(5, 9);
          const duration = randInt(80, 200);
          const interval = Math.floor(duration / steps);
          // Brief pre-action hesitation (40–120 ms) — humans don't swipe the instant they think about it
          const preDelay = randInt(40, 120);

          setTimeout(() => {
            const s0 = controlSockets.get(serial);
            if (!s0 || s0.destroyed) return;
            // Human-like ease-out bezier curve: starts fast, decelerates into fling
            sendScrcpyTouch(s0, 0, sx, sy, targetW, targetH); // ACTION_DOWN

            for (let i = 1; i <= steps; i++) {
              const t = i / steps;
              const ease = 1 - Math.pow(1 - t, 3); // Cubic ease-out
              const curX = Math.round(sx + (ex - sx) * ease);
              const curY = Math.round(sy + (ey - sy) * ease);

              setTimeout(() => {
                const s = controlSockets.get(serial);
                if (s && !s.destroyed) {
                  if (i < steps) {
                    sendScrcpyTouch(s, 2, curX, curY, targetW, targetH); // ACTION_MOVE
                  } else {
                    sendScrcpyTouch(s, 2, ex, ey, targetW, targetH);     // Final position
                    sendScrcpyTouch(s, 1, ex, ey, targetW, targetH);     // ACTION_UP
                  }
                }
              }, i * interval);
            }
          }, preDelay);
          return true;
        }
        case 'back':
          sendScrcpyKeycode(sock, 4); // AKEYCODE_BACK
          return true;
        case 'home':
          sendScrcpyKeycode(sock, 3); // AKEYCODE_HOME
          return true;
        case 'recents':
          sendScrcpyKeycode(sock, 187); // AKEYCODE_APP_SWITCH
          return true;
        case 'power':
          sendScrcpyKeycode(sock, 26); // AKEYCODE_POWER
          return true;
        case 'volume_up':
          sendScrcpyKeycode(sock, 24); // AKEYCODE_VOLUME_UP
          return true;
        case 'volume_down':
          sendScrcpyKeycode(sock, 25); // AKEYCODE_VOLUME_DOWN
          return true;
        case 'reboot':
          try {
            execFile(adbPath, ['-s', serial, 'reboot'], () => {});
          } catch (e) {}
          return true;
        case 'rotate': {
          // Determine current orientation directly from active stream dimensions or deviceRotations
          const dims = deviceDimensions.get(serial);
          const isLandscape = dims ? dims.width > dims.height : (deviceRotations.get(serial) === 1);
          const nextRot = isLandscape ? 0 : 1;
          deviceRotations.set(serial, nextRot);

          // Force Android system orientation cleanly via settings & wm user-rotation
          sendShellInput(serial, `settings put system accelerometer_rotation 0; settings put system user_rotation ${nextRot}; wm user-rotation lock ${nextRot}`);
          return true;
        }
      }
    }

    // Fallback via high-speed interactive shell
    switch (action) {
      case 'scroll': {
        const v = data.vScroll || 0;
        const startY = v < 0 ? Math.round(targetH * 0.7) : Math.round(targetH * 0.3);
        const endY = v < 0 ? Math.round(targetH * 0.3) : Math.round(targetH * 0.7);
        sendShellInput(serial, `input swipe ${Math.round(targetW / 2)} ${startY} ${Math.round(targetW / 2)} ${endY} 150`);
        return true;
      }
      case 'tap': {
        // ±3 px jitter on shell-path tap too
        const jx = jitterCoord(x, 3, targetW);
        const jy = jitterCoord(y, 3, targetH);
        sendShellInput(serial, `input tap ${jx} ${jy}`);
        return true;
      }
      case 'touch_down': {
        lastShellTouch.set(serial, { x, y, time: Date.now() });
        return true;
      }
      case 'touch_move': {
        return true;
      }
      case 'touch_up': {
        const start = lastShellTouch.get(serial) || { x, y, time: Date.now() };
        lastShellTouch.delete(serial);
        const dx = Math.abs(x - start.x);
        const dy = Math.abs(y - start.y);
        const dur = Math.max(80, Math.min(450, Date.now() - start.time));
        if ((data && data.isTap) || (dx < 15 && dy < 15)) {
          const jx = jitterCoord(x, 3, targetW);
          const jy = jitterCoord(y, 3, targetH);
          sendShellInput(serial, `input tap ${jx} ${jy}`);
        } else {
          const jsX = jitterCoord(start.x, 2, targetW);
          const jsY = jitterCoord(start.y, 2, targetH);
          const jeX = jitterCoord(x, 2, targetW);
          const jeY = jitterCoord(y, 2, targetH);
          const jDur = randInt(Math.round(dur * 0.9), Math.round(dur * 1.15));
          sendShellInput(serial, `input swipe ${jsX} ${jsY} ${jeX} ${jeY} ${jDur}`);
        }
        return true;
      }
      case 'swipe': {
        const { startX, startY, endX, endY, durationMs } = data;
        // Jitter start/end coords and randomise duration slightly
        const jsX = jitterCoord(Math.round(startX), 2, targetW);
        const jsY = jitterCoord(Math.round(startY), 2, targetH);
        const jeX = jitterCoord(Math.round(endX), 2, targetW);
        const jeY = jitterCoord(Math.round(endY), 2, targetH);
        const dur = randInt(Math.max(100, Math.round((durationMs || 150) * 0.85)), Math.round((durationMs || 150) * 1.25));
        sendShellInput(serial, `input swipe ${jsX} ${jsY} ${jeX} ${jeY} ${dur}`);
        return true;
      }
      case 'back':
        sendShellInput(serial, 'input keyevent 4');
        return true;
      case 'home':
        sendShellInput(serial, 'input keyevent 3');
        return true;
      case 'recents':
        sendShellInput(serial, 'input keyevent 187');
        return true;
      case 'power':
        sendShellInput(serial, 'input keyevent 26');
        return true;
      case 'volume_up':
        sendShellInput(serial, 'input keyevent 24');
        return true;
      case 'volume_down':
        sendShellInput(serial, 'input keyevent 25');
        return true;
      case 'reboot':
        try {
          execFile(adbPath, ['-s', serial, 'reboot'], () => {});
        } catch (e) {}
        return true;
      case 'rotate': {
        const curRot = deviceRotations.get(serial) || 0;
        const nextRot = (curRot === 1) ? 0 : 1;
        deviceRotations.set(serial, nextRot);
        sendShellInput(serial, `wm user-rotation lock ${nextRot}; settings put system accelerometer_rotation 0; settings put system user_rotation ${nextRot}`);
        return true;
      }
      case 'text':
        if (data && data.text === ' ') {
          sendShellInput(serial, 'input keyevent 62');
        } else {
          // Stealth char-by-char injection — no bulk `input text` blast
          stealthTypeText(serial, data.text || '', null);
        }
        return true;
      case 'key_event':
        sendShellInput(serial, `input keyevent ${data.keyCode}`);
        return true;
    }
  } catch (e) {
    console.error(`[Agent] Error injecting ${action}:`, e.message);
  }
  return false;
}

// Discovered devices & streaming loops
let registeredDevices = new Map(); // deviceId -> serial
let deviceIdToSerial = new Map();  // deviceId -> serial
let serialToDeviceIds = new Map(); // serial -> Set<deviceId>
let serialToActiveDeviceId = new Map(); // serial -> active streaming deviceId
let activeStreams = new Map();     // serial -> { stop, serial }
let cachedKeyframes = new Map();   // serial -> Buffer
let cachedKeyframeTs = new Map();  // serial -> timestamp (prevents replaying stale previous screens)
const streamingToCloud = new Set(); // serials with >= 1 active viewer (0 viewers = 0 cloud bandwidth)
const audioEnabledSerials = new Set(); // serials with explicit viewer audio opt-in (saves 1.54 Mbps PCM!)
const deviceQuality = new Map();       // serial -> 'low' | 'medium' | 'high' (default 'medium')
const webrtcPeers = new Map();         // viewerId -> { pc, videoDc, ctrlDc, serial, deviceId, videoOpen, ctrlOpen, seq }
const wsVideoPausedSerials = new Set(); // serials where all viewers are on WebRTC UDP (skip duplicate WS video upload)
const wsAwaitingKeyframe = new Set();   // serials waiting for next clean IDR after extreme WS congestion drop
const pushedStealthJars = new Set();    // serials that already have scrcpy-server jar pushed (saves 400ms on restart)

const PONG_BUF = Buffer.from([0x50, 0x4f, 0x4e, 0x47]); // 'PONG'
const WEBRTC_MAX_CHUNK = 56 * 1024;
// STRICT DIRECT P2P WEBRTC (STUN ONLY — ZERO TURN SERVERS, ZERO TURN RELAYS)
const WEBRTC_STUN_ONLY_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];
const WEBRTC_AUD_PREFIX = Buffer.from('AUD:');

// Per-device configurable stream profile, custom resolution/FPS, and Adaptive Bitrate (ABR) tier
const deviceStreamConfig = new Map(); // serial -> { profile: 'low_latency'|'balanced'|'high_quality', customMaxSize?: number, customMaxFps?: number, abrTier: 0|1|2|3, cleanSince: number, lastAdjustAt: number }

// Host PC CPU / RAM / GPU / Network Telemetry (sampled asynchronously without stalling media)
let prevCpuSnap = null;
let cachedHostTelemetry = {
  cpuPct: 0,
  ramPct: 0,
  ramUsedGb: 0,
  ramTotalGb: Math.round((os.totalmem() / (1024 * 1024 * 1024)) * 10) / 10,
  cpuCores: os.cpus().length || 4,
  gpuName: 'Hardware GPU',
  gpuPct: 0,
  netTxKbps: 0,
};
let webrtcBytesSentWindow = 0;
let webrtcBytesWindowStart = Date.now();

function sampleCpuPercent() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const c of cpus) {
    idle += c.times.idle;
    total += c.times.user + c.times.nice + c.times.sys + c.times.idle + c.times.irq;
  }
  if (!prevCpuSnap) {
    prevCpuSnap = { idle, total };
    return 0;
  }
  const diffIdle = idle - prevCpuSnap.idle;
  const diffTotal = total - prevCpuSnap.total;
  prevCpuSnap = { idle, total };
  if (diffTotal <= 0) return cachedHostTelemetry.cpuPct;
  return Math.max(0, Math.min(100, Math.round((1 - diffIdle / diffTotal) * 100)));
}

function refreshGpuTelemetryAsync() {
  if (process.platform !== 'win32') return;
  try {
    const ps = spawn('powershell.exe', [
      '-NoProfile', '-Command',
      '$n=(Get-CimInstance Win32_VideoController | Select-Object -First 1 -ExpandProperty Name); ' +
      '$u=0; try { $s=(Get-Counter "\\GPU Engine(*engtype_3D)\\Utilization Percentage" -ErrorAction SilentlyContinue).CounterSamples; if ($s) { $u=[math]::Round(($s | Measure-Object CookedValue -Sum).Sum) } } catch {}; ' +
      'Write-Output "$n|$u"'
    ], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    ps.stdout.on('data', (d) => { out += d.toString('utf8'); });
    ps.on('close', () => {
      const parts = out.trim().split('|');
      if (parts[0]) cachedHostTelemetry.gpuName = parts[0].trim();
      const pct = parseInt(parts[1], 10);
      if (!Number.isNaN(pct)) cachedHostTelemetry.gpuPct = Math.max(0, Math.min(100, pct));
    });
  } catch (e) {}
}

function updateHostTelemetry() {
  const now = Date.now();
  const elapsedSec = Math.max(0.5, (now - webrtcBytesWindowStart) / 1000);
  const netTxKbps = Math.round((webrtcBytesSentWindow * 8) / (elapsedSec * 1000));
  webrtcBytesSentWindow = 0;
  webrtcBytesWindowStart = now;

  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;

  cachedHostTelemetry.cpuPct = sampleCpuPercent();
  cachedHostTelemetry.ramPct = Math.round((usedMem / totalMem) * 100);
  cachedHostTelemetry.ramUsedGb = Math.round((usedMem / (1024 * 1024 * 1024)) * 10) / 10;
  cachedHostTelemetry.ramTotalGb = Math.round((totalMem / (1024 * 1024 * 1024)) * 10) / 10;
  cachedHostTelemetry.netTxKbps = netTxKbps;

  // Broadcast live telemetry to all open WebRTC peers via ctrl DataChannel
  for (const peer of webrtcPeers.values()) {
    if (!peer.ctrlDc || peer.ctrlDc.readyState !== 'open') continue;
    const prof = getQualityProfile(peer.serial);
    const cfg = getDeviceStreamConfig(peer.serial);
    try {
      peer.ctrlDc.send(JSON.stringify({
        type: 'host-telemetry',
        ...cachedHostTelemetry,
        profile: cfg.profile,
        abrTier: cfg.abrTier,
        effectiveMaxSize: prof.maxSize,
        effectiveMaxFps: prof.maxFps,
        effectiveBitrateKbps: Math.round(prof.bitRate / 1000),
      }));
    } catch (e) {}
  }
}

setInterval(updateHostTelemetry, 2000);
setTimeout(refreshGpuTelemetryAsync, 3000);
setInterval(refreshGpuTelemetryAsync, 15000);

function getDeviceStreamConfig(serial) {
  if (!deviceStreamConfig.has(serial)) {
    deviceStreamConfig.set(serial, {
      profile: 'balanced',
      customMaxSize: null,
      customMaxFps: null,
      abrTier: 0,
      cleanSince: Date.now(),
      lastAdjustAt: 0,
    });
  }
  return deviceStreamConfig.get(serial);
}

function applyAbrFeedback(serial, fb) {
  const cfg = getDeviceStreamConfig(serial);
  const now = Date.now();
  const rtt = Number(fb?.rttMs || 0);
  const loss = Number(fb?.lossPct || 0);
  const jitter = Number(fb?.jitterMs || 0);
  const bpDrops = Number(fb?.bpDrops || 0);
  const cpuHigh = cachedHostTelemetry.cpuPct >= 85;
  const congested = loss >= 3.0 || rtt >= 240 || jitter >= 45 || bpDrops >= 3 || cpuHigh;
  const clean = loss < 0.5 && rtt > 0 && rtt < 110 && jitter < 20 && bpDrops === 0 && cachedHostTelemetry.cpuPct < 70;

  if (congested) {
    cfg.cleanSince = now;
    if (cfg.abrTier < 3 && now - cfg.lastAdjustAt >= 6000) {
      cfg.abrTier++;
      cfg.lastAdjustAt = now;
      const p = getQualityProfile(serial);
      console.log(`[ABR] 📉 Network/Host congestion (rtt=${rtt}ms loss=${loss}% cpu=${cachedHostTelemetry.cpuPct}%) -> tier ${cfg.abrTier} (${p.maxSize}p @ ${p.maxFps}fps, ${Math.round(p.bitRate / 1000)}kbps)`);
      const existing = activeStreams.get(serial);
      if (existing) {
        try { existing.stop(); } catch (e) {}
        setTimeout(() => startStream(serialToActiveDeviceId.get(serial), serial), 200);
      }
    }
  } else if (clean) {
    if (cfg.abrTier > 0 && now - cfg.cleanSince >= 15000 && now - cfg.lastAdjustAt >= 12000) {
      cfg.abrTier--;
      cfg.lastAdjustAt = now;
      cfg.cleanSince = now;
      const p = getQualityProfile(serial);
      console.log(`[ABR] 📈 Network recovered -> tier ${cfg.abrTier} (${p.maxSize}p @ ${p.maxFps}fps, ${Math.round(p.bitRate / 1000)}kbps)`);
      const existing = activeStreams.get(serial);
      if (existing) {
        try { existing.stop(); } catch (e) {}
        setTimeout(() => startStream(serialToActiveDeviceId.get(serial), serial), 200);
      }
    }
  } else {
    cfg.cleanSince = now;
  }
}

function closeWebRtcPeer(viewerId) {
  const peer = webrtcPeers.get(viewerId);
  if (!peer) return;
  webrtcPeers.delete(viewerId);
  try { peer.videoDc?.close(); } catch (e) {}
  try { peer.ctrlDc?.close(); } catch (e) {}
  try { peer.pc?.close(); } catch (e) {}
  if (!hasAudioDemand(peer.serial)) {
    activeStreams.get(peer.serial)?.stopAudio?.();
  }
}

function closeWebRtcPeersForSerial(serial) {
  for (const [vid, peer] of webrtcPeers.entries()) {
    if (peer.serial === serial) closeWebRtcPeer(vid);
  }
}

function reportWebRtcDiag(viewerId, deviceId, reason) {
  if (ws && ws.readyState === 1) {
    try { ws.send(JSON.stringify({ type: 'webrtc-diag', viewerId, deviceId, reason: String(reason).slice(0, 200) })); } catch (e) {}
  }
}

async function handleWebRtcOffer(msg) {
  const { viewerId, deviceId, serial, sdp } = msg;
  if (!viewerId || !sdp) return;
  const targetSerial = serial || (deviceId ? deviceIdToSerial.get(deviceId) : null) || (deviceId ? registeredDevices.get(deviceId) : null) || '';
  if (!targetSerial) {
    reportWebRtcDiag(viewerId, deviceId, 'device-serial-not-found');
    return;
  }

  const engine = loadWebRtcEngine(agentDir);
  if (!engine || !engine.RTCPeerConnection) {
    reportWebRtcDiag(viewerId, deviceId, 'werift-installing');
    if (ws && ws.readyState === 1) {
      try {
        ws.send(JSON.stringify({
          type: 'webrtc-error',
          viewerId,
          deviceId,
          error: 'Host agent is initializing its Direct WebRTC engine (werift). Please retry in 10 seconds.',
        }));
      } catch (e) {}
    }
    return;
  }

  closeWebRtcPeer(viewerId);
  if (deviceId) {
    serialToActiveDeviceId.set(targetSerial, deviceId);
    deviceIdToSerial.set(deviceId, targetSerial);
  }

  try {
    const pc = new engine.RTCPeerConnection({
      iceServers: WEBRTC_STUN_ONLY_SERVERS,
    });

    const peer = {
      viewerId,
      deviceId,
      serial: targetSerial,
      pc,
      videoDc: null,
      ctrlDc: null,
      videoOpen: false,
      audioEnabled: true,
      awaitingKeyframe: false,
      seq: 0,
      bpDrops: 0,
    };
    webrtcPeers.set(viewerId, peer);

    pc.onicecandidate = (ev) => {
      const cand = ev?.candidate;
      if (!cand || !cand.candidate) return;
      // STRICT NO-TURN POLICY: never emit relay candidates
      if (/\btyp\s+relay\b/i.test(cand.candidate)) return;
      if (ws && ws.readyState === 1) {
        try {
          ws.send(JSON.stringify({
            type: 'ice-candidate',
            viewerId,
            deviceId,
            serial: targetSerial,
            candidate: cand.candidate,
            sdpMid: cand.sdpMid || '0',
          }));
        } catch (e) {}
      }
    };

    pc.oniceconnectionstatechange = () => {
      const st = pc.iceConnectionState;
      console.log(`[WebRTC] ICE state (${targetSerial}, viewer=${viewerId.slice(0, 8)}): ${st}`);
      if (st === 'failed' || st === 'closed') {
        closeWebRtcPeer(viewerId);
      }
    };

    pc.ondatachannel = (ev) => {
      const dc = ev?.channel || ev;
      if (!dc) return;
      const label = dc.label || '';

      if (label === 'video') {
        peer.videoDc = dc;
        const onVideoOpen = () => {
          peer.videoOpen = true;
          peer.awaitingKeyframe = false;
          console.log(`[WebRTC] ⚡ Direct UDP P2P video DataChannel OPEN for ${targetSerial}`);
          wakePhone(targetSerial);
          startStream(deviceId, targetSerial);
          const dims = deviceDimensions.get(targetSerial);
          if (dims && peer.ctrlDc && peer.ctrlDc.readyState === 'open') {
            try {
              peer.ctrlDc.send(JSON.stringify({ type: 'device-dimensions', deviceId, serial: targetSerial, width: dims.width, height: dims.height }));
            } catch (e) {}
          }
          const cached = cachedKeyframes.get(targetSerial);
          if (cached) {
            sendVideoFrameToSinglePeer(peer, cached, true, Date.now());
          } else {
            safeRequestKeyframe(targetSerial);
          }
          if (peer.audioEnabled) {
            activeStreams.get(targetSerial)?.ensureAudio?.();
          }
        };
        if (dc.readyState === 'open') onVideoOpen();
        else dc.onopen = onVideoOpen;

        dc.onclose = () => { peer.videoOpen = false; };
        dc.onerror = () => { peer.videoOpen = false; };
      } else if (label === 'ctrl') {
        peer.ctrlDc = dc;
        dc.onopen = () => {
          console.log(`[WebRTC] 🎮 Direct UDP P2P ctrl DataChannel OPEN for ${targetSerial}`);
          const dims = deviceDimensions.get(targetSerial);
          if (dims) {
            try {
              dc.send(JSON.stringify({ type: 'device-dimensions', deviceId, serial: targetSerial, width: dims.width, height: dims.height }));
            } catch (e) {}
          }
        };
        dc.onmessage = (msgEv) => {
          const raw = msgEv?.data !== undefined ? msgEv.data : msgEv;
          if (Buffer.isBuffer(raw) || raw instanceof Uint8Array || raw instanceof ArrayBuffer) {
            const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
            // 12-byte zero-JSON binary touch ('TC')
            if (buf.length === 12 && buf[0] === 0x54 && buf[1] === 0x43) {
              handleFastBinaryTouch(
                targetSerial,
                buf[2],
                buf.readUInt16BE(4),
                buf.readUInt16BE(6),
                buf.readUInt16BE(8),
                buf.readUInt16BE(10)
              );
              return;
            }
            // 10-byte NTP-style clock-sync ping ('PG' + float64 clientTs) -> 18-byte 'PO' + clientTs + agentTs
            if (buf.length === 10 && buf[0] === 0x50 && buf[1] === 0x47) {
              const pong = Buffer.allocUnsafe(18);
              pong[0] = 0x50; // 'P'
              pong[1] = 0x4f; // 'O'
              buf.copy(pong, 2, 2, 10);
              pong.writeDoubleBE(Date.now(), 10);
              try { dc.send(pong); } catch (e) {}
              return;
            }
            // Legacy 4-byte 'PING' -> 'PONG'
            if (buf.length === 4 && buf[0] === 0x50 && buf[1] === 0x49 && buf[2] === 0x4e && buf[3] === 0x47) {
              try { dc.send(Buffer.from('PONG')); } catch (e) {}
              return;
            }
            return;
          }

          if (typeof raw === 'string') {
            try {
              const parsed = JSON.parse(raw);
              if (parsed.type === 'control-input') {
                handleMessage({ ...parsed, deviceId, serial: targetSerial });
              } else if (parsed.type === 'request-keyframe' || parsed.type === 'refresh-stream') {
                safeRequestKeyframe(targetSerial);
              } else if (parsed.type === 'set-audio') {
                peer.audioEnabled = !!parsed.enabled;
                if (peer.audioEnabled) activeStreams.get(targetSerial)?.ensureAudio?.();
                else if (!hasAudioDemand(targetSerial)) activeStreams.get(targetSerial)?.stopAudio?.();
              } else if (parsed.type === 'set-stream-config' || parsed.type === 'set-quality') {
                const cfg = getDeviceStreamConfig(targetSerial);
                const nextProfile =
                  parsed.profile ||
                  (parsed.quality === 'low' ? 'low_latency' : parsed.quality === 'high' ? 'high_quality' : 'balanced');
                const nextMaxSize = parsed.maxSize ? Number(parsed.maxSize) : null;
                const nextMaxFps = parsed.maxFps ? Number(parsed.maxFps) : null;
                const changed =
                  cfg.profile !== nextProfile ||
                  cfg.customMaxSize !== nextMaxSize ||
                  cfg.customMaxFps !== nextMaxFps ||
                  cfg.abrTier !== 0;
                cfg.profile = nextProfile;
                cfg.customMaxSize = nextMaxSize;
                cfg.customMaxFps = nextMaxFps;
                cfg.abrTier = 0;
                cfg.lastAdjustAt = Date.now();
                if (changed) {
                  const existing = activeStreams.get(targetSerial);
                  if (existing) {
                    try { existing.stop(); } catch (e) {}
                    setTimeout(() => startStream(deviceId, targetSerial), 200);
                  }
                }
              } else if (parsed.type === 'abr-feedback') {
                applyAbrFeedback(targetSerial, { ...parsed, bpDrops: peer.bpDrops });
                peer.bpDrops = 0;
              } else if (parsed.type === 'inject-camera-photo' || parsed.type === 'mic-audio-stream' || parsed.type === 'mic-audio-stop') {
                handleMessage({ ...parsed, deviceId, serial: targetSerial });
              }
            } catch (e) {}
          }
        };
      }
    };

    await pc.setRemoteDescription(new engine.RTCSessionDescription(sdp, 'offer'));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);

    if (ws && ws.readyState === 1 && pc.localDescription?.sdp) {
      ws.send(JSON.stringify({
        type: 'webrtc-answer',
        viewerId,
        deviceId,
        serial: targetSerial,
        sdp: pc.localDescription.sdp,
      }));
      console.log(`[WebRTC] 📤 Sent Direct P2P SDP answer to viewer ${viewerId.slice(0, 8)} (${targetSerial})`);
    }
  } catch (err) {
    console.error(`[WebRTC] Offer negotiation error (${targetSerial}):`, err.message);
    reportWebRtcDiag(viewerId, deviceId, err.message);
    closeWebRtcPeer(viewerId);
  }
}

function sendVideoFrameToSinglePeer(peer, payload, isKeyframe, captureTsMs) {
  if (!peer.videoOpen || !peer.videoDc || peer.videoDc.readyState !== 'open') return false;
  try {
    const buffered = typeof peer.videoDc.bufferedAmount === 'number' ? peer.videoDc.bufferedAmount : 0;
    if (isKeyframe) {
      peer.awaitingKeyframe = false;
      if (buffered > 256 * 1024) {
        peer.bpDrops++;
        return false;
      }
    } else {
      if (peer.awaitingKeyframe) return false;
      if (buffered > 48 * 1024) {
        peer.awaitingKeyframe = true;
        peer.bpDrops++;
        return false;
      }
    }

    peer.seq = (peer.seq + 1) & 0xffff;
    const totalChunks = Math.max(1, Math.ceil(payload.length / WEBRTC_MAX_CHUNK));
    for (let idx = 0; idx < totalChunks; idx++) {
      const slice = totalChunks === 1
        ? payload
        : payload.subarray(idx * WEBRTC_MAX_CHUNK, (idx + 1) * WEBRTC_MAX_CHUNK);
      const pkt = Buffer.allocUnsafe(14 + slice.length);
      pkt[0] = 0x56; // 'V'
      pkt[1] = 0x46; // 'F'
      pkt[2] = totalChunks;
      pkt[3] = idx;
      pkt.writeUInt16BE(peer.seq, 4);
      pkt.writeDoubleBE(captureTsMs, 6);
      slice.copy(pkt, 14);
      peer.videoDc.send(pkt);
      webrtcBytesSentWindow += pkt.length;
    }
    return true;
  } catch (e) {
    return false;
  }
}

function sendVideoToWebRtcPeers(serial, payload, isKeyframe) {
  const captureTsMs = Date.now();
  let sentAny = false;
  for (const peer of webrtcPeers.values()) {
    if (peer.serial !== serial) continue;
    if (sendVideoFrameToSinglePeer(peer, payload, isKeyframe, captureTsMs)) {
      sentAny = true;
    }
  }
  return sentAny;
}

function sendAudioToWebRtcPeers(serial, pcmChunk) {
  let pkt = null;
  for (const peer of webrtcPeers.values()) {
    if (peer.serial !== serial || !peer.videoOpen || !peer.audioEnabled || !peer.videoDc || peer.videoDc.readyState !== 'open') continue;
    const buffered = typeof peer.videoDc.bufferedAmount === 'number' ? peer.videoDc.bufferedAmount : 0;
    if (buffered > 128 * 1024) continue;
    if (!pkt) pkt = Buffer.concat([WEBRTC_AUD_PREFIX, pcmChunk]);
    try {
      peer.videoDc.send(pkt);
      webrtcBytesSentWindow += pkt.length;
    } catch (e) {}
  }
}

function getQualityProfile(serial) {
  const cfg = getDeviceStreamConfig(serial);
  const hostCan1080 = (cachedHostTelemetry.cpuCores >= 4 && cachedHostTelemetry.cpuPct < 75 && cachedHostTelemetry.ramPct < 80);

  let maxSize = hostCan1080 ? 1080 : 720;
  let maxFps = 60;
  let bitRate = 2500000;

  if (cfg.profile === 'low_latency') {
    maxSize = 720;
    maxFps = 60;
    bitRate = 1200000;
  } else if (cfg.profile === 'high_quality') {
    maxSize = 1080;
    maxFps = 60;
    bitRate = 4500000;
  }

  if (cfg.customMaxSize) maxSize = cfg.customMaxSize;
  if (cfg.customMaxFps) maxFps = cfg.customMaxFps;

  // Apply ABR degradation tiers cleanly (prioritizes smooth interaction over max resolution)
  if (cfg.abrTier === 1) {
    maxSize = Math.min(maxSize, 720);
    bitRate = Math.round(bitRate * 0.65);
  } else if (cfg.abrTier === 2) {
    maxSize = Math.min(maxSize, 540);
    bitRate = Math.round(bitRate * 0.42);
  } else if (cfg.abrTier >= 3) {
    maxSize = Math.min(maxSize, 480);
    maxFps = Math.min(maxFps, 30);
    bitRate = Math.round(bitRate * 0.28);
  }

  return { maxSize, maxFps, bitRate };
}

function getFreshCachedKeyframe(key, maxAgeMs = 2500) {
  const ts = cachedKeyframeTs.get(key) || 0;
  if (!ts || Date.now() - ts > maxAgeMs) return null;
  return cachedKeyframes.get(key) || null;
}

// Dedicated per-device port allocation
// Each phone gets its own deterministic, conflict-free local TCP ports for scrcpy and audio
const allocatedDevicePorts = new Map(); // serial -> { videoPort: number, audioPort: number, scid: string, audioScid: string }
let nextAvailablePort = 28100;

function getDevicePorts(serial) {
  if (!allocatedDevicePorts.has(serial)) {
    let hash = 0;
    for (let i = 0; i < serial.length; i++) {
      hash = ((hash << 5) - hash + serial.charCodeAt(i)) & 0x7fffffff;
    }
    const scid = Math.abs(hash).toString(16).padStart(8, '0');
    const audioScid = Math.abs((hash ^ 0x5a5a5a5a) & 0x7fffffff).toString(16).padStart(8, '0');

    const videoPort = nextAvailablePort;
    const audioPort = nextAvailablePort + 1;
    nextAvailablePort += 2;

    allocatedDevicePorts.set(serial, { videoPort, audioPort, scid, audioScid });
  }
  return allocatedDevicePorts.get(serial);
}

function getTargetDevIdBuf(devId) {
  return Buffer.from(devId || '', 'utf8');
}
let ws = null;
let isReconnecting = false;
let lastActivityTime = Date.now();
let pingInterval = null;
let watchdogTimer = null;
let reconnectTimer = null;
let consecutiveWsFailures = 0;
let consecutiveHeartbeatFailures = 0;

function getBackendPool() {
  const pool = [];
  if (Array.isArray(config.backendUrls)) {
    for (const u of config.backendUrls) {
      if (u && typeof u === 'string') pool.push(u.replace(/\/+$/, ''));
    }
  }
  if (config.backendUrl) {
    const primary = config.backendUrl.replace(/\/+$/, '');
    if (!pool.includes(primary)) pool.unshift(primary);
  }
  return pool.length > 0 ? pool : ['https://api.vertext.online'];
}

async function discoverCloudflarePool(pool) {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 2500);
    const r = await fetch('https://cloudflare-dns.com/dns-query?name=pool.vertext.online&type=TXT', {
      headers: { accept: 'application/dns-json' },
      signal: ctrl.signal,
    });
    clearTimeout(t);
    if (!r.ok) return;
    const json = await r.json();
    for (const ans of json?.Answer || []) {
      const raw = String(ans.data || '').replace(/^"|"$/g, '');
      for (const entry of raw.split(',')) {
        const clean = entry.trim().replace(/\/+$/, '');
        if (clean.startsWith('https://') && !pool.includes(clean)) {
          pool.push(clean);
        }
      }
    }
  } catch (e) {}
}

async function failoverToHealthyBackend() {
  const pool = getBackendPool();
  await discoverCloudflarePool(pool);
  if (pool.length <= 1) return false;
  const current = (config.backendUrl || '').replace(/\/+$/, '');
  for (const candidate of pool) {
    if (candidate === current) continue;
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 3000);
      const r = await fetch(`${candidate}/health`, { signal: ctrl.signal });
      clearTimeout(t);
      if (r.ok) {
        console.warn(`[Failover] 🔄 Primary server (${current}) unreachable. Switching to healthy server: ${candidate}`);
        config.backendUrl = candidate;
        consecutiveWsFailures = 0;
        consecutiveHeartbeatFailures = 0;
        return true;
      }
    } catch (e) {}
  }
  return false;
}

function scheduleReconnect() {
  if (isReconnecting) return;
  isReconnecting = true;
  if (reconnectTimer) clearTimeout(reconnectTimer);
  console.log('[StreamBridge] ⚡ Immediate auto-recovery initiated. Reconnecting in 500ms...');
  reconnectTimer = setTimeout(async () => {
    isReconnecting = false;
    consecutiveWsFailures++;
    if (consecutiveWsFailures >= 3) {
      await failoverToHealthyBackend();
    }
    connectWebSocket();
  }, 500);
}

function connectWebSocket() {
  if (!config.agentAuthToken) {
    console.warn('[StreamBridge] Missing agentAuthToken in credentials. Waiting for enrollment...');
    return;
  }

  const wsProto = config.backendUrl.startsWith('https') ? 'wss:' : 'ws:';
  const baseHost = config.backendUrl.replace(/^https?:\/\//, '');
  // Bypass Cloudflare proxy hop for low-latency streaming when using api.vertext.online; fall back on failures
  const host = (baseHost === 'api.vertext.online' && consecutiveWsFailures < 2) ? 'api-streams.vertext.online' : baseHost;
  const wsUrl = `${wsProto}//${host}/ws?token=${encodeURIComponent(config.agentAuthToken)}&type=agent`;

  console.log(`[StreamBridge] Connecting to Cloud Signaling: ${wsProto}//${host}/ws...`);

  if (pingInterval) { clearInterval(pingInterval); pingInterval = null; }
  if (watchdogTimer) { clearInterval(watchdogTimer); watchdogTimer = null; }

  try {
    ws = new WsClient(wsUrl, { perMessageDeflate: false });

    lastActivityTime = Date.now();

    ws.onopen = () => {
      console.log('[StreamBridge] 🟢 Connected to Cloud Signaling Gateway successfully.');
      isReconnecting = false;
      consecutiveWsFailures = 0;
      lastActivityTime = Date.now();
      try { ws._socket?.setNoDelay?.(true); } catch (e) {}

      // Open dedicated 0-video-bytes Control-Only TCP socket with 8s keepalive ping + auto-reconnect
      // so NAT/proxy idle timeouts NEVER kill the control pipe or force touches onto the video socket!
      const openAgentCtrlWs = () => {
        if (!ws || ws.readyState !== 1) return;
        try {
          if (globalThis.__vertexCtrlPingTimer) {
            clearInterval(globalThis.__vertexCtrlPingTimer);
            globalThis.__vertexCtrlPingTimer = null;
          }
          if (globalThis.__vertexCtrlWs) {
            try { globalThis.__vertexCtrlWs.onclose = null; globalThis.__vertexCtrlWs.close(); } catch (e) {}
          }
          const ctrlWsUrl = `${wsUrl}&channel=ctrl`;
          const ctrlWs = new WsClient(ctrlWsUrl, { perMessageDeflate: false });
          globalThis.__vertexCtrlWs = ctrlWs;
          ctrlWs.onopen = () => {
            try { ctrlWs._socket?.setNoDelay?.(true); } catch (e) {}
            console.log('[StreamBridge] 🎮 Dedicated 0-video-bytes Control TCP channel OPEN');
            if (globalThis.__vertexCtrlPingTimer) clearInterval(globalThis.__vertexCtrlPingTimer);
            globalThis.__vertexCtrlPingTimer = setInterval(() => {
              if (ctrlWs && ctrlWs.readyState === 1) {
                try { ctrlWs.send(JSON.stringify({ type: 'ping' })); } catch (e) {}
              }
            }, 8000);
          };
          ctrlWs.onmessage = async (event) => {
            try {
              if (typeof event.data !== 'string') {
                const rawBuf = Buffer.isBuffer(event.data)
                  ? event.data
                  : (event.data instanceof ArrayBuffer
                    ? Buffer.from(event.data)
                    : (ArrayBuffer.isView(event.data) ? Buffer.from(event.data.buffer, event.data.byteOffset, event.data.byteLength) : null));
                if (rawBuf && rawBuf.length === 48 && rawBuf[36] === 0x54 && rawBuf[37] === 0x43) {
                  const devId = rawBuf.subarray(0, 36).toString('ascii').trim();
                  const targetSerial = deviceIdToSerial.get(devId) || registeredDevices.get(devId) || '';
                  if (targetSerial) {
                    handleFastBinaryTouch(
                      targetSerial,
                      rawBuf[38],
                      rawBuf.readUInt16BE(40),
                      rawBuf.readUInt16BE(42),
                      rawBuf.readUInt16BE(44),
                      rawBuf.readUInt16BE(46)
                    );
                  }
                  return;
                }
              }
              const text = typeof event.data === 'string' ? event.data : event.data.toString();
              if (text.includes('"pong"')) return;
              const parsed = JSON.parse(text);
              if (parsed.type === 'control-input') {
                await handleMessage(parsed);
              }
            } catch (e) {}
          };
          ctrlWs.onerror = () => {};
          ctrlWs.onclose = () => {
            if (globalThis.__vertexCtrlPingTimer) {
              clearInterval(globalThis.__vertexCtrlPingTimer);
              globalThis.__vertexCtrlPingTimer = null;
            }
            if (globalThis.__vertexCtrlWs === ctrlWs) {
              globalThis.__vertexCtrlWs = null;
              if (ws && ws.readyState === 1) {
                setTimeout(openAgentCtrlWs, 1200);
              }
            }
          };
        } catch (e) {}
      };
      openAgentCtrlWs();

      // Active bidirectional RFC 6455 transport ping every 8s: keeps Cloudflare and Nginx reverse proxies permanently alive
      if (pingInterval) clearInterval(pingInterval);
      pingInterval = setInterval(() => {
        if (ws && ws.readyState === 1) {
          try {
            if (typeof ws.ping === 'function') {
              ws.ping();
            } else {
              ws.send(JSON.stringify({ type: 'ping' }));
            }
          } catch (e) {}
        }
      }, 8000);

      // Connection watchdog: if no activity / pong in 50s, force instant clean reconnect
      if (watchdogTimer) clearInterval(watchdogTimer);
      watchdogTimer = setInterval(() => {
        if (ws && ws.readyState === 1 && Date.now() - lastActivityTime > 50000) {
          console.warn('[StreamBridge] ⚠️ Keepalive watchdog timeout (no activity in 50s). Re-syncing stream...');
          try { ws.terminate ? ws.terminate() : ws.close(); } catch (e) {}
        }
      }, 5000);

      // Re-register each physical phone and push keyframes immediately for instant viewer recovery (< 1s)
      const registeredSerials = new Set();
      for (const [devId, ser] of registeredDevices.entries()) {
        if (registeredSerials.has(ser)) continue;
        registeredSerials.add(ser);
        const activeDevId = serialToActiveDeviceId.get(ser) || devId;
        console.log(`[StreamBridge] Registering active device producer: ${activeDevId} (${ser})`);
        ws.send(JSON.stringify({ type: 'agent-register-device', deviceId: activeDevId, serial: ser, binaryTouch: true }));

        // Force scrcpy to produce an immediate fresh IDR keyframe
        const ctrl = controlSockets.get(ser);
        if (ctrl && !ctrl.destroyed) {
          try { ctrl.write(Buffer.from([17])); } catch (e) {}
        }
        const cached = getFreshCachedKeyframe(ser);
        if (cached && ws.readyState === 1) {
          try { ws.send(Buffer.concat([getTargetDevIdBuf(activeDevId), cached])); } catch (e) {}
        }
      }
    };

    if (typeof ws.on === 'function') {
      ws.on('pong', () => { lastActivityTime = Date.now(); });
      ws.on('ping', () => {
        lastActivityTime = Date.now();
        try { ws.pong(); } catch (e) {}
      });
    }

    ws.onmessage = async (event) => {
      lastActivityTime = Date.now();
      try {
        if (typeof event.data !== 'string') {
          const rawBuf = Buffer.isBuffer(event.data)
            ? event.data
            : (event.data instanceof ArrayBuffer
              ? Buffer.from(event.data)
              : (ArrayBuffer.isView(event.data) ? Buffer.from(event.data.buffer, event.data.byteOffset, event.data.byteLength) : null));
          if (rawBuf && rawBuf.length === 48 && rawBuf[36] === 0x54 && rawBuf[37] === 0x43) {
            const devId = rawBuf.subarray(0, 36).toString('ascii').trim();
            const targetSerial = deviceIdToSerial.get(devId) || registeredDevices.get(devId) || '';
            if (targetSerial) {
              handleFastBinaryTouch(
                targetSerial,
                rawBuf[38],
                rawBuf.readUInt16BE(40),
                rawBuf.readUInt16BE(42),
                rawBuf.readUInt16BE(44),
                rawBuf.readUInt16BE(46)
              );
            }
            return;
          }
        }
        const text = typeof event.data === 'string' ? event.data : event.data.toString();
        const msg = JSON.parse(text);
        await handleMessage(msg);
      } catch (e) {
        console.error('[StreamBridge] Error handling message:', e.message);
      }
    };

    ws.onclose = (e) => {
      if (pingInterval) { clearInterval(pingInterval); pingInterval = null; }
      if (watchdogTimer) { clearInterval(watchdogTimer); watchdogTimer = null; }
      console.warn(`[StreamBridge] 🟡 WebSocket disconnected (code: ${e.code || 'closed'}). Reconnecting in 1.5s...`);
      scheduleReconnect();
    };

    ws.onerror = (e) => {
      console.warn('[StreamBridge] 🔴 WebSocket error:', e.message || 'connection failed');
    };
  } catch (err) {
    console.error('[StreamBridge] Connection error:', err.message);
    scheduleReconnect();
  }
}

async function handleMessage(msg) {
  switch (msg.type) {
    case 'start-stream':
    case 'request-stream': {
      const { deviceId, serial } = msg;
      const targetSerial = serial || (deviceId ? deviceIdToSerial.get(deviceId) : null) || (deviceId ? registeredDevices.get(deviceId) : null) || '';
      console.log(`[StreamBridge] 📺 Viewer active — starting cloud relay for: ${deviceId} (${targetSerial})`);
      if (targetSerial) {
        streamingToCloud.add(targetSerial);
        if (deviceId) {
          serialToActiveDeviceId.set(targetSerial, deviceId);
          deviceIdToSerial.set(deviceId, targetSerial);
        }
        // Send latest warm keyframe immediately so switching streams shows video in 1 RTT (no 600ms RESET_VIDEO teardown!)
        const cached = cachedKeyframes.get(targetSerial);
        if (cached && ws && ws.readyState === 1) {
          const targetDevId = serialToActiveDeviceId.get(targetSerial) || deviceId;
          try { ws.send(Buffer.concat([getTargetDevIdBuf(targetDevId), cached])); } catch (e) {}
        }
        // Only trigger RESET_VIDEO if stream isn't warm yet or has no cached keyframe (natural i-frame-interval=1 updates every 1s!)
        if (!activeStreams.has(targetSerial) || !cached) {
          safeRequestKeyframe(targetSerial);
        }
        wakePhone(targetSerial);
        startStream(deviceId, targetSerial);
        if (audioEnabledSerials.has(targetSerial)) {
          activeStreams.get(targetSerial)?.ensureAudio?.();
        }
      }
      break;
    }

    case 'set-audio': {
      const { deviceId, serial, enabled } = msg;
      const targetSerial = serial || (deviceId ? deviceIdToSerial.get(deviceId) : null) || (deviceId ? registeredDevices.get(deviceId) : null) || '';
      if (targetSerial) {
        if (enabled) {
          audioEnabledSerials.add(targetSerial);
          activeStreams.get(targetSerial)?.ensureAudio?.();
        } else {
          audioEnabledSerials.delete(targetSerial);
          activeStreams.get(targetSerial)?.stopAudio?.();
        }
      }
      break;
    }

    case 'set-quality': {
      const { deviceId, serial, quality } = msg;
      const targetSerial = serial || (deviceId ? deviceIdToSerial.get(deviceId) : null) || (deviceId ? registeredDevices.get(deviceId) : null) || '';
      if (targetSerial && (quality === 'low' || quality === 'medium' || quality === 'high')) {
        const prev = deviceQuality.get(targetSerial) || 'medium';
        if (prev !== quality) {
          deviceQuality.set(targetSerial, quality);
          console.log(`[StreamBridge] 🎚️ Switching ${targetSerial} stream quality: ${prev} -> ${quality}`);
          const existing = activeStreams.get(targetSerial);
          if (existing) {
            try { existing.stop(); } catch (e) {}
            setTimeout(() => startStream(deviceId || serialToActiveDeviceId.get(targetSerial), targetSerial), 250);
          }
        }
      }
      break;
    }

    case 'refresh-stream':
    case 'request-keyframe': {
      const { deviceId, serial } = msg;
      const targetSerial = serial || (deviceId ? deviceIdToSerial.get(deviceId) : null) || (deviceId ? registeredDevices.get(deviceId) : null) || '';
      if (targetSerial) {
        streamingToCloud.add(targetSerial);
        // NEVER replay cachedKeyframes onto a live stream (causes viewer to flash old/previous screens).
        // Always trigger encoder RESET_VIDEO for a fresh IDR keyframe of the current screen.
        safeRequestKeyframe(targetSerial);
        if (!activeStreams.has(targetSerial)) {
          startStream(deviceId, targetSerial);
        }
      }
      break;
    }

    case 'idle-stream': {
      const { deviceId, serial } = msg;
      const targetSerial = serial || (deviceId ? deviceIdToSerial.get(deviceId) : null) || (deviceId ? registeredDevices.get(deviceId) : null) || '';
      if (targetSerial) {
        streamingToCloud.delete(targetSerial);
        audioEnabledSerials.delete(targetSerial);
        wsVideoPausedSerials.delete(targetSerial);
        wsAwaitingKeyframe.delete(targetSerial);
        closeWebRtcPeersForSerial(targetSerial);
        activeStreams.get(targetSerial)?.stopAudio?.();
        console.log(`[StreamBridge] ⏸️ 0 viewers — paused cloud upload & audio (video/control warm) for: ${targetSerial}`);
      }
      break;
    }

    case 'webrtc-offer': {
      handleWebRtcOffer(msg);
      break;
    }

    case 'ice-candidate': {
      const peer = msg.viewerId ? webrtcPeers.get(msg.viewerId) : null;
      if (peer && peer.pc && msg.candidate && !/\btyp\s+relay\b/i.test(String(msg.candidate))) {
        try {
          const engine = loadWebRtcEngine(agentDir);
          if (engine && engine.RTCIceCandidate) {
            peer.pc.addIceCandidate(new engine.RTCIceCandidate({
              candidate: msg.candidate,
              sdpMid: msg.sdpMid || '0',
              sdpMLineIndex: 0,
            })).catch(() => {});
          }
        } catch (e) {}
      }
      break;
    }

    case 'webrtc-close': {
      if (msg.viewerId) closeWebRtcPeer(msg.viewerId);
      break;
    }

    case 'ws-video-mode': {
      const { deviceId, serial, wsVideoNeeded } = msg;
      const targetSerial = serial || (deviceId ? deviceIdToSerial.get(deviceId) : null) || (deviceId ? registeredDevices.get(deviceId) : null) || '';
      if (targetSerial) {
        if (wsVideoNeeded) {
          wsVideoPausedSerials.delete(targetSerial);
        } else {
          wsVideoPausedSerials.add(targetSerial);
        }
      }
      break;
    }

    case 'ping': {
      lastActivityTime = Date.now();
      if (ws && ws.readyState === 1) {
        try { ws.send(JSON.stringify({ type: 'pong' })); } catch (e) {}
      }
      break;
    }

    case 'pong': {
      lastActivityTime = Date.now();
      break;
    }

    case 'control-input': {
      const { deviceId, action, data } = msg;
      const serial = msg.serial || (deviceId ? deviceIdToSerial.get(deviceId) : null) || (deviceId ? registeredDevices.get(deviceId) : null) || '';
      if (serial) {
        await injectInput(serial, action, data);
      }
      break;
    }

    case 'inject-camera-photo': {
      const { deviceId, photoBase64, filename } = msg;
      const serial = msg.serial || (deviceId ? deviceIdToSerial.get(deviceId) : null) || (deviceId ? registeredDevices.get(deviceId) : null) || '';
      if (!serial || !photoBase64) break;
      try {
        const cleanBuffer = Buffer.from(photoBase64.replace(/^data:image\/\w+;base64,/, ''), 'base64');
        const safeFilename = filename || `IMG_${Date.now()}.jpg`;
        const tempLocalPath = path.join(os.tmpdir(), safeFilename);
        fs.writeFileSync(tempLocalPath, cleanBuffer);

        // Ensure DCIM/Camera directory exists on phone
        execFile(adbPath, ['-s', serial, 'shell', 'mkdir -p /sdcard/DCIM/Camera'], async () => {
          try {
            const remoteDest = `/sdcard/DCIM/Camera/${safeFilename}`;
            await execAdb(['-s', serial, 'push', tempLocalPath, remoteDest]);
            try { fs.unlinkSync(tempLocalPath); } catch (e) {}

            // Trigger Android Media Scanner so it appears immediately at the top of the photo gallery
            execFile(adbPath, ['-s', serial, 'shell', 'am', 'broadcast', '-a', 'android.intent.action.MEDIA_SCANNER_SCAN_FILE', '-d', `file://${remoteDest}`], () => {});

            console.log(`[CameraInject] 📸 Injected photo to ${serial} (/sdcard/DCIM/Camera/${safeFilename})`);

            const successPayload = {
              type: 'inject-camera-photo-success',
              deviceId,
              serial,
              filename: safeFilename
            };
            if (ws && ws.readyState === 1) {
              ws.send(JSON.stringify(successPayload));
            }
            sendJsonToDirectViewers(serial, successPayload);
          } catch (pushErr) {
            console.error(`[CameraInject] Failed pushing photo to ${serial}:`, pushErr.message);
            const errorPayload = {
              type: 'inject-camera-photo-error',
              deviceId,
              serial,
              error: pushErr.message
            };
            if (ws && ws.readyState === 1) {
              ws.send(JSON.stringify(errorPayload));
            }
            sendJsonToDirectViewers(serial, errorPayload);
          }
        });
      } catch (err) {
        console.error(`[CameraInject] Error processing photo for ${serial}:`, err.message);
      }
      break;
    }

let pcmAudioPlayer = null;
let pcmAudioIdleTimer = null;

function ensurePcmAudioPlayer() {
  if (pcmAudioPlayer && !pcmAudioPlayer.killed && pcmAudioPlayer.stdin && pcmAudioPlayer.stdin.writable) {
    return pcmAudioPlayer;
  }

  const pcmExeCandidates = [
    path.join(__dirname, 'resources', 'PcmAudioBridge.exe'),
    path.join(__dirname, '..', 'resources', 'PcmAudioBridge.exe'),
    path.join(process.cwd(), 'resources', 'PcmAudioBridge.exe'),
  ];

  let pcmExe = pcmExeCandidates.find(f => fs.existsSync(f));

  // Auto-compile fallback using native Windows .NET compiler if binary missing
  if (!pcmExe) {
    const csFile = path.join(__dirname, 'resources', 'PcmAudioBridge.cs');
    const targetExe = path.join(__dirname, 'resources', 'PcmAudioBridge.exe');
    const cscPath = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe';
    if (fs.existsSync(csFile) && fs.existsSync(cscPath)) {
      try {
        require('child_process').execSync(`"${cscPath}" /nologo /out:"${targetExe}" "${csFile}"`, { stdio: 'ignore' });
        if (fs.existsSync(targetExe)) pcmExe = targetExe;
      } catch (e) {}
    }
  }

  if (!pcmExe) {
    console.warn('[MicBridge] PcmAudioBridge.exe not found and cannot compile.');
    return null;
  }

  try {
    pcmAudioPlayer = spawn(pcmExe, ['16000'], { stdio: ['pipe', 'ignore', 'ignore'] });
    pcmAudioPlayer.on('error', (err) => {
      console.warn('[MicBridge] Audio player process error:', err.message);
      pcmAudioPlayer = null;
    });
    pcmAudioPlayer.on('exit', () => {
      pcmAudioPlayer = null;
    });
    return pcmAudioPlayer;
  } catch (err) {
    console.warn('[MicBridge] Failed starting audio player:', err.message);
    return null;
  }
}

function stopPcmAudioPlayer() {
  if (pcmAudioIdleTimer) {
    clearTimeout(pcmAudioIdleTimer);
    pcmAudioIdleTimer = null;
  }
  if (pcmAudioPlayer) {
    try {
      if (pcmAudioPlayer.stdin && pcmAudioPlayer.stdin.writable) {
        pcmAudioPlayer.stdin.end();
      }
      pcmAudioPlayer.kill();
    } catch (e) {}
    pcmAudioPlayer = null;
  }
}

    case 'mic-audio-stream': {
      if (msg.audioPcm16) {
        try {
          const pcmBuf = Buffer.from(msg.audioPcm16, 'base64');
          const player = ensurePcmAudioPlayer();
          if (player && player.stdin && player.stdin.writable) {
            player.stdin.write(pcmBuf);
            if (pcmAudioIdleTimer) clearTimeout(pcmAudioIdleTimer);
            pcmAudioIdleTimer = setTimeout(() => {
              stopPcmAudioPlayer();
            }, 3000);
          }
        } catch (err) {
          console.error('[MicBridge] Error playing audio chunk:', err.message);
        }
      }
      break;
    }

    case 'mic-audio-stop': {
      stopPcmAudioPlayer();
      break;
    }
  }
}

function startStream(deviceId, targetSerial) {
  const serial = targetSerial || (deviceId ? deviceIdToSerial.get(deviceId) : null) || (deviceId ? registeredDevices.get(deviceId) : null) || '';
  if (!serial) {
    console.warn(`[StreamBridge] Cannot start stream for ${deviceId}: no serial mapped.`);
    return;
  }

  ensureDeviceAwake(serial);
  startStealthMaintenance(serial);
  serialToActiveDeviceId.set(serial, deviceId);
  if (!serialToDeviceIds.has(serial)) {
    serialToDeviceIds.set(serial, new Set());
  }
  serialToDeviceIds.get(serial).add(deviceId);

  const deviceIdBuf = Buffer.from(deviceId, 'utf8');

  // If capture pipeline is already running for this physical device serial, stream is already warm (no RESET_VIDEO teardown!)
  if (activeStreams.has(serial)) {
    const cached = cachedKeyframes.get(serial);
    if (cached && ws && ws.readyState === 1) {
      console.log(`[StreamBridge] ⚡ Instant warm switch: pushing keyframe for ${serial}`);
      ws.send(Buffer.concat([deviceIdBuf, cached]));
    } else {
      safeRequestKeyframe(serial);
    }
    return;
  }

  console.log(`[StreamBridge] 🚀 Launching pure 60 FPS hardware scrcpy stream for ${deviceId} (${serial})...`);

  let active = true;
  let scrcpyProc = null;    // Video + Control process (always stable)
  let audioProc = null;     // Audio-only process (independent, crash-safe)
  let server = null;
  let audioServer = null;
  let videoSock = null;
  let audioSock = null;
  let controlSock = null;
  let framesSent = 0;
  let lastStatsTime = Date.now();
  let cachedConfig = null;

  // Dedicated conflict-free ports and abstract socket names
  const ports = getDevicePorts(serial);
  const scid = ports.scid;
  const audioScid = ports.audioScid;

  // Pure randomized hidden dotfile per-device (impossible for any survey app or anti-fraud SDK to blacklist)
  const stealthJar = getDeviceStealthJar(serial);
  const remoteJarPath = `/data/local/tmp/${stealthJar}`;

  const streamObj = {
    stop: () => {
      active = false;
      activeStreams.delete(serial);
      if (controlSock) {
        try { controlSock.destroy(); } catch (e) {}
        controlSock = null;
        controlSockets.delete(serial);
        controlSockets.delete(deviceId);
      }
      if (videoSock) { try { videoSock.destroy(); } catch (e) {} videoSock = null; }
      if (audioSock) { try { audioSock.destroy(); } catch (e) {} audioSock = null; }
      if (server) { try { server.close(); } catch (e) {} server = null; }
      if (audioServer) { try { audioServer.close(); } catch (e) {} audioServer = null; }
      if (scrcpyProc) { try { scrcpyProc.kill(); } catch (e) {} scrcpyProc = null; }
      if (audioProc) { try { audioProc.kill(); } catch (e) {} audioProc = null; }
      if (scid) {
        execFile(adbPath, ['-s', serial, 'reverse', '--remove', `localabstract:scrcpy_${scid}`], () => {});
      }
      if (audioScid) {
        execFile(adbPath, ['-s', serial, 'reverse', '--remove', `localabstract:scrcpy_${audioScid}`], () => {});
      }
      // Purge random binary on stream teardown and clear push cache so next start always re-pushes cleanly
      pushedStealthJars.delete(serial);
      stopStealthMaintenance(serial);
      execFile(adbPath, ['-s', serial, 'shell', `rm -f ${remoteJarPath} 2>/dev/null || true`], () => {});
    },
    ensureAudio: () => {
      if (active && hasAudioDemand(serial) && !audioProc) {
        startAudioPipeline();
      }
    },
    stopAudio: () => {
      if (audioProc) { try { audioProc.kill(); } catch (e) {} audioProc = null; }
      if (audioSock) { try { audioSock.destroy(); } catch (e) {} audioSock = null; }
      if (audioServer) { try { audioServer.close(); } catch (e) {} audioServer = null; }
      if (audioScid) {
        execFile(adbPath, ['-s', serial, 'reverse', '--remove', `localabstract:scrcpy_${audioScid}`], () => {});
      }
    },
    serial,
  };
  activeStreams.set(serial, streamObj);

  // ─── Shared helpers (defined before async IIFE so both pipelines can use them) ───
  const AUD_PREFIX = Buffer.from('AUD:');
  let cachedTargetDevId = '';
  let targetDevIdBuf = Buffer.alloc(0);
  function getTargetDevIdBuf(devId) {
    if (devId !== cachedTargetDevId) {
      cachedTargetDevId = devId;
      targetDevIdBuf = Buffer.from(devId, 'utf8');
    }
    return targetDevIdBuf;
  }

  // ─── Video socket handler ───────────────────────────────────────────────────────
  function setupVideoSocket(sock) {
    let buf = Buffer.alloc(0);
    let parsedHeader = false;

    sock.on('data', (chunk) => {
      if (!active) return;
      buf = buf.length === 0 ? chunk : Buffer.concat([buf, chunk]);

      if (!parsedHeader && buf.length >= 76) {
        const deviceName = buf.subarray(0, 64).toString('utf8').replace(/\0/g, '');
        const codec = buf.subarray(64, 68).toString('utf8');
        const width = buf.readUInt32BE(68);
        const height = buf.readUInt32BE(72);
        deviceDimensions.set(serial, { width, height });
        if (deviceId) deviceDimensions.set(deviceId, { width, height });
        console.log(`[StreamBridge] 📱 Scrcpy Video Ready: ${deviceName} [${width}x${height}, ${codec}]`);
        buf = buf.subarray(76);
        parsedHeader = true;

        if (ws && ws.readyState === 1) {
          const targetDevId = serialToActiveDeviceId.get(serial) || deviceId;
          try {
            ws.send(JSON.stringify({ type: 'device-dimensions', deviceId: targetDevId, serial, width, height }));
          } catch (e) {}
        }
        sendDimensionsToDirectViewers(serial, serialToActiveDeviceId.get(serial) || deviceId, width, height);
      }

      if (parsedHeader) {
        while (buf.length >= 12) {
          const rawHeader = buf.readBigUInt64BE(0);
          const size = buf.readUInt32BE(8);
          if (buf.length < 12 + size) break;

          const isConfig = (rawHeader & 0x8000000000000000n) !== 0n;
          const isKeyframe = (rawHeader & 0x4000000000000000n) !== 0n;
          const packetData = buf.subarray(12, 12 + size);
          buf = buf.subarray(12 + size);

          if (isConfig) {
            cachedConfig = packetData;
            const spsDims = parseH264SPS(packetData);
            if (spsDims && spsDims.width > 0 && spsDims.height > 0) {
              const prev = deviceDimensions.get(serial);
              if (!prev || prev.width !== spsDims.width || prev.height !== spsDims.height) {
                console.log(`[StreamBridge] 🔄 Resolution auto-detected: ${spsDims.width}x${spsDims.height} for ${serial}`);
                deviceDimensions.set(serial, spsDims);
                if (deviceId) deviceDimensions.set(deviceId, spsDims);
                if (ws && ws.readyState === 1) {
                  const targetDevId = serialToActiveDeviceId.get(serial) || deviceId;
                  try {
                    ws.send(JSON.stringify({ type: 'device-dimensions', deviceId: targetDevId, serial, width: spsDims.width, height: spsDims.height }));
                  } catch (e) {}
                }
                sendDimensionsToDirectViewers(serial, serialToActiveDeviceId.get(serial) || deviceId, spsDims.width, spsDims.height);
              }
            }
          } else if (isKeyframe) {
            const fullKeyframe = cachedConfig ? Buffer.concat([cachedConfig, packetData]) : packetData;
            const kfTs = Date.now();
            cachedKeyframes.set(serial, fullKeyframe);
            cachedKeyframeTs.set(serial, kfTs);
            if (deviceId) {
              cachedKeyframes.set(deviceId, fullKeyframe);
              cachedKeyframeTs.set(deviceId, kfTs);
            }
            wsAwaitingKeyframe.delete(serial);
            const sentUdp = sendVideoToWebRtcPeers(serial, fullKeyframe, true);
            if (sentUdp) framesSent++;
          } else {
            const sentUdp = sendVideoToWebRtcPeers(serial, packetData, false);
            if (sentUdp) framesSent++;
          }

          const now = Date.now();
          if (now - lastStatsTime >= 3000) {
            const fps = Math.round((framesSent * 1000) / (now - lastStatsTime));
            console.log(`[Stream] ⚡ scrcpy hardware stream: ~${fps} FPS | ${serial}`);
            framesSent = 0;
            lastStatsTime = now;
          }
        }
      }
    });

    sock.on('error', () => {});
    sock.on('close', () => {
      if (active) setTimeout(() => startStream(deviceId, serial), 1000);
    });
  }

  // ─── Audio socket handler ───────────────────────────────────────────────────────
  function setupAudioSocket(sock) {
    let buf = Buffer.alloc(0);
    let parsedAudioHeader = false;
    let audioBatch = Buffer.alloc(0);
    let lastAudioFlush = Date.now();

    function flushAudio() {
      // Always emit 4-byte aligned stereo Int16 PCM frames so L/R channels NEVER misalign into static/scratchiness
      const alignedLen = audioBatch.length & ~3;
      if (alignedLen === 0) return;
      const sendChunk = alignedLen === audioBatch.length ? audioBatch : audioBatch.subarray(0, alignedLen);
      const remainder = alignedLen === audioBatch.length ? Buffer.alloc(0) : audioBatch.subarray(alignedLen);
      sendAudioToWebRtcPeers(serial, sendChunk);
      audioBatch = remainder;
      lastAudioFlush = Date.now();
    }

    sock.on('data', (chunk) => {
      if (!active) return;
      try {
        buf = buf.length === 0 ? chunk : Buffer.concat([buf, chunk]);

        // With send_dummy_byte=false & send_device_meta=false, scrcpy sends a clean 4-byte codec ID
        // (with optional 0x00 dummy-byte tolerance for backward compatibility)
        if (!parsedAudioHeader) {
          let offset = 0;
          if (buf.length > 0 && buf[0] === 0x00) offset = 1;
          if (buf.length < offset + 4) return;
          const codec = buf.subarray(offset, offset + 4).toString('latin1').replace(/\0/g, '').trim();
          console.log(`[StreamBridge] 🔊 Audio-only scrcpy ready [codec: ${codec || 'raw'}] for ${serial}`);
          buf = buf.subarray(offset + 4);
          parsedAudioHeader = true;
        }

        if (parsedAudioHeader) {
          while (buf.length >= 12) {
            const rawHeader = buf.readBigUInt64BE(0);
            const isConfig = (rawHeader & 0x8000000000000000n) !== 0n;
            const size = buf.readUInt32BE(8);
            if (size === 0) {
              buf = buf.subarray(12);
              continue;
            }
            if (size > 512 * 1024) {
              // Framing desync guard: advance 1 byte instead of stalling forever
              buf = buf.subarray(1);
              continue;
            }
            if (buf.length < 12 + size) break;

            const audioData = buf.subarray(12, 12 + size);
            buf = buf.subarray(12 + size);

            if (isConfig || audioData.length === 0) continue;

            audioBatch = audioBatch.length === 0 ? audioData : Buffer.concat([audioBatch, audioData]);
            const now = Date.now();
            // Batch ~40ms stereo PCM frames (7680 bytes @ 48kHz stereo Int16) for smooth, jitter-resistant playback
            if (audioBatch.length >= 7680 || now - lastAudioFlush >= 40) {
              flushAudio();
            }
          }
        }
      } catch (audioErr) {
        console.warn('[Audio parser warning]', audioErr.message);
      }
    });

    sock.on('error', (err) => console.warn(`[Audio] socket error for ${serial}:`, err.message));
    sock.on('close', () => {
      audioSock = null;
      console.log(`[Audio] socket closed for ${serial}`);
    });
  }

  // ─── PIPELINE 1: Video + Control (always rock-solid, audio=false) ───────────────
  (async () => {
    try {
      // Push scrcpy-server once per device session (skips redundant 400ms adb push on fast restarts)
      if (scrcpyServerJarPath && !pushedStealthJars.has(serial)) {
        await execAdb(['-s', serial, 'push', scrcpyServerJarPath, remoteJarPath]);
        pushedStealthJars.add(serial);
      }

      // Dedicated per-device port and ADB reverse tunnel
      try {
        await execAdb(['-s', serial, 'reverse', '--remove', `localabstract:scrcpy_${scid}`]);
      } catch (e) {}

      server = net.createServer();
      await new Promise((resolve) => {
        server.listen(ports.videoPort, '127.0.0.1', () => resolve());
        server.once('error', (err) => {
          console.warn(`[StreamBridge] Video port ${ports.videoPort} busy for ${serial}, using fallback:`, err.message);
          server.listen(0, '127.0.0.1', () => resolve());
        });
      });
      const boundVideoPort = server.address().port;
      await execAdb(['-s', serial, 'reverse', `localabstract:scrcpy_${scid}`, `tcp:${boundVideoPort}`]);

      // Accept exactly 2 sockets: Video → Control
      server.on('connection', (sock) => {
        if (!active) { sock.destroy(); return; }
        try { sock.setNoDelay(true); } catch (e) {}
        sock.on('error', (err) => console.warn(`[Video/Control] Socket error on ${serial}:`, err.message));

        if (!videoSock) {
          videoSock = sock;
          setupVideoSocket(sock);
        } else if (!controlSock) {
          controlSock = sock;
          controlSockets.set(serial, sock);
          if (deviceId) controlSockets.set(deviceId, sock);
          sock.on('close', () => {
            if (controlSockets.get(serial) === sock) controlSockets.delete(serial);
            if (deviceId && controlSockets.get(deviceId) === sock) controlSockets.delete(deviceId);
          });
          console.log(`[StreamBridge] 🎮 Control channel active for ${serial} (Device ID: ${deviceId})`);
        }
      });

      server.on('error', (err) => console.error(`[StreamBridge] Video server error for ${serial}:`, err.message));

      // Keep cmdline well under 256 bytes (Samsung Android 11 OMX crashes with SIGABRT if /proc/self/cmdline > 256B)
      const qp = getQualityProfile(serial);
      const scrcpyArgs = [
        '-s', serial, 'shell',
        `CLASSPATH=${remoteJarPath}`,
        'app_process', '/', 'com.genymobile.scrcpy.Server',
        '3.3.4',
        `scid=${scid}`,
        'cleanup=false',
        'audio=false',
        `max_size=${qp.maxSize}`,
        `max_fps=${qp.maxFps}`,
        `video_bit_rate=${qp.bitRate}`,
      ];
      if (!compactScrcpySerials.has(serial)) {
        // Balanced low-latency cadence: i-frame-interval=2 prevents 1s bitrate spikes while guaranteeing fast <=2s keyframe recovery; 100ms repeat flushes fade frames
        scrcpyArgs.push('video_codec_options=i-frame-interval=2,repeat-previous-frame-after:long=100000');
      }
      scrcpyProc = spawn(adbPath, scrcpyArgs);

      let sawStackCorruption = false;
      let sawCodecConfigError = false;
      scrcpyProc.stdout.on('data', (d) => {
        const text = d.toString().trim();
        if (text.includes('Device:') || text.includes('ERROR') || text.includes('WARN')) {
          console.log('[scrcpy-video]', text);
        }
      });
      scrcpyProc.stderr.on('data', (d) => {
        const text = d.toString().trim();
        if (text) {
          if (text.includes('stack corruption')) sawStackCorruption = true;
          if (text.includes('IllegalArgumentException') || text.includes('MediaCodec.configure')) sawCodecConfigError = true;
          console.warn('[scrcpy-video err]', text);
        }
      });
      scrcpyProc.on('error', (err) => console.error(`[StreamBridge] Video scrcpy error for ${serial}:`, err.message));
      scrcpyProc.on('exit', (code) => {
        if (code === 134 || sawStackCorruption || sawCodecConfigError) {
          compactScrcpySerials.add(serial);
          console.warn(`[StreamBridge] Switching ${serial} to safe universal scrcpy args (MediaCodec/OMX guard).`);
        }
        console.warn(`[StreamBridge] Video scrcpy exited for ${serial} (code: ${code}). Stopping cleanly and restarting in 1.5s...`);
        if (active) {
          try { streamObj.stop(); } catch (e) {}
          setTimeout(() => startStream(deviceId, serial), 1500);
        }
      });

      // ─── PIPELINE 2: Live Audio (starts whenever any Host-Direct or Cloud viewer has audio enabled) ─
      if (hasAudioDemand(serial)) {
        setTimeout(() => {
          if (active && hasAudioDemand(serial) && !audioProc) startAudioPipeline();
        }, 400);
      }

    } catch (err) {
      console.error(`[StreamBridge] Video pipeline error for ${serial}:`, err.message);
      try { streamObj.stop(); } catch (e) {}
      if (active) setTimeout(() => startStream(deviceId, serial), 2000);
    }
  })();

  // ─── Audio pipeline — runs entirely independently of video ─────────────────────
  // If audio fails or crashes, video+control keep running without interruption.
  function startAudioPipeline() {
    if (!active) return;

    // Clean up any previous audio process/server
    if (audioProc) { try { audioProc.kill(); } catch (e) {} audioProc = null; }
    if (audioServer) { try { audioServer.close(); } catch (e) {} audioServer = null; }
    if (audioSock) { try { audioSock.destroy(); } catch (e) {} audioSock = null; }
    if (audioScid) {
      execFile(adbPath, ['-s', serial, 'reverse', '--remove', `localabstract:scrcpy_${audioScid}`], () => {});
    }

    (async () => {
      try {
        try {
          await execAdb(['-s', serial, 'reverse', '--remove', `localabstract:scrcpy_${audioScid}`]);
        } catch (e) {}

        audioServer = net.createServer();
        await new Promise((resolve) => {
          audioServer.listen(ports.audioPort, '127.0.0.1', () => resolve());
          audioServer.once('error', (err) => {
            console.warn(`[Audio] Audio port ${ports.audioPort} busy for ${serial}, using fallback:`, err.message);
            audioServer.listen(0, '127.0.0.1', () => resolve());
          });
        });
        const boundAudioPort = audioServer.address().port;
        await execAdb(['-s', serial, 'reverse', `localabstract:scrcpy_${audioScid}`, `tcp:${boundAudioPort}`]);

        console.log(`[StreamBridge] 🎵 Starting audio-only scrcpy pipeline for ${serial}...`);

        // Accept exactly 1 socket: Audio only (video=false → no video socket, control=false → no control socket)
        audioServer.on('connection', (sock) => {
          if (!active) { sock.destroy(); return; }
          try { sock.setNoDelay(true); } catch (e) {}
          if (!audioSock) {
            audioSock = sock;
            setupAudioSocket(sock);
          } else {
            sock.destroy(); // unexpected extra connection
          }
        });

        audioServer.on('error', (err) => {
          console.warn(`[Audio] Server error for ${serial}:`, err.message);
        });

        // audio-only scrcpy: explicit framing flags prevent 68-byte header mismatch & silent framing stalls across Android 11-15
        audioProc = spawn(adbPath, [
          '-s', serial, 'shell',
          `CLASSPATH=${remoteJarPath}`,
          'app_process', '/', 'com.genymobile.scrcpy.Server',
          '3.3.4',
          `scid=${audioScid}`,
          'log_level=warn',
          'cleanup=false',
          'video=false',
          'audio=true',
          'audio_codec=raw',
          'send_dummy_byte=false',
          'send_device_meta=false',
          'send_codec_meta=true',
          'send_frame_meta=true',
          'control=false',
        ]);

        audioProc.stdout.on('data', (d) => {
          const text = d.toString().trim();
          if (text.includes('ERROR')) console.warn('[scrcpy-audio]', text);
        });
        audioProc.stderr.on('data', (d) => {
          const text = d.toString().trim();
          if (text && !text.includes('INFO')) console.warn('[scrcpy-audio err]', text);
        });
        audioProc.on('error', (err) => {
          console.warn(`[Audio] scrcpy-audio error for ${serial}:`, err.message);
        });
        audioProc.on('exit', (code) => {
          audioProc = null;
          audioSock = null;
          if (active && hasAudioDemand(serial)) {
            // Audio crashed while viewer active → retry after 5s without touching video
            console.warn(`[Audio] scrcpy-audio exited (code: ${code}) for ${serial}. Retrying audio in 5s...`);
            setTimeout(() => startAudioPipeline(), 5000);
          }
        });

      } catch (audioErr) {
        // Audio pipeline failed to start → retry quietly, video is unaffected
        console.warn(`[Audio] Pipeline start failed for ${serial}: ${audioErr.message}. Retrying in 8s...`);
        if (active && hasAudioDemand(serial)) setTimeout(() => startAudioPipeline(), 8000);
      }
    })();
  }
}

function stopStream(deviceId) {
  const serial = deviceIdToSerial.get(deviceId);
  if (serial) {
    const stream = activeStreams.get(serial);
    if (stream) {
      if (stream.stop) stream.stop();
      activeStreams.delete(serial);
      console.log(`[StreamBridge] Stopped stream for device: ${deviceId} (${serial})`);
    }
  }
}

function stopAllStreams() {
  for (const serial of activeStreams.keys()) {
    const stream = activeStreams.get(serial);
    if (stream && stream.stop) stream.stop();
  }
  activeStreams.clear();
}

// Device discovery & Cloud Sync
let loggedNoDevices = false;
let knownSerials = new Set();
const deviceMetaCache = new Map(); // serial -> { model, manufacturer, androidVersion, screenWidth, screenHeight }

async function getCachedDeviceMeta(serial) {
  const cached = deviceMetaCache.get(serial);
  if (cached) return cached;

  let model = 'Android Phone';
  let manufacturer = 'Generic';
  let androidVersion = '14';
  let screenWidth = 720;
  let screenHeight = 1600;

  try {
    const [props, sizeOut] = await Promise.all([
      execAdb(['-s', serial, 'shell', 'getprop'], 5000).catch(() => ''),
      execAdb(['-s', serial, 'shell', 'wm', 'size'], 3000).catch(() => ''),
    ]);
    const mModel = props.match(/\[ro\.product\.model\]:\s*\[(.*?)\]/);
    if (mModel) model = mModel[1];
    const mMfg = props.match(/\[ro\.product\.manufacturer\]:\s*\[(.*?)\]/);
    if (mMfg) manufacturer = mMfg[1];
    const mVer = props.match(/\[ro\.build\.version\.release\]:\s*\[(.*?)\]/);
    if (mVer) androidVersion = mVer[1];
    const mSize = sizeOut.match(/Physical size:\s*(\d+)x(\d+)/) || sizeOut.match(/size:\s*(\d+)x(\d+)/);
    if (mSize) {
      screenWidth = parseInt(mSize[1], 10);
      screenHeight = parseInt(mSize[2], 10);
    }
  } catch (e) {}

  const meta = { model, manufacturer, androidVersion, screenWidth, screenHeight };
  deviceMetaCache.set(serial, meta);
  return meta;
}

async function discoverAndSync() {
  try {
    const raw = await execAdb(['devices', '-l']);
    const lines = raw.split('\n');
    const attachedSerials = [];

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('List of devices') || trimmed.startsWith('*') || trimmed.startsWith('daemon')) continue;

      const parts = trimmed.split(/\s+/);
      if (parts.length < 2) continue;
      if (parts[1] !== 'device') continue;
      attachedSerials.push(parts[0]);
    }

    const attachedSet = new Set(attachedSerials);
    for (const cachedSerial of Array.from(deviceMetaCache.keys())) {
      if (!attachedSet.has(cachedSerial)) {
        deviceMetaCache.delete(cachedSerial);
        awakeInitializedAt.delete(cachedSerial);
      }
    }

    const devices = await Promise.all(
      attachedSerials.map(async (serial) => {
        const meta = await getCachedDeviceMeta(serial);
        return {
          adbSerial: serial,
          deviceName: `${meta.manufacturer} ${meta.model}`.trim(),
          model: meta.model,
          manufacturer: meta.manufacturer,
          androidVersion: meta.androidVersion,
          screenWidth: meta.screenWidth,
          screenHeight: meta.screenHeight,
          connectionType: serial.includes(':') ? 'wifi' : 'usb',
          status: 'online',
        };
      })
    );

    if (devices.length === 0) {
      if (!loggedNoDevices) {
        console.log('[Device] ⚠️ No Android devices detected. Connect a phone via USB with USB Debugging enabled.');
        loggedNoDevices = true;
      }
      return;
    }

    loggedNoDevices = false;

    // Log newly detected devices and apply standard device settings on attach
    for (const d of devices) {
      if (!knownSerials.has(d.adbSerial)) {
        console.log(`[Device] 📱 Discovered: ${d.deviceName} (${d.adbSerial}) [${d.screenWidth}x${d.screenHeight}]`);
        knownSerials.add(d.adbSerial);
        ensureDeviceAwake(d.adbSerial);
      }
    }

    if (config.agentId) {
      const resp = await fetch(`${config.backendUrl}/api/devices/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agentId: config.agentId,
          organizationId: config.organizationId,
          devices,
        }),
      });

      if (resp.ok) {
        const data = await resp.json();
        if (Array.isArray(data.devices)) {
          for (const d of data.devices) {
            const devId = d.id;
            const ser = d.adb_serial || d.adbSerial;
            const isNew = !registeredDevices.has(devId);
            if (isNew) {
              console.log(`[Device] ☁️ Synced with Cloud Fleet: ${d.device_name} (ID: ${devId})`);
              // Clear stale ID mappings for this serial
              for (const [oldId, oldSer] of registeredDevices.entries()) {
                if (oldSer === ser && oldId !== devId) {
                  registeredDevices.delete(oldId);
                  deviceIdToSerial.delete(oldId);
                }
              }
              registeredDevices.set(devId, ser);
              deviceIdToSerial.set(devId, ser);
              serialToActiveDeviceId.set(ser, devId);
              if (!serialToDeviceIds.has(ser)) {
                serialToDeviceIds.set(ser, new Set());
              }
              serialToDeviceIds.get(ser).add(devId);

              if (ws && ws.readyState === 1) {
                ws.send(JSON.stringify({
                  type: 'agent-register-device',
                  deviceId: devId,
                  serial: ser,
                }));
              }
            } else {
              registeredDevices.set(devId, ser);
              deviceIdToSerial.set(devId, ser);
              if (!serialToActiveDeviceId.has(ser)) {
                serialToActiveDeviceId.set(ser, devId);
              }
            }

            // Initiate or map screen stream for this device serial only if not yet active
            if (!activeStreams.has(ser)) {
              console.log(`[StreamBridge] 🚀 Auto-starting video stream for ${d.device_name} (${ser})...`);
              startStream(devId, ser);
            }
          }
        }
      } else if (resp.status === 403) {
        console.error('[Agent] ⛔ This Windows Agent has been REVOKED. Stopping all device streams and exiting...');
        for (const s of activeStreams.values()) { try { s.stop(); } catch (e) {} }
        try { if (ws) ws.close(); } catch (e) {}
        try { lockServer.close(); } catch (e) {}
        process.exit(0);
      } else {
        console.warn(`[Sync] Sync warning: HTTP ${resp.status}`);
      }
    }
  } catch (err) {
    // Keep loop resilient
  }
}

// ─── HOST-DIRECT STREAMING SERVER + CLOUDFLARE QUICK TUNNEL ─────────────────────
// Offloads 100% of video, audio, and touch traffic directly onto the Host PC via
// Cloudflare's edge network so Contabo handles only Auth, Quotas, and Signaling!
const DIRECT_STREAM_PORT = 47160;
const DIRECT_AUD_PREFIX = Buffer.from('AUD:');
const TUNNEL_URL_REGEX = /https:\/\/(?!api\.)[a-zA-Z0-9-]+\.trycloudflare\.com/;
let directHttpServer = null;
let directWss = null;
let cloudflaredProc = null;
let directStreamUrl = '';
let directStreamKey = '';
const directViewers = new Map();       // serial -> Set<WebSocket> (video+control)
const directCtrlViewers = new Map();   // serial -> Set<WebSocket> (ctrl-only)
const directAudioEnabled = new Map();  // serial -> Set<WebSocket>

function hasAnyDirectViewers() {
  for (const set of directViewers.values()) {
    if (set && set.size > 0) return true;
  }
  return false;
}

function hasAudioDemand(serial) {
  for (const peer of webrtcPeers.values()) {
    if (peer.serial === serial && peer.videoOpen && peer.audioEnabled) return true;
  }
  const directSet = directAudioEnabled.get(serial);
  return (directSet && directSet.size > 0) || (streamingToCloud.has(serial) && audioEnabledSerials.has(serial));
}

function sendVideoToDirectViewers(serial, payload, isKeyframe) {
  const viewers = directViewers.get(serial);
  if (!viewers || viewers.size === 0) return false;
  let sent = false;
  for (const v of viewers) {
    if (v.readyState !== 1) continue;
    if (isKeyframe) {
      v._awaitingKeyframe = false;
      if (v.bufferedAmount <= 512 * 1024) {
        try { v.send(payload); sent = true; } catch (e) {}
      }
    } else {
      if (v._awaitingKeyframe) continue;
      if (v.bufferedAmount <= 256 * 1024) {
        try { v.send(payload); sent = true; } catch (e) {}
      } else {
        v._awaitingKeyframe = true;
      }
    }
  }
  return sent;
}

function sendAudioToDirectViewers(serial, pcmChunk) {
  const audioSet = directAudioEnabled.get(serial);
  if (!audioSet || audioSet.size === 0) return;
  const pkt = Buffer.concat([DIRECT_AUD_PREFIX, pcmChunk]);
  for (const v of audioSet) {
    if (v.readyState === 1 && v.bufferedAmount <= 256 * 1024) {
      try { v.send(pkt); } catch (e) {}
    }
  }
}

function sendDimensionsToDirectViewers(serial, deviceId, width, height) {
  const viewers = directViewers.get(serial);
  if (!viewers || viewers.size === 0) return;
  const msg = JSON.stringify({ type: 'device-dimensions', deviceId, serial, width, height });
  for (const v of viewers) {
    if (v.readyState === 1) {
      try { v.send(msg); } catch (e) {}
    }
  }
}

function sendJsonToDirectViewers(serial, obj) {
  const viewers = directViewers.get(serial);
  if (!viewers || viewers.size === 0) return;
  const msg = JSON.stringify(obj);
  for (const v of viewers) {
    if (v.readyState === 1) {
      try { v.send(msg); } catch (e) {}
    }
  }
}

function verifyDirectToken(token) {
  if (!token || !directStreamKey || typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  try {
    const expected = crypto.createHmac('sha256', directStreamKey).update(payloadB64).digest('base64url');
    const a = Buffer.from(sigB64);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!payload || !payload.e || payload.e < Math.floor(Date.now() / 1000)) return null;
    return {
      deviceId: payload.d || '',
      serial: payload.s || '',
      canControl: !!payload.c,
    };
  } catch (e) {
    return null;
  }
}

function removeDirectViewer(clientWs) {
  const serial = clientWs._serial;
  if (!serial) return;
  if (clientWs._isCtrl) {
    const cset = directCtrlViewers.get(serial);
    if (cset) {
      cset.delete(clientWs);
      if (cset.size === 0) directCtrlViewers.delete(serial);
    }
    return;
  }
  const vset = directViewers.get(serial);
  if (vset) {
    vset.delete(clientWs);
    if (vset.size === 0) directViewers.delete(serial);
  }
  const aset = directAudioEnabled.get(serial);
  if (aset) {
    aset.delete(clientWs);
    if (aset.size === 0) {
      directAudioEnabled.delete(serial);
      if (!audioEnabledSerials.has(serial)) {
        activeStreams.get(serial)?.stopAudio?.();
      }
    }
  }
}

function resolveCloudflaredPath() {
  const candidates = [
    path.join(agentDir, 'cloudflared.exe'),
    path.join(__dirname, 'cloudflared.exe'),
    path.join(process.cwd(), 'cloudflared.exe'),
    'C:\\Program Files\\cloudflared\\cloudflared.exe',
    'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe',
    'C:\\cloudflared\\cloudflared.exe',
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p) && fs.statSync(p).size > 1_000_000) return p;
    } catch (e) {}
  }
  return null;
}

async function ensureCloudflaredBinary() {
  const existing = resolveCloudflaredPath();
  if (existing) return existing;

  const targetPath = path.join(agentDir, 'cloudflared.exe');
  const tmpPath = `${targetPath}.tmp`;
  try {
    console.log('[DirectStream] ⬇️ Downloading cloudflared.exe for zero-hop Host-Direct Streaming...');
    const resp = await fetch('https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe');
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const arrayBuf = await resp.arrayBuffer();
    const buf = Buffer.from(arrayBuf);
    if (buf.length < 1_000_000) throw new Error('Downloaded cloudflared binary too small');
    fs.writeFileSync(tmpPath, buf);
    fs.renameSync(tmpPath, targetPath);
    console.log(`[DirectStream] ✅ cloudflared.exe ready (${Math.round(buf.length / (1024 * 1024))} MB)`);
    return targetPath;
  } catch (err) {
    try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch (e) {}
    console.warn('[DirectStream] ⚠️ Could not download cloudflared.exe (falling back to Contabo relay):', err.message);
    return null;
  }
}

async function startCloudflaredTunnel(port) {
  const binPath = await ensureCloudflaredBinary();
  if (!binPath) {
    setTimeout(() => startCloudflaredTunnel(port), 60_000);
    return;
  }

  try {
    if (cloudflaredProc) {
      try { cloudflaredProc.kill(); } catch (e) {}
      cloudflaredProc = null;
    }
    directStreamUrl = '';
    console.log(`[DirectStream] 🌐 Opening direct Cloudflare tunnel to 127.0.0.1:${port}...`);
    const proc = spawn(binPath, ['tunnel', '--url', `http://127.0.0.1:${port}`, '--no-autoupdate'], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    cloudflaredProc = proc;

    const handleLog = (chunk) => {
      const text = chunk.toString('utf8');
      const match = text.match(TUNNEL_URL_REGEX);
      if (match && match[0]) {
        const nextUrl = match[0].replace(/^https:/i, 'wss:');
        if (directStreamUrl !== nextUrl) {
          directStreamUrl = nextUrl;
          console.log(`[DirectStream] ⚡ Direct Host Tunnel LIVE: ${directStreamUrl} (0 video bytes through Contabo!)`);
          sendHeartbeat();
        }
      }
    };

    proc.stdout.on('data', handleLog);
    proc.stderr.on('data', handleLog);
    proc.on('error', (err) => {
      console.warn('[DirectStream] cloudflared process error:', err.message);
    });
    proc.on('exit', (code) => {
      if (cloudflaredProc === proc) {
        cloudflaredProc = null;
        directStreamUrl = '';
        console.warn(`[DirectStream] cloudflared exited (code ${code}). Restarting tunnel in 5s...`);
        setTimeout(() => startCloudflaredTunnel(port), 5000);
      }
    });
  } catch (err) {
    console.warn('[DirectStream] Failed to start cloudflared:', err.message);
    setTimeout(() => startCloudflaredTunnel(port), 15_000);
  }
}

function startDirectStreamServer() {
  if (!WsClient || !WsClient.WebSocketServer) {
    console.warn('[DirectStream] ⚠️ ws.WebSocketServer unavailable — using Contabo relay fallback.');
    return;
  }

  directHttpServer = http.createServer((req, res) => {
    if (req.url && req.url.startsWith('/health')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, directHost: true, viewers: directViewers.size }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('Vertext Host Direct Stream Engine');
  });

  directWss = new WsClient.WebSocketServer({
    server: directHttpServer,
    path: '/ws',
    perMessageDeflate: false,
    maxPayload: 16 * 1024 * 1024,
  });

  directWss.on('connection', (clientWs, req) => {
    try {
      const parsedUrl = new URL(req.url || '/ws', 'http://127.0.0.1');
      const token = parsedUrl.searchParams.get('token') || '';
      const qDeviceId = parsedUrl.searchParams.get('deviceId') || '';
      const qSerial = parsedUrl.searchParams.get('serial') || '';
      const channel = parsedUrl.searchParams.get('channel') || '';

      const verified = verifyDirectToken(token);
      if (!verified) {
        clientWs.close(4002, 'Invalid or expired direct stream token');
        return;
      }

      const deviceId = verified.deviceId || qDeviceId;
      const targetSerial =
        verified.serial ||
        qSerial ||
        (deviceId ? deviceIdToSerial.get(deviceId) : null) ||
        (deviceId ? registeredDevices.get(deviceId) : null) ||
        '';

      if (!targetSerial) {
        clientWs.close(4004, 'Device not connected to this host');
        return;
      }

      if (deviceId) {
        serialToActiveDeviceId.set(targetSerial, deviceId);
        deviceIdToSerial.set(deviceId, targetSerial);
      }

      clientWs._serial = targetSerial;
      clientWs._deviceId = deviceId;
      clientWs._canControl = verified.canControl;
      clientWs._isCtrl = channel === 'ctrl';
      clientWs._awaitingKeyframe = false;

      if (clientWs._isCtrl) {
        if (!directCtrlViewers.has(targetSerial)) directCtrlViewers.set(targetSerial, new Set());
        directCtrlViewers.get(targetSerial).add(clientWs);

        clientWs.on('message', (data, isBinary) => {
          if (isBinary || Buffer.isBuffer(data)) {
            const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
            if (buf.length === 12 && buf[0] === 0x54 && buf[1] === 0x43) {
              if (clientWs._canControl) {
                const actionByte = buf[2];
                const rawX = buf.readUInt16BE(4);
                const rawY = buf.readUInt16BE(6);
                const clientW = buf.readUInt16BE(8);
                const clientH = buf.readUInt16BE(10);
                handleFastBinaryTouch(targetSerial, actionByte, rawX, rawY, clientW, clientH);
              }
              return;
            }
          }
          try {
            const msg = JSON.parse(data.toString());
            if (msg.type === 'ping') {
              if (clientWs.readyState === 1) clientWs.send(JSON.stringify({ type: 'pong' }));
              return;
            }
            if (msg.type === 'control-input' && clientWs._canControl) {
              handleMessage({ ...msg, deviceId, serial: targetSerial });
            }
          } catch (e) {}
        });

        clientWs.on('close', () => removeDirectViewer(clientWs));
        clientWs.on('error', () => removeDirectViewer(clientWs));
        return;
      }

      // Primary Direct Video + Control + Audio WebSocket
      if (!directViewers.has(targetSerial)) directViewers.set(targetSerial, new Set());
      directViewers.get(targetSerial).add(clientWs);

      console.log(`[DirectStream] ⚡ Direct viewer connected for ${targetSerial} (active direct viewers: ${directViewers.get(targetSerial).size})`);

      try {
        clientWs.send(JSON.stringify({
          type: 'connection-established',
          deviceId,
          canControl: verified.canControl,
          directHost: true,
        }));
      } catch (e) {}

      const dims = deviceDimensions.get(targetSerial);
      if (dims && dims.width && dims.height) {
        try {
          clientWs.send(JSON.stringify({ type: 'device-dimensions', deviceId, serial: targetSerial, width: dims.width, height: dims.height }));
        } catch (e) {}
      }

      // Immediate warm keyframe (0ms first frame!)
      const cached = cachedKeyframes.get(targetSerial);
      if (cached && clientWs.readyState === 1) {
        try { clientWs.send(cached); } catch (e) {}
      }

      wakePhone(targetSerial);
      startStream(deviceId, targetSerial);
      if (!cached) {
        safeRequestKeyframe(targetSerial);
      }

      clientWs.on('message', (data, isBinary) => {
        if (isBinary || Buffer.isBuffer(data)) {
          const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
          if (buf.length === 12 && buf[0] === 0x54 && buf[1] === 0x43) {
            if (clientWs._canControl) {
              const actionByte = buf[2];
              const rawX = buf.readUInt16BE(4);
              const rawY = buf.readUInt16BE(6);
              const clientW = buf.readUInt16BE(8);
              const clientH = buf.readUInt16BE(10);
              handleFastBinaryTouch(targetSerial, actionByte, rawX, rawY, clientW, clientH);
            }
            return;
          }
        }

        try {
          const msg = JSON.parse(data.toString());
          if (msg.type === 'ping') {
            if (clientWs.readyState === 1) clientWs.send(JSON.stringify({ type: 'pong' }));
            return;
          }
          if (msg.type === 'request-stream' || msg.type === 'start-stream') {
            wakePhone(targetSerial);
            startStream(deviceId, targetSerial);
            if (!cachedKeyframes.get(targetSerial)) safeRequestKeyframe(targetSerial);
            return;
          }
          if (msg.type === 'request-keyframe' || msg.type === 'refresh-stream') {
            safeRequestKeyframe(targetSerial);
            if (!activeStreams.has(targetSerial)) startStream(deviceId, targetSerial);
            return;
          }
          if (msg.type === 'set-audio') {
            if (msg.enabled) {
              if (!directAudioEnabled.has(targetSerial)) directAudioEnabled.set(targetSerial, new Set());
              directAudioEnabled.get(targetSerial).add(clientWs);
              activeStreams.get(targetSerial)?.ensureAudio?.();
            } else {
              const aset = directAudioEnabled.get(targetSerial);
              if (aset) {
                aset.delete(clientWs);
                if (aset.size === 0) directAudioEnabled.delete(targetSerial);
              }
              if ((!directAudioEnabled.has(targetSerial)) && !audioEnabledSerials.has(targetSerial)) {
                activeStreams.get(targetSerial)?.stopAudio?.();
              }
            }
            return;
          }
          if (msg.type === 'set-quality') {
            handleMessage({ ...msg, deviceId, serial: targetSerial });
            return;
          }
          if (
            (msg.type === 'control-input' || msg.type === 'inject-camera-photo' || msg.type === 'mic-audio-stream' || msg.type === 'mic-audio-stop') &&
            clientWs._canControl
          ) {
            handleMessage({ ...msg, deviceId, serial: targetSerial });
          }
        } catch (e) {}
      });

      clientWs.on('close', () => removeDirectViewer(clientWs));
      clientWs.on('error', () => removeDirectViewer(clientWs));
    } catch (err) {
      try { clientWs.close(1011, 'Internal direct stream error'); } catch (e) {}
    }
  });

  const listenOnPort = (port) => {
    directHttpServer.once('error', (err) => {
      if (err.code === 'EADDRINUSE' && port !== 0) {
        listenOnPort(0);
      } else {
        console.warn('[DirectStream] Server listen warning:', err.message);
      }
    });
    directHttpServer.listen(port, '127.0.0.1', () => {
      const addr = directHttpServer.address();
      const boundPort = typeof addr === 'object' && addr ? addr.port : port;
      console.log(`[DirectStream] 🚀 Local Direct WebSocket Server listening on 127.0.0.1:${boundPort}`);
      startCloudflaredTunnel(boundPort);
    });
  };
  listenOnPort(DIRECT_STREAM_PORT);
}

// Periodic heartbeat with automatic multi-server failover
async function sendHeartbeat() {
  if (!config.agentId) return;
  try {
    const resp = await fetch(`${config.backendUrl}/api/agents/${config.agentId}/heartbeat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        organizationId: config.organizationId,
        directStreamUrl: directStreamUrl || undefined,
      }),
    });
    if (resp.status === 403) {
      console.error('[Agent] ⛔ Agent access revoked by administrator. Stopping streams and exiting...');
      for (const s of activeStreams.values()) { try { s.stop(); } catch (e) {} }
      try { if (ws) ws.close(); } catch (e) {}
      try { if (cloudflaredProc) cloudflaredProc.kill(); } catch (e) {}
      try { if (directHttpServer) directHttpServer.close(); } catch (e) {}
      try { lockServer.close(); } catch (e) {}
      process.exit(0);
    }
    if (resp.ok) {
      consecutiveHeartbeatFailures = 0;
      try {
        const hbData = await resp.json();
        if (hbData && hbData.directStreamKey && hbData.directStreamKey !== directStreamKey) {
          directStreamKey = hbData.directStreamKey;
        }
      } catch (e) {}
    } else if (resp.status >= 502) {
      consecutiveHeartbeatFailures++;
    }
  } catch (e) {
    consecutiveHeartbeatFailures++;
  }
  if (consecutiveHeartbeatFailures >= 3) {
    const switched = await failoverToHealthyBackend();
    if (switched) {
      try { if (ws) ws.close(); } catch (e) {}
      connectWebSocket();
    }
  }
}

// Auto-update runner from cloud controller when idle so bridges stay in sync automatically
async function checkAgentSelfUpdate() {
  if (streamingToCloud.size > 0 || hasAnyDirectViewers()) return; // Never interrupt an active viewer stream
  try {
    const crypto = require('crypto');
    const resp = await fetch(`${config.backendUrl}/api/enrollment/download-runner`);
    if (!resp.ok) return;
    const remoteText = await resp.text();
    if (!remoteText || remoteText.length < 5000 || !remoteText.includes('VERTEX SAAS')) return;
    const localText = fs.readFileSync(__filename, 'utf8');
    const remoteHash = crypto.createHash('sha256').update(remoteText).digest('hex');
    const localHash = crypto.createHash('sha256').update(localText).digest('hex');
    if (remoteHash !== localHash) {
      console.log('[Agent] 🔄 Newer agent bridge detected on cloud server. Updating and restarting...');
      const tmpFile = `${__filename}.tmp`;
      fs.writeFileSync(tmpFile, remoteText, 'utf8');
      fs.renameSync(tmpFile, __filename);
      if (process.env.VERTEX_AUTO_RESTART === '1') {
        for (const s of activeStreams.values()) { try { s.stop(); } catch (e) {} }
        try { if (ws) ws.close(); } catch (e) {}
        try { lockServer.close(); } catch (e) {}
        process.exit(42);
      } else {
        console.log('[Agent] ✅ Updated bridge saved on disk. Restart the agent window to activate.');
      }
    }
  } catch (e) {}
}

// Start agent
console.log('[Agent] Initializing background polling loops (Device discovery every 5s)...');
startDirectStreamServer();
connectWebSocket();
discoverAndSync();
sendHeartbeat();
setInterval(discoverAndSync, 5000);
setInterval(sendHeartbeat, 10000);
setTimeout(checkAgentSelfUpdate, 20000);
setInterval(checkAgentSelfUpdate, 15 * 60 * 1000);

console.log('===============================================================================');
console.log('       🟢 VERTEX SAAS AGENT IS OPERATIONAL & MONITORING LIVE ACTIVITY          ');
console.log('===============================================================================');
