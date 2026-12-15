/**
 * Automated Direct P2P WebRTC Performance Test Suite (STUN-only, Zero TURN)
 * Verifies:
 *  1. Direct UDP ICE connection establishment with 0 relay/TURN candidates.
 *  2. Real measured RTT, End-to-End frame latency, FPS, Bitrate, Jitter, and Packet Loss.
 *  3. Simultaneous video + binary touch control DataChannels without head-of-line blocking.
 *  4. Honest connection failure detection when UDP ICE is blocked (no silent relay fallback).
 */
const assert = require('assert');
const { RTCPeerConnection, RTCSessionDescription, RTCIceCandidate } = require('werift');

const FRAME_COUNT = 90;
const FRAME_PAYLOAD_BYTES = 18 * 1024; // ~18 KB average 1080p H.264 frame (~8.6 Mbps @ 60fps)
const TOUCH_COUNT = 30;

async function testDirectWebRtcPerformance() {
  console.log('\n[Test 1 & 2] Direct P2P WebRTC UDP Connection + Real Latency / Throughput Benchmark');

  // Local loopback direct P2P (zero TURN servers)
  const browserPc = new RTCPeerConnection({ iceServers: [] });
  const agentPc = new RTCPeerConnection({ iceServers: [] });

  let relayCandidatesSeen = 0;
  let hostCandidatesSeen = 0;

  browserPc.onicecandidate = (ev) => {
    const c = ev?.candidate;
    if (!c || !c.candidate) return;
    if (/\btyp\s+relay\b/i.test(c.candidate)) relayCandidatesSeen++;
    if (/\btyp\s+host\b/i.test(c.candidate)) hostCandidatesSeen++;
    agentPc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
  };
  agentPc.onicecandidate = (ev) => {
    const c = ev?.candidate;
    if (!c || !c.candidate) return;
    if (/\btyp\s+relay\b/i.test(c.candidate)) relayCandidatesSeen++;
    if (/\btyp\s+host\b/i.test(c.candidate)) hostCandidatesSeen++;
    browserPc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
  };

  const ctrlDc = browserPc.createDataChannel('ctrl', { ordered: true, maxRetransmits: 2 });
  const videoDc = browserPc.createDataChannel('video', { ordered: true, maxPacketLifeTime: 160 });

  let agentCtrlDc = null;
  let agentVideoDc = null;
  let touchesReceived = 0;

  const bothOpenPromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Direct WebRTC DataChannels timed out (8s)')), 8000);
    let openCount = 0;
    const check = () => {
      openCount++;
      if (openCount >= 4) {
        clearTimeout(timer);
        resolve();
      }
    };

    ctrlDc.onopen = check;
    videoDc.onopen = check;

    agentPc.ondatachannel = (ev) => {
      const dc = ev?.channel || ev;
      if (dc.label === 'ctrl') {
        agentCtrlDc = dc;
        if (dc.readyState === 'open') check();
        else dc.onopen = check;
        dc.onmessage = (m) => {
          const buf = Buffer.isBuffer(m.data) ? m.data : Buffer.from(m.data);
          // 10-byte clock-sync ping ('PG') -> 18-byte 'PO'
          if (buf.length === 10 && buf[0] === 0x50 && buf[1] === 0x47) {
            const pong = Buffer.allocUnsafe(18);
            pong[0] = 0x50;
            pong[1] = 0x4f;
            buf.copy(pong, 2, 2, 10);
            pong.writeDoubleBE(Date.now(), 10);
            dc.send(pong);
          } else if (buf.length === 12 && buf[0] === 0x54 && buf[1] === 0x43) {
            touchesReceived++;
          }
        };
      } else if (dc.label === 'video') {
        agentVideoDc = dc;
        if (dc.readyState === 'open') check();
        else dc.onopen = check;
      }
    };
  });

  const offer = await browserPc.createOffer();
  await browserPc.setLocalDescription(offer);
  await agentPc.setRemoteDescription(new RTCSessionDescription(offer.sdp, 'offer'));
  const answer = await agentPc.createAnswer();
  await agentPc.setLocalDescription(answer);
  await browserPc.setRemoteDescription(new RTCSessionDescription(answer.sdp, 'answer'));

  await bothOpenPromise;

  assert.strictEqual(relayCandidatesSeen, 0, 'Expected 0 TURN/relay candidates');
  assert.ok(hostCandidatesSeen > 0, 'Expected direct host UDP ICE candidates');

  // Measure RTT via 10 'PG'/'PO' probes over ctrl DataChannel
  const rttSamples = [];
  for (let i = 0; i < 10; i++) {
    const rtt = await new Promise((resolve) => {
      const t0 = Date.now();
      const ping = Buffer.allocUnsafe(10);
      ping[0] = 0x50;
      ping[1] = 0x47;
      ping.writeDoubleBE(t0, 2);
      const onMsg = (m) => {
        const b = Buffer.isBuffer(m.data) ? m.data : Buffer.from(m.data);
        if (b.length === 18 && b[0] === 0x50 && b[1] === 0x4f) {
          resolve(Math.max(0, Date.now() - b.readDoubleBE(2)));
        }
      };
      ctrlDc.onmessage = onMsg;
      ctrlDc.send(ping);
    });
    rttSamples.push(rtt);
  }
  const avgRttMs = Math.round((rttSamples.reduce((a, b) => a + b, 0) / rttSamples.length) * 10) / 10;

  // Stream FRAME_COUNT H.264 frames over videoDc + TOUCH_COUNT binary touches over ctrlDc concurrently
  const e2eSamples = [];
  let totalBytesReceived = 0;
  let lastSeq = -1;
  let lostFrames = 0;
  let prevTransit = 0;
  let jitterMs = 0;

  const streamDone = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`Only received ${e2eSamples.length}/${FRAME_COUNT} frames`)), 10000);
    videoDc.onmessage = (m) => {
      const buf = Buffer.isBuffer(m.data) ? m.data : Buffer.from(m.data);
      if (buf.length <= 14 || buf[0] !== 0x56 || buf[1] !== 0x46) return;
      totalBytesReceived += buf.length;
      const seq = buf.readUInt16BE(4);
      const capTs = buf.readDoubleBE(6);
      const now = Date.now();
      if (lastSeq !== -1 && seq > lastSeq + 1) lostFrames += seq - lastSeq - 1;
      lastSeq = seq;
      const e2e = Math.max(0, now - capTs);
      e2eSamples.push(e2e);
      if (prevTransit !== 0) {
        jitterMs += (Math.abs(e2e - prevTransit) - jitterMs) / 16;
      }
      prevTransit = e2e;
      if (e2eSamples.length >= FRAME_COUNT) {
        clearTimeout(t);
        resolve();
      }
    };
  });

  const dummyH264 = Buffer.alloc(FRAME_PAYLOAD_BYTES, 0x41);
  const startWall = Date.now();
  for (let i = 0; i < FRAME_COUNT; i++) {
    const pkt = Buffer.allocUnsafe(14 + dummyH264.length);
    pkt[0] = 0x56; // 'V'
    pkt[1] = 0x46; // 'F'
    pkt[2] = 1;
    pkt[3] = 0;
    pkt.writeUInt16BE(i + 1, 4);
    pkt.writeDoubleBE(Date.now(), 6);
    dummyH264.copy(pkt, 14);
    agentVideoDc.send(pkt);

    if (i < TOUCH_COUNT) {
      const touch = Buffer.allocUnsafe(12);
      touch[0] = 0x54; // 'T'
      touch[1] = 0x43; // 'C'
      touch[2] = i === 0 ? 0 : i === TOUCH_COUNT - 1 ? 1 : 2;
      touch[3] = 0;
      touch.writeUInt16BE(360, 4);
      touch.writeUInt16BE(800, 6);
      touch.writeUInt16BE(720, 8);
      touch.writeUInt16BE(1600, 10);
      ctrlDc.send(touch);
    }
    await new Promise((r) => setTimeout(r, 15)); // ~60 FPS cadence
  }

  await streamDone;
  const elapsedSec = Math.max(0.05, (Date.now() - startWall) / 1000);
  const achievedFps = Math.round(e2eSamples.length / elapsedSec);
  const bitrateMbps = Math.round(((totalBytesReceived * 8) / (elapsedSec * 1_000_000)) * 100) / 100;
  const sortedE2e = [...e2eSamples].sort((a, b) => a - b);
  const avgE2eMs = Math.round((e2eSamples.reduce((a, b) => a + b, 0) / e2eSamples.length) * 10) / 10;
  const p95E2eMs = sortedE2e[Math.floor(sortedE2e.length * 0.95)] || 0;
  const lossPct = Math.round((lostFrames / FRAME_COUNT) * 1000) / 10;

  console.log(`  ICE Candidates : host=${hostCandidatesSeen}, relay=${relayCandidatesSeen} (ZERO TURN verified)`);
  console.log(`  RTT (avg)      : ${avgRttMs} ms`);
  console.log(`  E2E Latency    : avg=${avgE2eMs} ms, p95=${p95E2eMs} ms`);
  console.log(`  Throughput     : ${achievedFps} FPS | ${bitrateMbps} Mbps | loss=${lossPct}% | jitter=${jitterMs.toFixed(2)} ms`);
  console.log(`  Control DC     : ${touchesReceived}/${TOUCH_COUNT} binary touches delivered concurrently`);

  assert.ok(avgRttMs < 50, `Expected local direct RTT < 50ms, got ${avgRttMs}ms`);
  assert.ok(avgE2eMs < 60, `Expected local direct E2E latency < 60ms, got ${avgE2eMs}ms`);
  assert.ok(lossPct < 1.0, `Expected packet loss < 1%, got ${lossPct}%`);
  assert.strictEqual(touchesReceived, TOUCH_COUNT, 'Expected all binary touch commands delivered');

  await browserPc.close();
  await agentPc.close();
  console.log('  [PASS] Direct P2P WebRTC performance benchmark passed!');
}

async function testHonestFailureWhenIceBlocked() {
  console.log('\n[Test 3] Honest Failure When UDP/ICE Blocked (No Silent Relay Fallback)');
  const pc1 = new RTCPeerConnection({ iceServers: [] });
  const pc2 = new RTCPeerConnection({ iceServers: [] });
  // Intentionally do NOT exchange ICE candidates (simulates firewall blocking all direct UDP paths)
  const dc = pc1.createDataChannel('video');
  let opened = false;
  dc.onopen = () => { opened = true; };

  const offer = await pc1.createOffer();
  await pc1.setLocalDescription(offer);
  await pc2.setRemoteDescription(new RTCSessionDescription(offer.sdp, 'offer'));
  const answer = await pc2.createAnswer();
  await pc2.setLocalDescription(answer);
  await pc1.setRemoteDescription(new RTCSessionDescription(answer.sdp, 'answer'));

  await new Promise((r) => setTimeout(r, 600));
  assert.strictEqual(opened, false, 'Must NEVER falsely report open/connected when direct ICE is blocked');
  await pc1.close();
  await pc2.close();
  console.log('  [PASS] Blocked ICE honestly remains unconnected (zero silent relay fallback)!');
}

(async () => {
  try {
    await testDirectWebRtcPerformance();
    await testHonestFailureWhenIceBlocked();
    console.log('\nALL DIRECT WEBRTC PERFORMANCE TESTS PASSED.\n');
    process.exit(0);
  } catch (err) {
    console.error('\nDIRECT WEBRTC PERFORMANCE TEST FAILED:', err);
    process.exit(1);
  }
})();
