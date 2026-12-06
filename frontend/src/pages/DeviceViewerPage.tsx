import React, { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import JMuxer from 'jmuxer';
import {
  Smartphone,
  RotateCw,
  RotateCcw,
  RefreshCw,
  ArrowLeft,
  Square,
  Circle,
  Menu,
  Maximize2,
  Minimize2,
  Sliders,
  Radio,
  Wifi,
  Power,
  PowerOff,
  Volume1,
  Volume2,
  VolumeX,
  Keyboard,
  Info,
  Layers,
  Home,
  ChevronLeft,
  ChevronRight,
  Lock,
  CreditCard,
  AlertTriangle,
  Phone,
  Camera,
  Mic,
  MicOff,
  Video,
  VideoOff,
  Upload,
  X,
  Check,
} from 'lucide-react';
import { ApiService } from '../services/api';
import { Device } from '../types';

export interface DeviceViewerPageProps {
  shareSessionToken?: string;
  shareDeviceId?: string;
  shareAllowControl?: boolean;
  shareDeviceName?: string;
  shareStreamWsUrl?: string;
  shareFallbackWsUrl?: string;
  shareDirectHost?: boolean;
}

// Single-pass Annex-B H.264 header parser (scans only NAL headers up to first VCL slice — 100x faster than scanning full frame payload!)
function parseH264PacketMeta(bytes: Uint8Array): { hasSps: boolean; spsCodec: string | null; hasIdr: boolean; hasVcl: boolean } {
  let hasSps = false;
  let spsCodec: string | null = null;
  let hasIdr = false;
  let hasVcl = false;
  const limit = Math.min(bytes.length - 3, 512);
  for (let i = 0; i < limit; i++) {
    if (bytes[i] === 0 && bytes[i + 1] === 0) {
      let start = -1;
      if (bytes[i + 2] === 1) start = i + 3;
      else if (i + 4 < bytes.length && bytes[i + 2] === 0 && bytes[i + 3] === 1) start = i + 4;
      if (start !== -1 && start < bytes.length) {
        const nalType = bytes[start] & 0x1f;
        if (nalType === 7) {
          hasSps = true;
          if (start + 3 < bytes.length) {
            const hex = (n: number) => n.toString(16).padStart(2, '0');
            spsCodec = `avc1.${hex(bytes[start + 1])}${hex(bytes[start + 2])}${hex(bytes[start + 3])}`;
          }
          i = start + 3;
        } else if (nalType === 5) {
          hasIdr = true;
          hasVcl = true;
          break;
        } else if (nalType >= 1 && nalType <= 4) {
          hasVcl = true;
          break;
        } else {
          i = start;
        }
      }
    }
  }
  return { hasSps, spsCodec, hasIdr, hasVcl };
}

// High-precision H.264 SPS parser to auto-detect live video stream resolution
function parseH264SPS(bytes: Uint8Array): { width: number; height: number } | null {
  if (!bytes || bytes.length < 5) return null;
  let spsData: Uint8Array | null = null;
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
    const rbsp: number[] = [];
    for (let i = 0; i < spsData.length; i++) {
      if (i + 2 < spsData.length && spsData[i] === 0 && spsData[i + 1] === 0 && spsData[i + 2] === 3) {
        rbsp.push(0);
        rbsp.push(0);
        i += 2;
      } else {
        rbsp.push(spsData[i]);
      }
    }
    const data = new Uint8Array(rbsp);
    let bitPos = 8; // skip 1-byte NAL header

    function readBits(num: number): number {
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

    function readUEG(): number {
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
  } catch (e) { }
  return null;
}

export const DeviceViewerPage: React.FC<DeviceViewerPageProps> = ({
  shareSessionToken,
  shareDeviceId,
  shareAllowControl,
  shareDeviceName,
  shareStreamWsUrl,
  shareFallbackWsUrl,
  shareDirectHost,
}) => {
  const isPublicShare = !!shareSessionToken && !!shareDeviceId;
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [device, setDevice] = useState<Device | null>(null);
  const [permissions, setPermissions] = useState<{ can_view: boolean; can_control: boolean } | null>(null);
  const [canControl, setCanControl] = useState(true);
  const [status, setStatus] = useState<'connecting' | 'connected' | 'offline' | 'error' | 'subscription-expired'>('connecting');
  const [errorMessage, setErrorMessage] = useState('');
  const [fps, setFps] = useState(60);
  const [latency, setLatency] = useState(24);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [quality, setQuality] = useState<'high' | 'medium' | 'low'>('medium');
  const [isMuted, setIsMuted] = useState(false);
  const isMutedRef = useRef(false);
  isMutedRef.current = isMuted;
  const userMutedManuallyRef = useRef(false);
  const [transportMode, setTransportMode] = useState<'direct' | 'udp' | 'ws'>('ws');
  const fallbackStreamWsUrlRef = useRef<string | null>(null);
  const activeStreamUrlRef = useRef<string>('');
  const [streamDimensions, setStreamDimensions] = useState<{ width: number; height: number } | null>(null);
  const activeStreamDimsRef = useRef<{ width: number; height: number } | null>(null);
  const [useOnScreenKb, setUseOnScreenKb] = useState<boolean>(() => {
    try {
      return localStorage.getItem('vtx_osk_mode') === '1';
    } catch {
      return false;
    }
  });
  const useOnScreenKbRef = useRef<boolean>(useOnScreenKb);
  useOnScreenKbRef.current = useOnScreenKb;
  const oskQueueRef = useRef<Promise<void>>(Promise.resolve());
  const [oskCalStep, setOskCalStep] = useState<'idle' | 'q' | 'enter'>('idle');
  const oskCalQRef = useRef<{ nx: number; ny: number } | null>(null);
  const oskCalKey = `vtx_osk_cal_${id || shareDeviceId || 'default'}`;
  const [oskCal, setOskCal] = useState<{ row1Y: number; rowStepY: number } | null>(() => {
    try {
      const raw = localStorage.getItem(`vtx_osk_cal_${id || shareDeviceId || 'default'}`);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const oskCalRef = useRef(oskCal);
  oskCalRef.current = oskCal;
  const [showSideControls, setShowSideControls] = useState(true);
  const [isRefreshingStream, setIsRefreshingStream] = useState(false);
  const refreshSpinTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Direction B: Remote Mic, Photo Injector & Live Face Feed
  const [isMicTransmitting, setIsMicTransmitting] = useState(false);
  const micMediaStreamRef = useRef<MediaStream | null>(null);
  const micAudioCtxRef = useRef<AudioContext | null>(null);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [cameraInjectStatus, setCameraInjectStatus] = useState<'idle' | 'uploading' | 'success' | 'error'>('idle');
  const [cameraInjectMsg, setCameraInjectMsg] = useState('');
  const [showOpticalVideoModal, setShowOpticalVideoModal] = useState(false);
  const webcamVideoRef = useRef<HTMLVideoElement | null>(null);
  const webcamStreamRef = useRef<MediaStream | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const viewportWrapperRef = useRef<HTMLDivElement | null>(null);
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const jmuxerRef = useRef<any>(null);
  const webCodecsSupportedRef = useRef<boolean>(
    typeof window !== 'undefined' &&
    typeof (window as any).VideoDecoder === 'function' &&
    typeof (window as any).EncodedVideoChunk === 'function'
  );
  const webCodecsDecoderRef = useRef<any>(null);
  const webCodecsCodecRef = useRef<string | null>(null);
  const webCodecsHasKeyRef = useRef<boolean>(false);
  const webCodecsConfigBufRef = useRef<Uint8Array | null>(null);
  const webCodecsFramesQueueRef = useRef<any[]>([]);
  const webCodecsRafRef = useRef<number | null>(null);
  const webCodecsTsRef = useRef<number>(0);
  const webCodecsFailedRef = useRef<boolean>(false);
  const webCodecsSwFallbackRef = useRef<boolean>(false);
  const hasPaintedFrameRef = useRef<boolean>(false);
  const lastAutoKfReqRef = useRef<number>(0);
  const fpsTextRef = useRef<HTMLSpanElement | null>(null);
  const latencyTextRef = useRef<HTMLSpanElement | null>(null);
  const canvasCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const ctrlWsRef = useRef<WebSocket | null>(null);
  const rtcPcRef = useRef<RTCPeerConnection | null>(null);
  const rtcVideoDcRef = useRef<RTCDataChannel | null>(null);
  const rtcCtrlDcRef = useRef<RTCDataChannel | null>(null);
  const rtcPingTimerRef = useRef<any>(null);
  const rtcPingSentAtRef = useRef<number>(0);
  const webrtcActiveRef = useRef<boolean>(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const workletRef = useRef<AudioWorkletNode | null>(null);
  const scriptProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const audioRingBufferRef = useRef<{ left: Float32Array; right: Float32Array; writeIdx: number; readIdx: number } | null>(null);
  const lastSyncCheckRef = useRef<number>(0);
  const lastVideoFeedTsRef = useRef<number>(0);
  const nextAudioTimeRef = useRef<number>(0);
  const reconnectTimerRef = useRef<any>(null);
  const isMountedRef = useRef<boolean>(true);
  const activeDeviceIdRef = useRef<string>(id || '');
  const lastWheelTimeRef = useRef<number>(0);
  const initialLiveJumpRef = useRef<boolean>(false);

  // High-performance real-time AudioWorklet ring buffer with 2-block (~40ms) jitter cushion + pop-free fade-out
  const PCM_WORKLET_CODE = `
    class PcmWorkletProcessor extends AudioWorkletProcessor {
      constructor() {
        super();
        this._queue = [];
        this._primed = false;
        this._lastSample = [0, 0];
        this.port.onmessage = (e) => {
          if (this._queue.length > 12) {
            this._queue.splice(0, this._queue.length - 4);
          }
          this._queue.push({
            channels: e.data.channels,
            numFrames: e.data.numFrames,
            offset: 0
          });
          if (!this._primed && this._queue.length >= 3) {
            this._primed = true;
          }
        };
      }

      process(inputs, outputs) {
        const output = outputs[0];
        if (!output || !output.length) return true;
        const frameCount = output[0].length;
        const outChannels = output.length;

        if (!this._primed) {
          for (let ch = 0; ch < outChannels; ch++) output[ch].fill(0);
          return true;
        }

        let written = 0;
        while (written < frameCount && this._queue.length > 0) {
          const block = this._queue[0];
          const remaining = block.numFrames - block.offset;
          const toWrite = Math.min(frameCount - written, remaining);

          for (let ch = 0; ch < outChannels; ch++) {
            const src = ch < block.channels.length ? block.channels[ch] : block.channels[0];
            output[ch].set(src.subarray(block.offset, block.offset + toWrite), written);
            this._lastSample[ch] = src[block.offset + toWrite - 1] || 0;
          }

          written += toWrite;
          block.offset += toWrite;

          if (block.offset >= block.numFrames) {
            this._queue.shift();
          }
        }

        if (written < frameCount) {
          // Smooth exponential decay instead of hard cut to 0 (eliminates audible clicks/pops on WAN jitter)
          for (let ch = 0; ch < outChannels; ch++) {
            let s = this._lastSample[ch] || 0;
            for (let i = written; i < frameCount; i++) {
              s *= 0.85;
              output[ch][i] = s;
            }
            this._lastSample[ch] = s;
          }
          if (this._queue.length === 0) {
            this._primed = false;
          }
        }

        return true;
      }
    }
    registerProcessor('pcm-worklet', PcmWorkletProcessor);
  `;

  // Smooth audio playback using AudioWorklet on dedicated audio thread (zero popping, zero GC pause)
  const startAudio = async () => {
    try {
      if (!audioCtxRef.current) {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        const ctx = new AudioCtx({ sampleRate: 48000, latencyHint: 'interactive' });
        audioCtxRef.current = ctx;

        // Preallocate ring buffer for zero-allocation audio fallback (65536 samples ~ 1.36s)
        const RING_SIZE = 65536;
        audioRingBufferRef.current = {
          left: new Float32Array(RING_SIZE),
          right: new Float32Array(RING_SIZE),
          writeIdx: 0,
          readIdx: 0,
        };

        try {
          const blob = new Blob([PCM_WORKLET_CODE], { type: 'application/javascript' });
          const url = URL.createObjectURL(blob);
          await ctx.audioWorklet.addModule(url);
          URL.revokeObjectURL(url);

          const worklet = new AudioWorkletNode(ctx, 'pcm-worklet', {
            outputChannelCount: [2],
          });
          workletRef.current = worklet;
          worklet.connect(ctx.destination);
        } catch (workletErr) {
          // Zero-allocation ScriptProcessor fallback for mobile browsers where AudioWorklet blob is blocked
          try {
            const scriptNode = ctx.createScriptProcessor(2048, 0, 2);
            const mask = RING_SIZE - 1;
            scriptNode.onaudioprocess = (e) => {
              const outL = e.outputBuffer.getChannelData(0);
              const outR = e.outputBuffer.getChannelData(1);
              const rb = audioRingBufferRef.current;
              if (!rb) {
                outL.fill(0);
                outR.fill(0);
                return;
              }
              const available = (rb.writeIdx - rb.readIdx) & mask;
              // Drop stale audio if backlog exceeds ~150ms to keep audio real-time without buffering
              if (available > 7200) {
                rb.readIdx = (rb.writeIdx - 3600) & mask;
              }
              const len = outL.length;
              for (let i = 0; i < len; i++) {
                if (((rb.writeIdx - rb.readIdx) & mask) > 0) {
                  outL[i] = rb.left[rb.readIdx];
                  outR[i] = rb.right[rb.readIdx];
                  rb.readIdx = (rb.readIdx + 1) & mask;
                } else {
                  outL[i] = 0;
                  outR[i] = 0;
                }
              }
            };
            scriptNode.connect(ctx.destination);
            scriptProcessorRef.current = scriptNode;
          } catch (scriptErr) { }
        }
      }
      if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
        await audioCtxRef.current.resume();
      }
      isMutedRef.current = false;
      setIsMuted(false);
    } catch (e) { }
  };

  // Audio is strictly opt-in via the Audio button so 1.54 Mbps raw PCM never bloats latency by default

  // Prevent multiple background tabs from echoing / playing duplicate audio
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden) {
        if (audioCtxRef.current && audioCtxRef.current.state === 'running') {
          audioCtxRef.current.suspend().catch(() => { });
        }
      } else {
        if (!isMuted && audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
          audioCtxRef.current.resume().catch(() => { });
        }
        if (webCodecsFramesQueueRef.current.length > 0) {
          for (const f of webCodecsFramesQueueRef.current) {
            try { f.close(); } catch (e) { }
          }
          webCodecsFramesQueueRef.current = [];
        }
        if (status === 'subscription-expired') {
          connectStream();
          return;
        }
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          const currentDeviceId = activeDeviceIdRef.current || id;
          wsRef.current.send(JSON.stringify({ type: 'request-keyframe', deviceId: currentDeviceId }));
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [isMuted, id, status]);

  const stopAudio = () => {
    userMutedManuallyRef.current = true;
    isMutedRef.current = true;
    setIsMuted(true);
    if (audioCtxRef.current && audioCtxRef.current.state === 'running') {
      audioCtxRef.current.suspend().catch(() => { });
    }
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      const currentDeviceId = activeDeviceIdRef.current || id;
      try { wsRef.current.send(JSON.stringify({ type: 'set-audio', deviceId: currentDeviceId, enabled: false })); } catch (e) { }
    }
  };

  const enableLiveAudio = () => {
    userMutedManuallyRef.current = false;
    isMutedRef.current = false;
    startAudio();
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      const currentDeviceId = activeDeviceIdRef.current || id;
      try { wsRef.current.send(JSON.stringify({ type: 'set-audio', deviceId: currentDeviceId, enabled: true })); } catch (e) { }
    }
  };

  const toggleAudio = () => {
    if (isMutedRef.current) {
      enableLiveAudio();
    } else {
      stopAudio();
    }
  };
  // Auto-unmute live audio on open (and unlock AudioContext on first user interaction if browser suspended autoplay)
  useEffect(() => {
    if (!userMutedManuallyRef.current && !isMutedRef.current) {
      startAudio();
    }
    const unlockAudio = () => {
      if (userMutedManuallyRef.current || isMutedRef.current) return;
      if (!audioCtxRef.current) {
        startAudio();
      } else if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => { });
      }
    };
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('touchstart', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('touchstart', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, []);

  const handleQualityChange = (q: 'high' | 'medium' | 'low') => {
    setQuality(q);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      const currentDeviceId = activeDeviceIdRef.current || id;
      try { wsRef.current.send(JSON.stringify({ type: 'set-quality', deviceId: currentDeviceId, quality: q })); } catch (e) { }
    }
  };

  // Decode raw PCM Int16 LE stereo 48kHz audio packets and transfer zero-copy to the AudioWorklet
  const playPcmAudio = (rawBytes: Uint8Array) => {
    try {
      if (isMutedRef.current) return;

      // Only process audio if AudioContext has been activated by user gesture
      if (!audioCtxRef.current || audioCtxRef.current.state !== 'running') {
        return;
      }

      // Strip WAV header if present (RIFF)
      let pcm = rawBytes;
      if (pcm.length > 44 && pcm[0] === 0x52 && pcm[1] === 0x49 && pcm[2] === 0x46 && pcm[3] === 0x46) {
        pcm = pcm.subarray(44);
      }

      const sampleCount = Math.floor(pcm.byteLength / 2); // 2 bytes per sample (Int16)
      const numChannels = 2;
      const frameCount = Math.floor(sampleCount / numChannels);
      if (frameCount < 16) return;

      let samples: Int16Array;
      if (pcm.byteOffset % 2 === 0) {
        samples = new Int16Array(pcm.buffer, pcm.byteOffset, sampleCount);
      } else {
        const copy = pcm.slice(0, sampleCount * 2);
        samples = new Int16Array(copy.buffer, copy.byteOffset, sampleCount);
      }

      const left = new Float32Array(frameCount);
      const right = new Float32Array(frameCount);
      for (let i = 0; i < frameCount; i++) {
        left[i] = samples[i * 2] / 32768.0;
        right[i] = samples[i * 2 + 1] / 32768.0;
      }

      if (workletRef.current) {
        workletRef.current.port.postMessage(
          { channels: [left, right], numFrames: frameCount },
          [left.buffer, right.buffer]
        );
      } else if (audioRingBufferRef.current) {
        // Zero-allocation ring buffer fallback: completely eliminates GC stutter and audio queue lag
        const rb = audioRingBufferRef.current;
        const mask = rb.left.length - 1;
        for (let i = 0; i < frameCount; i++) {
          const idx = (rb.writeIdx + i) & mask;
          rb.left[idx] = left[i];
          rb.right[idx] = right[i];
        }
        rb.writeIdx = (rb.writeIdx + frameCount) & mask;
      }
    } catch (e) { }
  };

  // Touch tracking for gestures/drag
  const isMouseDownRef = useRef(false);
  const touchStartPosRef = useRef<{ x: number; y: number; time: number } | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    if (isPublicShare) {
      activeDeviceIdRef.current = shareDeviceId!;
      setDevice({
        id: shareDeviceId!,
        device_name: shareDeviceName || 'Android Device',
        model: 'Android Phone',
        manufacturer: 'Remote',
        android_version: '14',
        sdk_version: 34,
        status: 'online',
        organization_id: '',
        agent_id: '',
        adb_serial: shareDeviceId!,
        screen_width: 720,
        screen_height: 1600,
        screen_density: 300,
        connection_type: 'usb',
        last_seen: new Date().toISOString(),
        created_at: new Date().toISOString(),
      });
      setCanControl(shareAllowControl ?? true);
      if (shareStreamWsUrl) {
        connectStream(shareStreamWsUrl, shareSessionToken!, true);
      } else {
        setStatus('offline');
        setErrorMessage('Host PC direct streaming tunnel is offline. Please ask the device owner to start the Host Agent.');
      }
    } else if (id) {
      activeDeviceIdRef.current = id;
      loadDevice(true);
    }

    return () => {
      isMountedRef.current = false;
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        try {
          wsRef.current.onclose = null;
          wsRef.current.onerror = null;
          wsRef.current.close();
        } catch (e) { }
        wsRef.current = null;
      }
      if (ctrlWsRef.current) {
        try {
          ctrlWsRef.current.onclose = null;
          ctrlWsRef.current.onerror = null;
          ctrlWsRef.current.close();
        } catch (e) { }
        ctrlWsRef.current = null;
      }
      destroyWebRtc();
      if (jmuxerRef.current) {
        try { jmuxerRef.current.destroy(); } catch (e) { }
        jmuxerRef.current = null;
      }
      destroyWebCodecs();
      if (workletRef.current) {
        try { workletRef.current.disconnect(); } catch (e) { }
        workletRef.current = null;
      }
      if (scriptProcessorRef.current) {
        try { scriptProcessorRef.current.disconnect(); } catch (e) { }
        scriptProcessorRef.current = null;
      }
      if (audioCtxRef.current) {
        try { audioCtxRef.current.close(); } catch (e) { }
        audioCtxRef.current = null;
      }
    };
  }, [id, shareSessionToken, shareDeviceId]);

  const loadDevice = async (shouldConnectStream = true, retries = 3) => {
    try {
      const targetId = activeDeviceIdRef.current || id!;
      const data = await ApiService.getDevice(targetId);
      setDevice(data.device);
      setPermissions(data.permissions);
      const allowCtrl = searchParams.get('control') !== 'false' && (data.permissions?.can_control ?? true);
      setCanControl(allowCtrl);
      if (data.device && data.device.id) {
        const canonicalChanged = data.device.id !== activeDeviceIdRef.current;
        activeDeviceIdRef.current = data.device.id;
        if (data.device.id !== id) {
          window.history.replaceState(null, '', `/viewer/${data.device.id}${window.location.search}`);
        }
      }
      // Strict Host-Direct Streaming: if Host PC tunnel is not live yet, wait & retry instead of falling back to Contabo Cloud WS
      if (!data.streamWsUrl) {
        setStatus('connecting');
        if (isMountedRef.current && !reconnectTimerRef.current) {
          reconnectTimerRef.current = setTimeout(() => {
            reconnectTimerRef.current = null;
            if (isMountedRef.current) loadDevice(true, 3);
          }, 2500);
        }
        return;
      }
      const streamUrlChanged = data.streamWsUrl !== activeStreamUrlRef.current;
      if (shouldConnectStream || streamUrlChanged || !wsRef.current || wsRef.current.readyState > WebSocket.OPEN) {
        connectStream(data.streamWsUrl, data.streamToken, true);
      }
    } catch (e: any) {
      if (e.status === 402 || e.subscriptionExpired || (e.message && e.message.includes('Subscription'))) {
        setStatus('subscription-expired');
        setErrorMessage(e.error || e.message || 'Subscription Expired - Streaming Suspended. Your monthly plan is due. Please renew your subscription to unblock live remote device streams.');
        return;
      }
      if (retries > 0) {
        setTimeout(() => loadDevice(shouldConnectStream, retries - 1), 1500);
      } else {
        setStatus('error');
        setErrorMessage(e.message || 'Failed to load device.');
      }
    }
  };

  const destroyWebCodecs = (preserveConfig = false) => {
    if (webCodecsRafRef.current !== null) {
      cancelAnimationFrame(webCodecsRafRef.current);
      webCodecsRafRef.current = null;
    }
    if (webCodecsFramesQueueRef.current.length > 0) {
      for (const f of webCodecsFramesQueueRef.current) {
        try { f.close(); } catch (e) { }
      }
      webCodecsFramesQueueRef.current = [];
    }
    if (webCodecsDecoderRef.current) {
      try {
        if (webCodecsDecoderRef.current.state !== 'closed') {
          webCodecsDecoderRef.current.close();
        }
      } catch (e) { }
      webCodecsDecoderRef.current = null;
    }
    webCodecsCodecRef.current = null;
    webCodecsHasKeyRef.current = false;
    if (!preserveConfig) {
      webCodecsConfigBufRef.current = null;
    }
  };

  const initJMuxerFallback = () => {
    if (!videoRef.current) return;
    videoRef.current.muted = true;
    videoRef.current.defaultMuted = true;
    if (jmuxerRef.current) {
      try { jmuxerRef.current.destroy(); } catch (e) { }
    }
    try {
      jmuxerRef.current = new JMuxer({
        node: videoRef.current,
        mode: 'video',
        flushingTime: 0,
        fps: 60,
        clearBuffer: true,
        debug: false,
      });
      if (typeof jmuxerRef.current.stopInterval === 'function') {
        jmuxerRef.current.stopInterval();
      }
    } catch (err) {
      console.warn('[JMuxer init warning]', err);
    }
  };

  const lastCanvasPaintAtRef = useRef<number>(0);
  const canvasVisibleRef = useRef<boolean>(false);

  const paintWebCodecsFrameNow = (f: any) => {
    try {
      const canvas = canvasRef.current;
      if (canvas) {
        const w = f.displayWidth || f.codedWidth;
        const h = f.displayHeight || f.codedHeight;
        if (w > 0 && h > 0) {
          if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
            canvasCtxRef.current = null;
          }
          const cur = activeStreamDimsRef.current;
          if (!cur || cur.width !== w || cur.height !== h) {
            activeStreamDimsRef.current = { width: w, height: h };
            setStreamDimensions({ width: w, height: h });
          }
        }
        if (!canvasVisibleRef.current) {
          canvas.className = 'w-full h-full object-fill pointer-events-none select-none';
          if (videoRef.current) videoRef.current.className = 'hidden';
          canvasVisibleRef.current = true;
        }
        if (!canvasCtxRef.current) {
          canvasCtxRef.current = canvas.getContext('2d', { alpha: false });
        }
        if (canvasCtxRef.current) {
          canvasCtxRef.current.drawImage(f, 0, 0, canvas.width, canvas.height);
          lastCanvasPaintAtRef.current = performance.now();
          hasPaintedFrameRef.current = true;
          if (refreshSpinTimerRef.current) {
            clearTimeout(refreshSpinTimerRef.current);
            refreshSpinTimerRef.current = null;
            setIsRefreshingStream(false);
          }
        }
      }
    } finally {
      try { f.close(); } catch (e) { }
    }
  };

  const drawNextWebCodecsFrame = () => {
    webCodecsRafRef.current = null;
    const queue = webCodecsFramesQueueRef.current;
    const f = queue.shift();
    if (f) {
      paintWebCodecsFrameNow(f);
    }
    if (queue.length > 0) {
      webCodecsRafRef.current = requestAnimationFrame(drawNextWebCodecsFrame);
    }
  };

  // Smooth VSync 60 FPS pacing ring (max 3 frames = <=50ms): plays EVERY intermediate scroll/animation frame
  // cleanly 1-per-VSync instead of dropping burst frames into a picture-by-picture slideshow!
  const renderWebCodecsFrame = (frame: any) => {
    const queue = webCodecsFramesQueueRef.current;
    const maxStored = 3;
    while (queue.length >= maxStored) {
      const old = queue.shift();
      if (old) {
        try { old.close(); } catch (e) { }
      }
    }
    queue.push(frame);
    if (webCodecsRafRef.current === null) {
      webCodecsRafRef.current = requestAnimationFrame(drawNextWebCodecsFrame);
    }
  };

  const destroyWebRtc = () => {
    if (rtcPingTimerRef.current) {
      clearInterval(rtcPingTimerRef.current);
      rtcPingTimerRef.current = null;
    }
    webrtcActiveRef.current = false;
    setTransportMode('ws');
    if (rtcVideoDcRef.current) {
      try { rtcVideoDcRef.current.close(); } catch (e) { }
      rtcVideoDcRef.current = null;
    }
    if (rtcCtrlDcRef.current) {
      try { rtcCtrlDcRef.current.close(); } catch (e) { }
      rtcCtrlDcRef.current = null;
    }
    if (rtcPcRef.current) {
      try { rtcPcRef.current.close(); } catch (e) { }
      rtcPcRef.current = null;
    }
  };

  const connectStream = (serverWsUrl?: string, serverToken?: string, isDirect = false) => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }

    if (wsRef.current) {
      try {
        wsRef.current.onclose = null;
        wsRef.current.onerror = null;
        wsRef.current.close();
      } catch (e) { }
      wsRef.current = null;
    }
    if (ctrlWsRef.current) {
      try {
        ctrlWsRef.current.onclose = null;
        ctrlWsRef.current.onerror = null;
        ctrlWsRef.current.close();
      } catch (e) { }
      ctrlWsRef.current = null;
    }
    destroyWebRtc();

    const wsUrl = serverWsUrl || activeStreamUrlRef.current;
    if (!wsUrl) {
      setStatus('connecting');
      if (!isPublicShare && isMountedRef.current && !reconnectTimerRef.current) {
        reconnectTimerRef.current = setTimeout(() => {
          reconnectTimerRef.current = null;
          if (isMountedRef.current) loadDevice(true);
        }, 2000);
      }
      return;
    }
    const isDirectTunnel = true;
    activeStreamUrlRef.current = wsUrl;
    setTransportMode('direct');

    setStatus((prev) => (prev === 'connected' ? 'connected' : 'connecting'));

    // Prefer zero-buffer hardware WebCodecs VideoDecoder (~3-8ms latency); only init JMuxer as fallback
    lastVideoFeedTsRef.current = 0;
    hasPaintedFrameRef.current = false;
    lastAutoKfReqRef.current = 0;
    webCodecsSwFallbackRef.current = false;
    destroyWebCodecs();
    webCodecsFailedRef.current = false;
    if (!webCodecsSupportedRef.current) {
      initJMuxerFallback();
    } else if (jmuxerRef.current) {
      try { jmuxerRef.current.destroy(); } catch (e) { }
      jmuxerRef.current = null;
    }

    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;
    ws.binaryType = 'arraybuffer';

    // Dedicated Control-Only WebSocket (0 video bytes on this TCP socket so video keyframes NEVER block touches!)
    // Includes automatic reconnect so DUAL WS stays permanently active across long sessions without silently falling back to the video pipe.
    let ctrlReconnectTimer: any = null;
    const openCtrlWs = () => {
      if (!isMountedRef.current || wsRef.current !== ws) return;
      try {
        const ctrlUrl = `${wsUrl}${wsUrl.includes('?') ? '&' : '?'}channel=ctrl`;
        const ctrlWs = new WebSocket(ctrlUrl);
        ctrlWs.binaryType = 'arraybuffer';
        ctrlWsRef.current = ctrlWs;
        ctrlWs.onmessage = (ev) => {
          if (typeof ev.data === 'string' && ev.data.includes('"pong"') && pingSentAt > 0 && !webrtcActiveRef.current) {
            const rtt = Math.max(1, Math.round(performance.now() - pingSentAt));
            if (latencyTextRef.current) latencyTextRef.current.textContent = `${rtt}ms`;
          }
        };
        ctrlWs.onerror = () => { };
        ctrlWs.onclose = () => {
          if (ctrlWsRef.current === ctrlWs) ctrlWsRef.current = null;
          if (isMountedRef.current && wsRef.current === ws && ws.readyState === WebSocket.OPEN) {
            if (ctrlReconnectTimer) clearTimeout(ctrlReconnectTimer);
            ctrlReconnectTimer = setTimeout(openCtrlWs, 1200);
          }
        };
      } catch (e) { }
    };
    openCtrlWs();

    let pingTimer: any = null;
    let streamPoller: any = null;
    let directConnectTimer: any = null;
    let wsOpened = false;

    if (directConnectTimer) { clearTimeout(directConnectTimer); directConnectTimer = null; }

    const lastFrameTimeRef = { current: performance.now() };
    let pingSentAt = 0;
    let hasReceivedVideo = false;
    let firstIdrDecodedAt = 0;
    let jmuxerHasKey = false;
    let frameCount = 0;
    let lastTime = performance.now();

    const decodeH264Payload = (bytes: Uint8Array) => {
      const now = performance.now();
      lastFrameTimeRef.current = now;
      hasReceivedVideo = true;
      frameCount++;
      if (now - lastTime >= 1000) {
        const curFps = Math.round((frameCount * 1000) / (now - lastTime));
        if (fpsTextRef.current) fpsTextRef.current.textContent = `${curFps} FPS`;
        frameCount = 0;
        lastTime = now;
      }

      // Auto-detect dynamic H.264 SPS resolution changes (e.g. rotation between portrait and landscape)
      const meta = parseH264PacketMeta(bytes);
      const spsDims = meta.hasSps ? parseH264SPS(bytes) : null;
      if (spsDims && spsDims.width > 0 && spsDims.height > 0) {
        const cur = activeStreamDimsRef.current;
        if (!cur || cur.width !== spsDims.width || cur.height !== spsDims.height) {
          const hadPreviousStream = !!cur;
          activeStreamDimsRef.current = spsDims;
          setStreamDimensions(spsDims);

          if (hadPreviousStream && webCodecsDecoderRef.current) {
            destroyWebCodecs(true);
          } else if (hadPreviousStream && jmuxerRef.current) {
            try {
              if (typeof jmuxerRef.current.reset === 'function') {
                jmuxerRef.current.reset();
              } else if (typeof jmuxerRef.current.clearBuffer === 'function') {
                jmuxerRef.current.clearBuffer();
              }
            } catch (err) { }
          }
        }
      }

      // PRIMARY PATH: Zero-buffer Hardware WebCodecs VideoDecoder (~3-8ms glass-to-glass latency)
      if (webCodecsSupportedRef.current && !webCodecsFailedRef.current) {
        try {
          if (!meta.hasVcl) {
            if (meta.hasSps) {
              webCodecsConfigBufRef.current = bytes.slice();
              if (meta.spsCodec) webCodecsCodecRef.current = meta.spsCodec;
            }
            return;
          }

          let chunkData = bytes;
          if (meta.hasIdr && webCodecsConfigBufRef.current && !meta.hasSps) {
            const merged = new Uint8Array(webCodecsConfigBufRef.current.length + bytes.length);
            merged.set(webCodecsConfigBufRef.current, 0);
            merged.set(bytes, webCodecsConfigBufRef.current.length);
            chunkData = merged;
            webCodecsConfigBufRef.current = null;
          } else if (meta.hasIdr && meta.hasSps) {
            webCodecsConfigBufRef.current = null;
          }

          const targetCodec = meta.spsCodec || webCodecsCodecRef.current || 'avc1.42001f';
          const needsConfigure =
            !webCodecsDecoderRef.current ||
            webCodecsDecoderRef.current.state === 'closed' ||
            (meta.spsCodec && webCodecsCodecRef.current && meta.spsCodec !== webCodecsCodecRef.current);

          if (needsConfigure) {
            if (!meta.hasIdr) {
              // Receiving P-frames before first IDR keyframe -> actively request an immediate IDR so screen never stays black!
              const nowReq = performance.now();
              if (nowReq - lastAutoKfReqRef.current > 1000 && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
                lastAutoKfReqRef.current = nowReq;
                const devId = activeDeviceIdRef.current || id;
                try { wsRef.current.send(JSON.stringify({ type: 'request-keyframe', deviceId: devId })); } catch (e) { }
              }
              return;
            }
            destroyWebCodecs(true);
            const VideoDecoderCtor = (window as any).VideoDecoder;
            const decoder = new VideoDecoderCtor({
              output: (frame: any) => renderWebCodecsFrame(frame),
              error: (err: any) => {
                if (!webCodecsSwFallbackRef.current) {
                  console.warn('[WebCodecs] Hardware decode error, retrying software WebCodecs:', err);
                  webCodecsSwFallbackRef.current = true;
                  destroyWebCodecs(true);
                } else {
                  console.warn('[WebCodecs] Falling back to JMuxer:', err);
                  destroyWebCodecs();
                  webCodecsFailedRef.current = true;
                  initJMuxerFallback();
                }
                if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
                  const devId = activeDeviceIdRef.current || id;
                  try { wsRef.current.send(JSON.stringify({ type: 'request-keyframe', deviceId: devId })); } catch (e) { }
                }
              },
            });
            // Exact ws-scrcpy v0.8.1 WebCodecs config: let Chromium select its fastest zero-copy path automatically
            decoder.configure(
              webCodecsSwFallbackRef.current
                ? { codec: targetCodec, hardwareAcceleration: 'prefer-software', optimizeForLatency: true }
                : { codec: targetCodec, optimizeForLatency: true }
            );
            webCodecsDecoderRef.current = decoder;
            webCodecsCodecRef.current = targetCodec;
            webCodecsHasKeyRef.current = false;
          }

          const decoder = webCodecsDecoderRef.current;
          if (!decoder || decoder.state !== 'configured') return;

          if (!webCodecsHasKeyRef.current) {
            if (!meta.hasIdr) return;
            webCodecsHasKeyRef.current = true;
          }

          if (decoder.decodeQueueSize > 30 && !meta.hasIdr) {
            webCodecsHasKeyRef.current = false;
            return;
          }

          const ts = Math.max(webCodecsTsRef.current + 1, Math.round(performance.now() * 1000));
          webCodecsTsRef.current = ts;
          const EncodedVideoChunkCtor = (window as any).EncodedVideoChunk;
          decoder.decode(new EncodedVideoChunkCtor({
            type: meta.hasIdr ? 'key' : 'delta',
            timestamp: ts,
            data: chunkData,
          }));
          if (meta.hasIdr && firstIdrDecodedAt === 0) {
            firstIdrDecodedAt = now;
          }
          return;
        } catch (wcErr) {
          console.warn('[WebCodecs decode fallback]', wcErr);
          destroyWebCodecs();
          webCodecsFailedRef.current = true;
          jmuxerHasKey = false;
          initJMuxerFallback();
        }
      }

      // FALLBACK PATH: Hardware H.264 stream via JMuxer MSE (browsers without WebCodecs)
      if (videoRef.current) {
        videoRef.current.className = 'w-full h-full object-fill pointer-events-none select-none';
        if (canvasRef.current) canvasRef.current.className = 'hidden';
        canvasVisibleRef.current = false;
      }

      if (!jmuxerRef.current) {
        jmuxerHasKey = false;
        initJMuxerFallback();
      }

      if (jmuxerRef.current) {
        try {
          if (!jmuxerHasKey) {
            if (!meta.hasSps && !meta.hasIdr) {
              return;
            }
            if (meta.hasIdr) jmuxerHasKey = true;
          }
          if (meta.hasVcl) {
            jmuxerRef.current.feed({ video: bytes, duration: 16 });
          } else {
            jmuxerRef.current.feed({ video: bytes });
          }
          if (videoRef.current && videoRef.current.readyState >= 2 && videoRef.current.videoWidth > 0) {
            hasPaintedFrameRef.current = true;
          }

          if (videoRef.current && videoRef.current.paused) {
            videoRef.current.play().catch(() => { });
          }

          const nowTs = performance.now();
          if (nowTs - lastSyncCheckRef.current >= 60) {
            lastSyncCheckRef.current = nowTs;
            if (videoRef.current && videoRef.current.buffered.length > 0) {
              const buf = videoRef.current.buffered;
              const liveEdge = buf.end(buf.length - 1);
              const latestRangeStart = buf.start(buf.length - 1);
              const curTime = videoRef.current.currentTime;
              const drift = liveEdge - curTime;

              if (curTime < latestRangeStart || drift > 0.22) {
                videoRef.current.playbackRate = 1.0;
                videoRef.current.currentTime = Math.max(curTime, liveEdge - 0.02);
              } else if (drift > 0.06) {
                videoRef.current.playbackRate = 1.18;
              } else if (videoRef.current.playbackRate !== 1.0) {
                videoRef.current.playbackRate = 1.0;
              }
            }
          }
        } catch (e) {
          console.warn('[JMuxer feed warning]', e);
        }
      }
    };

    const startWebRtcPeer = async () => {
      if (typeof RTCPeerConnection === 'undefined') return;
      destroyWebRtc();
      try {
        const pc = new RTCPeerConnection({
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
            { urls: 'stun:stun.cloudflare.com:3478' },
            { urls: 'stun:77.216.178.102:3478' },
            {
              urls: ['turn:77.216.178.102:3478?transport=udp', 'turn:77.216.178.102:3478?transport=tcp'],
              username: 'vtxturn',
              credential: 'VtxTurn94xK2pQ7mR5wL8',
            },
          ],
        });
        rtcPcRef.current = pc;

        const ctrlDc = pc.createDataChannel('ctrl', { ordered: true, maxRetransmits: 2 });
        ctrlDc.binaryType = 'arraybuffer';
        rtcCtrlDcRef.current = ctrlDc;

        const videoDc = pc.createDataChannel('video', { ordered: true, maxPacketLifeTime: 180 });
        videoDc.binaryType = 'arraybuffer';
        rtcVideoDcRef.current = videoDc;

        const PING_BYTES = new Uint8Array([0x50, 0x49, 0x4e, 0x47]); // 'PING'
        let pendingSeq = -1;
        let pendingTotal = 0;
        let pendingChunks: Uint8Array[] = [];
        let pendingReceived = 0;
        let lastCompletedSeq = -1;

        const notifyFallbackToWs = () => {
          if (webrtcActiveRef.current) {
            webrtcActiveRef.current = false;
            setTransportMode('ws');
            if (ws.readyState === WebSocket.OPEN) {
              const reqId = activeDeviceIdRef.current || id;
              try {
                ws.send(JSON.stringify({ type: 'webrtc-state', deviceId: reqId, active: false }));
                ws.send(JSON.stringify({ type: 'request-keyframe', deviceId: reqId }));
              } catch (e) { }
            }
          }
        };

        videoDc.onopen = () => {
          webrtcActiveRef.current = true;
          setTransportMode('udp');
          if (ws.readyState === WebSocket.OPEN) {
            const reqId = activeDeviceIdRef.current || id;
            try { ws.send(JSON.stringify({ type: 'webrtc-state', deviceId: reqId, active: true })); } catch (e) { }
          }
        };
        videoDc.onclose = notifyFallbackToWs;
        videoDc.onerror = notifyFallbackToWs;

        videoDc.onmessage = (ev) => {
          if (!(ev.data instanceof ArrayBuffer)) return;
          const pkt = new Uint8Array(ev.data);
          if (pkt.length <= 6 || pkt[0] !== 0x56 || pkt[1] !== 0x46) return; // 'VF'
          const totalChunks = pkt[2];
          const chunkIdx = pkt[3];
          const seq = (pkt[4] << 8) | pkt[5];
          const payload = pkt.subarray(6);

          if (totalChunks === 1 && chunkIdx === 0) {
            if (lastCompletedSeq !== -1 && ((lastCompletedSeq + 1) & 0xffff) !== seq) {
              // Wait cleanly for natural 1s IDR instead of triggering RESET_VIDEO MediaCodec stall
              webCodecsHasKeyRef.current = false;
            }
            lastCompletedSeq = seq;
            decodeH264Payload(payload);
            return;
          }

          if (seq !== pendingSeq) {
            pendingSeq = seq;
            pendingTotal = totalChunks;
            pendingChunks = new Array(totalChunks);
            pendingReceived = 0;
          }
          if (chunkIdx < pendingTotal && !pendingChunks[chunkIdx]) {
            pendingChunks[chunkIdx] = payload.slice();
            pendingReceived++;
            if (pendingReceived === pendingTotal) {
              let totalLen = 0;
              for (let i = 0; i < pendingTotal; i++) totalLen += pendingChunks[i].length;
              const full = new Uint8Array(totalLen);
              let off = 0;
              for (let i = 0; i < pendingTotal; i++) {
                full.set(pendingChunks[i], off);
                off += pendingChunks[i].length;
              }
              pendingSeq = -1;
              lastCompletedSeq = seq;
              decodeH264Payload(full);
            }
          }
        };

        ctrlDc.onopen = () => {
          if (rtcPingTimerRef.current) clearInterval(rtcPingTimerRef.current);
          rtcPingSentAtRef.current = performance.now();
          try { ctrlDc.send(PING_BYTES); } catch (e) { }
          rtcPingTimerRef.current = setInterval(() => {
            if (ctrlDc.readyState === 'open') {
              rtcPingSentAtRef.current = performance.now();
              try { ctrlDc.send(PING_BYTES); } catch (e) { }
            }
          }, 3000);
        };
        ctrlDc.onclose = () => {
          if (rtcPingTimerRef.current) {
            clearInterval(rtcPingTimerRef.current);
            rtcPingTimerRef.current = null;
          }
        };
        ctrlDc.onmessage = (ev) => {
          if (ev.data instanceof ArrayBuffer) {
            const b = new Uint8Array(ev.data);
            if (b.length === 4 && b[0] === 0x50 && b[1] === 0x4f && b[2] === 0x4e && b[3] === 0x47 && rtcPingSentAtRef.current > 0) {
              const rtt = Math.max(1, Math.round(performance.now() - rtcPingSentAtRef.current));
              if (latencyTextRef.current) latencyTextRef.current.textContent = `${rtt}ms`;
            }
          }
        };

        pc.onicecandidate = (ev) => {
          if (ev.candidate && ev.candidate.candidate && ws.readyState === WebSocket.OPEN) {
            const reqId = activeDeviceIdRef.current || id;
            try {
              ws.send(JSON.stringify({
                type: 'ice-candidate',
                deviceId: reqId,
                candidate: ev.candidate.candidate,
                sdpMid: ev.candidate.sdpMid || '0',
              }));
            } catch (e) { }
          }
        };

        pc.onconnectionstatechange = () => {
          if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected' || pc.connectionState === 'closed') {
            notifyFallbackToWs();
          }
        };

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        if (ws.readyState === WebSocket.OPEN && offer.sdp) {
          const reqId = activeDeviceIdRef.current || id;
          ws.send(JSON.stringify({ type: 'webrtc-offer', deviceId: reqId, sdp: offer.sdp }));
        }
      } catch (err) {
        console.warn('[WebRTC] Init skipped, staying on WebSocket:', err);
        destroyWebRtc();
      }
    };

    ws.onopen = () => {
      wsOpened = true;
      if (directConnectTimer) { clearTimeout(directConnectTimer); directConnectTimer = null; }
      setStatus('connected');
      setTransportMode(isDirectTunnel ? 'direct' : 'ws');
      // Actively request streaming frame feed from the agent
      const reqId = activeDeviceIdRef.current || id;
      ws.send(JSON.stringify({ type: 'request-stream', deviceId: reqId }));
      if (!userMutedManuallyRef.current && !isMutedRef.current) {
        startAudio();
        try { ws.send(JSON.stringify({ type: 'set-audio', deviceId: reqId, enabled: true })); } catch (e) { }
      }
      // Only negotiate WebRTC on legacy Cloud WS relay (Direct Host Tunnel is already zero-hop direct!)
      if (!isDirectTunnel) {
        startWebRtcPeer();
        setTimeout(() => {
          if (isMountedRef.current && ws.readyState === WebSocket.OPEN && !webrtcActiveRef.current) {
            startWebRtcPeer();
          }
        }, 10000);
      }

      if (pingTimer) clearInterval(pingTimer);
      const sendWsPing = () => {
        if (webrtcActiveRef.current) return;
        const target = (ctrlWsRef.current && ctrlWsRef.current.readyState === WebSocket.OPEN) ? ctrlWsRef.current : ws;
        if (target && target.readyState === WebSocket.OPEN) {
          pingSentAt = performance.now();
          try { target.send(JSON.stringify({ type: 'ping' })); } catch (e) { }
        }
      };
      sendWsPing();
      pingTimer = setInterval(sendWsPing, 4000);

      // Active watchdog: keep requesting keyframe every 1.5s until an actual frame is painted (fixes 60 FPS black screen!)
      if (streamPoller) clearInterval(streamPoller);
      streamPoller = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          const now = performance.now();
          // Automatic black-screen recovery: ONLY escalate after WebCodecs has actually been fed an IDR keyframe
          // and still failed to paint a single frame for 2.5s (never kill WebCodecs while merely waiting for first IDR!)
          if (firstIdrDecodedAt > 0 && !hasPaintedFrameRef.current && webCodecsSupportedRef.current) {
            const stalledDuration = now - firstIdrDecodedAt;
            if (stalledDuration >= 2500 && !webCodecsSwFallbackRef.current && !webCodecsFailedRef.current) {
              console.warn('[WebCodecs] IDR decoded but canvas still black after 2.5s — retrying software WebCodecs');
              webCodecsSwFallbackRef.current = true;
              firstIdrDecodedAt = 0;
              destroyWebCodecs(true);
            } else if (stalledDuration >= 2500 && webCodecsSwFallbackRef.current && !webCodecsFailedRef.current) {
              console.warn('[WebCodecs] Software WebCodecs still black after 2.5s — falling back to JMuxer MSE');
              destroyWebCodecs();
              webCodecsFailedRef.current = true;
              jmuxerHasKey = false;
              initJMuxerFallback();
            }
          }
          if (!hasPaintedFrameRef.current || !hasReceivedVideo || now - lastFrameTimeRef.current > 8000) {
            if (videoRef.current && videoRef.current.paused) {
              videoRef.current.play().catch(() => { });
            }
            const reqId = activeDeviceIdRef.current || id;
            try { ws.send(JSON.stringify({ type: 'request-keyframe', deviceId: reqId })); } catch (e) { }
          }
        }
      }, 1500);
    };

    ws.onmessage = (event) => {
      if (typeof event.data === 'string') {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'pong') {
            if (pingSentAt > 0 && !webrtcActiveRef.current) {
              const rtt = Math.max(1, Math.round(performance.now() - pingSentAt));
              if (latencyTextRef.current) latencyTextRef.current.textContent = `${rtt}ms`;
            }
            return;
          } else if (msg.type === 'webrtc-answer' && msg.sdp && rtcPcRef.current) {
            rtcPcRef.current.setRemoteDescription({ type: 'answer', sdp: msg.sdp }).then(() => {
              const queued = (rtcPcRef.current as any)?._pendingCandidates;
              if (Array.isArray(queued) && rtcPcRef.current) {
                for (const c of queued) {
                  rtcPcRef.current.addIceCandidate(c).catch(() => { });
                }
                (rtcPcRef.current as any)._pendingCandidates = [];
              }
            }).catch((e) => {
              console.warn('[WebRTC] setRemoteDescription warning:', e);
            });
            return;
          } else if (msg.type === 'ice-candidate' && msg.candidate && rtcPcRef.current) {
            const candObj = { candidate: msg.candidate, sdpMid: msg.sdpMid || '0' };
            if (!rtcPcRef.current.remoteDescription) {
              if (!Array.isArray((rtcPcRef.current as any)._pendingCandidates)) {
                (rtcPcRef.current as any)._pendingCandidates = [];
              }
              (rtcPcRef.current as any)._pendingCandidates.push(candObj);
            } else {
              rtcPcRef.current.addIceCandidate(candObj).catch(() => { });
            }
            return;
          } else if (msg.type === 'subscription-expired') {
            setStatus('subscription-expired');
            setErrorMessage(msg.message || 'Subscription Expired - Streaming Suspended. Your monthly plan is due. Please renew your subscription to unblock live remote device streams.');
            return;
          } else if (msg.type === 'share-revoked') {
            setStatus('error');
            setErrorMessage(msg.message || 'ACCESS UNAVAILABLE\n\nThis device access link has been revoked.\nThe device owner generated a new sharing link.\nPlease request the updated link from the device owner.');
            if (wsRef.current) {
              try { wsRef.current.close(4003, 'Share revoked'); } catch (e) { }
            }
            return;
          } else if (msg.type === 'connection-established') {
            setStatus('connected');
            if (msg.canControl !== undefined) setCanControl(msg.canControl);
            // Only request a fallback keyframe if no live video frame arrives within 500ms
            setTimeout(() => {
              if (
                wsRef.current &&
                wsRef.current.readyState === WebSocket.OPEN &&
                performance.now() - lastFrameTimeRef.current > 450
              ) {
                const reqId = activeDeviceIdRef.current || id;
                try {
                  wsRef.current.send(JSON.stringify({ type: 'request-keyframe', deviceId: reqId }));
                } catch (e) {}
              }
            }, 500);
          } else if (msg.type === 'device-dimensions' || msg.type === 'resolution-change') {
            if (msg.width && msg.height) {
              const cur = activeStreamDimsRef.current;
              if (!cur || cur.width !== msg.width || cur.height !== msg.height) {
                activeStreamDimsRef.current = { width: msg.width, height: msg.height };
                setStreamDimensions({ width: msg.width, height: msg.height });
              }
            }
          } else if (msg.type === 'inject-camera-photo-success') {
            setCameraInjectStatus('success');
            setCameraInjectMsg(`Injected photo to /sdcard/DCIM/Camera/${msg.filename || 'IMG.jpg'}`);
            setTimeout(() => setCameraInjectStatus('idle'), 4500);
          } else if (msg.type === 'inject-camera-photo-error') {
            setCameraInjectStatus('error');
            setCameraInjectMsg(msg.error || 'Failed injecting photo');
            setTimeout(() => setCameraInjectStatus('idle'), 4500);
          } else if (msg.type === 'device-offline') {
            console.warn('[Viewer] Device stream offline signaled. Retrying in background...');
            setStatus('offline');
            if (isMountedRef.current && !reconnectTimerRef.current) {
              reconnectTimerRef.current = setTimeout(() => {
                if (isMountedRef.current) {
                  connectStream(serverWsUrl, serverToken);
                }
              }, 1000);
            }
          }
        } catch (e) { }
      } else if (event.data instanceof ArrayBuffer) {
        let bytes = new Uint8Array(event.data);
        lastFrameTimeRef.current = performance.now();
        setStatus((prev) => (prev !== 'connected' ? 'connected' : prev));

        // Strip 36-byte UUID prefix if forwarded with routing envelope
        if (bytes.length > 36 && bytes[8] === 0x2d && bytes[13] === 0x2d && bytes[18] === 0x2d && bytes[23] === 0x2d) {
          bytes = bytes.subarray(36);
        }

        // Auto-detect live audio packet prefixed with 'AUD:' (0x41 0x55 0x44 0x3a)
        if (bytes.length > 4 && bytes[0] === 0x41 && bytes[1] === 0x55 && bytes[2] === 0x44 && bytes[3] === 0x3a) {
          if (!isMutedRef.current) {
            playPcmAudio(bytes.subarray(4));
          }
          return;
        }

        // Auto-detect JPEG / PNG fallback
        if ((bytes[0] === 0xff && bytes[1] === 0xd8) || (bytes[0] === 0x89 && bytes[1] === 0x50)) {
          const blob = new Blob([event.data], { type: bytes[0] === 0xff ? 'image/jpeg' : 'image/png' });
          const img = new Image();
          const url = URL.createObjectURL(blob);
          img.onload = () => {
            const canvas = canvasRef.current;
            if (canvas) {
              canvas.className = 'w-full h-full object-contain';
              if (videoRef.current) videoRef.current.className = 'hidden';
              if (canvas.width !== img.naturalWidth || canvas.height !== img.naturalHeight) {
                canvas.width = img.naturalWidth || img.width;
                canvas.height = img.naturalHeight || img.height;
              }
              const ctx = canvas.getContext('2d');
              if (ctx) ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            }
            URL.revokeObjectURL(url);
          };
          img.onerror = () => URL.revokeObjectURL(url);
          img.src = url;
          return;
        }

        decodeH264Payload(bytes);
      }
    };

    ws.onerror = () => {
      clearInterval(streamPoller);
      if (pingTimer) clearInterval(pingTimer);
      console.warn('[Viewer] WebSocket error encountered.');
    };

    ws.onclose = (event) => {
      clearInterval(streamPoller);
      if (pingTimer) clearInterval(pingTimer);
      if (directConnectTimer) { clearTimeout(directConnectTimer); directConnectTimer = null; }
      if (ctrlReconnectTimer) { clearTimeout(ctrlReconnectTimer); ctrlReconnectTimer = null; }
      console.warn(`[Viewer] Host-Direct WebSocket disconnected (code: ${event.code}). Reconnecting strictly via Host Direct...`);
      if (event.code === 4003 || (event.code === 4002 && isPublicShare)) {
        if (isPublicShare) {
          setStatus('error');
          setErrorMessage('ACCESS UNAVAILABLE\n\nThis device access link has been revoked or expired.\nThe device owner generated a new sharing link.\nPlease request the updated link from the device owner.');
          return;
        }
      }
      if (isMountedRef.current && !reconnectTimerRef.current) {
        if (!isPublicShare) {
          // Strictly re-fetch fresh Host-Direct tunnel URL from API (never fall back to Contabo Cloud WS)
          reconnectTimerRef.current = setTimeout(() => {
            reconnectTimerRef.current = null;
            if (isMountedRef.current) loadDevice(true);
          }, wsOpened ? 1500 : 2500);
        } else {
          reconnectTimerRef.current = setTimeout(() => {
            reconnectTimerRef.current = null;
            if (isMountedRef.current) connectStream(wsUrl, serverToken, true);
          }, 2000);
        }
      }
    };
  };

  const cachedRectRef = useRef<DOMRect | null>(null);

  // Dynamic screen dimensions decided directly by active scrcpy stream
  const getDeviceCoords = (clientX: number, clientY: number) => {
    const el = overlayRef.current;
    if (!el) return null;

    const rect = cachedRectRef.current || el.getBoundingClientRect();
    const deviceWidth = streamDimensions?.width || videoRef.current?.videoWidth || device?.screen_width || 720;
    const deviceHeight = streamDimensions?.height || videoRef.current?.videoHeight || device?.screen_height || 1600;

    let clientWidth = rect.width;
    let clientHeight = rect.height;
    let touchX = clientX - rect.left;
    let touchY = clientY - rect.top;

    // Correct for aspect ratio letterboxing / pillarboxing
    const deviceRatio = deviceWidth / deviceHeight;
    const containerRatio = clientWidth / clientHeight;

    if (containerRatio > deviceRatio) {
      // Container is wider than device: black bars left and right (pillarbox)
      const realWidth = clientHeight * deviceRatio;
      const leftOffset = (clientWidth - realWidth) / 2;
      touchX -= leftOffset;
      clientWidth = realWidth;
    } else {
      // Container is taller than device: black bars top and bottom (letterbox)
      const realHeight = clientWidth / deviceRatio;
      const topOffset = (clientHeight - realHeight) / 2;
      touchY -= topOffset;
      clientHeight = realHeight;
    }

    const x = Math.max(0, Math.min(deviceWidth, Math.round((touchX * deviceWidth) / clientWidth)));
    const y = Math.max(0, Math.min(deviceHeight, Math.round((touchY * deviceHeight) / clientHeight)));

    return { x, y, width: deviceWidth, height: deviceHeight };
  };

  const binaryTouchBufRef = useRef<ArrayBuffer>(new ArrayBuffer(12));
  const binaryTouchViewRef = useRef<DataView | null>(null);

  // Zero-JSON 12-byte binary touch fast-path:
  // Priority: 1) Direct WebRTC UDP ctrl DataChannel -> 2) Dedicated Control-Only WebSocket -> 3) Primary WS
  const sendBinaryTouch = (actionByte: 0 | 1 | 2, x: number, y: number, w?: number, h?: number) => {
    if (!canControl) return;
    const deviceWidth = w || streamDimensions?.width || videoRef.current?.videoWidth || device?.screen_width || 720;
    const deviceHeight = h || streamDimensions?.height || videoRef.current?.videoHeight || device?.screen_height || 1600;
    if (!binaryTouchViewRef.current) {
      binaryTouchViewRef.current = new DataView(binaryTouchBufRef.current);
    }
    const view = binaryTouchViewRef.current;
    view.setUint8(0, 0x54); // 'T'
    view.setUint8(1, 0x43); // 'C'
    view.setUint8(2, actionByte);
    view.setUint8(3, 0);
    view.setUint16(4, Math.max(0, Math.min(65535, Math.round(x))), false);
    view.setUint16(6, Math.max(0, Math.min(65535, Math.round(y))), false);
    view.setUint16(8, Math.max(1, Math.min(65535, Math.round(deviceWidth))), false);
    view.setUint16(10, Math.max(1, Math.min(65535, Math.round(deviceHeight))), false);

    if (rtcCtrlDcRef.current && rtcCtrlDcRef.current.readyState === 'open') {
      try { rtcCtrlDcRef.current.send(binaryTouchBufRef.current); return; } catch (e) { }
    }
    if (ctrlWsRef.current && ctrlWsRef.current.readyState === WebSocket.OPEN) {
      try { ctrlWsRef.current.send(binaryTouchBufRef.current); return; } catch (e) { }
    }
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(binaryTouchBufRef.current);
    }
  };

  const sendInput = (action: string, data: any = {}) => {
    if (!canControl) return;
    const deviceWidth = streamDimensions?.width || videoRef.current?.videoWidth || device?.screen_width || 720;
    const deviceHeight = streamDimensions?.height || videoRef.current?.videoHeight || device?.screen_height || 1600;
    const payload = JSON.stringify({
      type: 'control-input',
      deviceId: activeDeviceIdRef.current || id || shareDeviceId,
      action,
      data: {
        width: deviceWidth,
        height: deviceHeight,
        ...data,
      },
    });
    if (rtcCtrlDcRef.current && rtcCtrlDcRef.current.readyState === 'open') {
      try { rtcCtrlDcRef.current.send(payload); return; } catch (e) { }
    }
    if (ctrlWsRef.current && ctrlWsRef.current.readyState === WebSocket.OPEN) {
      try { ctrlWsRef.current.send(payload); return; } catch (e) { }
    }
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(payload);
    }
  };

  const refreshStream = () => {
    setIsRefreshingStream(true);
    if (refreshSpinTimerRef.current) clearTimeout(refreshSpinTimerRef.current);
    refreshSpinTimerRef.current = setTimeout(() => {
      refreshSpinTimerRef.current = null;
      setIsRefreshingStream(false);
    }, 1200);

    lastVideoFeedTsRef.current = 0;
    hasPaintedFrameRef.current = false;
    webCodecsSwFallbackRef.current = false;
    // Preserve SPS/PPS config so the fresh IDR keyframe decodes & paints in 1 RTT (~150ms)
    destroyWebCodecs(true);
    webCodecsFailedRef.current = false;
    if (jmuxerRef.current) {
      try { jmuxerRef.current.destroy(); } catch (e) { }
      jmuxerRef.current = null;
    }
    if (!webCodecsSupportedRef.current && videoRef.current) {
      videoRef.current.pause();
      videoRef.current.removeAttribute('src');
      videoRef.current.load();
      initJMuxerFallback();
      videoRef.current.currentTime = 0;
      videoRef.current.play().catch(() => { });
    }
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      const currentDeviceId = activeDeviceIdRef.current || id;
      try { wsRef.current.send(JSON.stringify({ type: 'request-keyframe', deviceId: currentDeviceId })); } catch (e) { }
      try { wsRef.current.send(JSON.stringify({ type: 'request-stream', deviceId: currentDeviceId })); } catch (e) { }
    } else {
      connectStream();
    }
  };

  const handleRebootDevice = () => {
    if (!canControl) return;
    if (window.confirm(`Are you sure you want to reboot ${device?.device_name || 'this Android device'} now?`)) {
      sendInput('reboot');
      setStatus('connecting');
      setTimeout(() => {
        refreshStream();
      }, 5000);
    }
  };

  // Direction B: Toggle remote microphone capture from PC browser to phone
  const toggleMicTransmission = async () => {
    if (isMicTransmitting) {
      if (micMediaStreamRef.current) {
        micMediaStreamRef.current.getTracks().forEach((track) => track.stop());
        micMediaStreamRef.current = null;
      }
      if (micAudioCtxRef.current) {
        try { micAudioCtxRef.current.close(); } catch (e) { }
        micAudioCtxRef.current = null;
      }
      setIsMicTransmitting(false);
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({
          type: 'mic-audio-stop',
          deviceId: activeDeviceIdRef.current || id || shareDeviceId,
        }));
      }
    } else {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        micMediaStreamRef.current = stream;
        setIsMicTransmitting(true);

        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        const ctx = new AudioCtx({ sampleRate: 16000 });
        micAudioCtxRef.current = ctx;

        const source = ctx.createMediaStreamSource(stream);
        const processor = ctx.createScriptProcessor(2048, 1, 1);

        processor.onaudioprocess = (e) => {
          if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
            const inputData = e.inputBuffer.getChannelData(0);
            const pcm16 = new Int16Array(inputData.length);
            for (let i = 0; i < inputData.length; i++) {
              const s = Math.max(-1, Math.min(1, inputData[i]));
              pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
            }
            const uint8 = new Uint8Array(pcm16.buffer);
            let binary = '';
            for (let i = 0; i < uint8.length; i++) {
              binary += String.fromCharCode(uint8[i]);
            }
            wsRef.current.send(JSON.stringify({
              type: 'mic-audio-stream',
              deviceId: activeDeviceIdRef.current || id || shareDeviceId,
              audioPcm16: btoa(binary),
            }));
          }
        };

        // Prevent local speaker feedback while maintaining stream processing
        const muteGain = ctx.createGain();
        muteGain.gain.value = 0;
        source.connect(processor);
        processor.connect(muteGain);
        muteGain.connect(ctx.destination);
      } catch (err: any) {
        console.error('[Mic] Failed accessing local microphone:', err.message);
        setIsMicTransmitting(false);
      }
    }
  };

  // Direction B: Ingest photo, sanitize all EXIF metadata using Canvas, and push to phone Camera folder
  const handleInjectPhoto = (fileOrBlob: Blob | File) => {
    setCameraInjectStatus('uploading');
    setCameraInjectMsg('Sanitizing EXIF metadata & uploading...');

    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0);
          // toDataURL re-encodes pure pixels — automatically stripping all PC GPS & metadata
          const sanitizedJpeg = canvas.toDataURL('image/jpeg', 0.95);
          if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({
              type: 'inject-camera-photo',
              deviceId: activeDeviceIdRef.current || id || shareDeviceId,
              photoBase64: sanitizedJpeg,
              filename: `IMG_${Date.now()}.jpg`,
            }));
          }
        }
      };
      img.onerror = () => {
        setCameraInjectStatus('error');
        setCameraInjectMsg('Failed processing image.');
      };
      img.src = e.target?.result as string;
    };
    reader.readAsDataURL(fileOrBlob);
  };

  // Direction B: Live optical webcam feed for face liveness and WhatsApp video calls
  const startWebcamOpticalFeed = async () => {
    try {
      setShowOpticalVideoModal(true);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
      });
      webcamStreamRef.current = stream;
      if (webcamVideoRef.current) {
        webcamVideoRef.current.srcObject = stream;
        webcamVideoRef.current.play().catch(() => { });
      }
    } catch (err: any) {
      console.error('[Webcam] Failed accessing webcam:', err.message);
    }
  };

  const stopWebcamOpticalFeed = () => {
    if (webcamStreamRef.current) {
      webcamStreamRef.current.getTracks().forEach((track) => track.stop());
      webcamStreamRef.current = null;
    }
    setShowOpticalVideoModal(false);
  };

  const lastMoveSentRef = useRef(0);
  const pointerDownPosRef = useRef<{ x: number; y: number; clientX: number; clientY: number; time: number } | null>(null);
  const lastKnownPosRef = useRef<{ x: number; y: number } | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const isPointerDraggingRef = useRef(false);

  // Active (non-passive) wheel listener: proportional native scrolling with natural direction
  useEffect(() => {
    const el = overlayRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      if (e.cancelable) e.preventDefault();
      if (!canControl) return;
      if (Math.abs(e.deltaY) < 4) return;

      const now = performance.now();
      if (now - lastWheelTimeRef.current < 50) return;
      lastWheelTimeRef.current = now;

      const deviceWidth = streamDimensions?.width || videoRef.current?.videoWidth || device?.screen_width || 720;
      const deviceHeight = streamDimensions?.height || videoRef.current?.videoHeight || device?.screen_height || 1600;
      const coords = getDeviceCoords(e.clientX, e.clientY) || {
        x: Math.round(deviceWidth / 2),
        y: Math.round(deviceHeight / 2),
      };

      // Gentle proportional wheel scroll (scrcpy positive = up, negative = down)
      const scrollStep = Math.max(-32, Math.min(32, Math.round(-e.deltaY * 0.2)));
      if (scrollStep === 0) return;
      sendInput('scroll', {
        x: coords.x,
        y: coords.y,
        hScroll: 0,
        vScroll: scrollStep,
      });
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
    };
  }, [canControl, device, streamDimensions]);

  // Measure available viewer viewport area so phone always scales cleanly (never shrinks into PiP box)
  useEffect(() => {
    const el = viewportWrapperRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({ w: Math.floor(rect.width), h: Math.floor(rect.height) });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    window.addEventListener('resize', updateSize);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, []);

  // Periodic SourceBuffer maintenance: silently evict old buffer history (>35s) without triggering stale keyframe flashes
  useEffect(() => {
    const pruneTimer = setInterval(() => {
      if (!videoRef.current || !jmuxerRef.current) return;
      try {
        const buf = videoRef.current.buffered;
        if (buf && buf.length > 0) {
          const start = buf.start(0);
          const cur = videoRef.current.currentTime;
          if (cur - start > 35.0 && typeof jmuxerRef.current.clearBuffer === 'function') {
            jmuxerRef.current.clearBuffer();
          }
        }
      } catch (e) { }
    }, 5000);
    return () => clearInterval(pruneTimer);
  }, [id]);

  const pendingMoveRef = useRef<{ x: number; y: number; width: number; height: number } | null>(null);
  const moveRafRef = useRef<number | null>(null);
  const lastMoveSentAtRef = useRef<number>(0);
  const lastSentPosRef = useRef<{ x: number; y: number; width: number; height: number } | null>(null);
  const pendingUpTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingUpPayloadRef = useRef<{ x: number; y: number; width: number; height: number } | null>(null);
  const activeTouchIdRef = useRef<number | null>(null);
  const lastNativeTouchAtRef = useRef<number>(0);
  const canControlRef = useRef<boolean>(canControl);
  canControlRef.current = canControl;
  const getDeviceCoordsRef = useRef(getDeviceCoords);
  getDeviceCoordsRef.current = getDeviceCoords;
  const sendBinaryTouchRef = useRef(sendBinaryTouch);
  sendBinaryTouchRef.current = sendBinaryTouch;

  // Flush any scheduled smooth-release UP immediately if a new finger/mouse DOWN starts
  const flushPendingRelease = () => {
    if (pendingUpTimerRef.current !== null) {
      clearTimeout(pendingUpTimerRef.current);
      pendingUpTimerRef.current = null;
    }
    if (pendingUpPayloadRef.current) {
      const up = pendingUpPayloadRef.current;
      pendingUpPayloadRef.current = null;
      sendBinaryTouchRef.current(1, up.x, up.y, up.width, up.height);
    }
  };

  // Release finger/mouse at 0ms immediately at exact settled position (zero setTimeout delay, zero backwards lift jitter)
  const releaseGestureSmoothly = (wasDragging: boolean, fallbackPos: { x: number; y: number; width?: number; height?: number }) => {
    const settled = (wasDragging && lastSentPosRef.current) ? lastSentPosRef.current : fallbackPos;
    const upPos = {
      x: settled.x,
      y: settled.y,
      width: settled.width || lastSentPosRef.current?.width || streamDimensions?.width || device?.screen_width || 720,
      height: settled.height || lastSentPosRef.current?.height || streamDimensions?.height || device?.screen_height || 1600,
    };
    sendBinaryTouchRef.current(1, upPos.x, upPos.y, upPos.width, upPos.height);
  };

  const releaseGestureSmoothlyRef = useRef(releaseGestureSmoothly);
  releaseGestureSmoothlyRef.current = releaseGestureSmoothly;

  // Direct Native TouchEvent Pipeline (ws-scrcpy style): bypasses React synthetic events & rAF wait completely
  // so mobile finger taps, scrolls, and fast swipes have 0ms dispatch latency — identical to or faster than desktop mouse!
  useEffect(() => {
    const el = overlayRef.current;
    if (!el) return;

    const findTrackedTouch = (list: TouchList): Touch | null => {
      const idToFind = activeTouchIdRef.current;
      if (idToFind === null) return list.length > 0 ? list[0] : null;
      for (let i = 0; i < list.length; i++) {
        if (list[i].identifier === idToFind) return list[i];
      }
      return null;
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
      lastNativeTouchAtRef.current = performance.now();
      if (!canControlRef.current) return;
      if (activeTouchIdRef.current !== null) return;
      const touch = e.changedTouches[0] || e.touches[0];
      if (!touch) return;

      flushPendingRelease();
      cachedRectRef.current = el.getBoundingClientRect();
      const coords = getDeviceCoordsRef.current(touch.clientX, touch.clientY);
      if (!coords) return;

      activeTouchIdRef.current = touch.identifier;
      pointerDownPosRef.current = {
        x: coords.x,
        y: coords.y,
        clientX: touch.clientX,
        clientY: touch.clientY,
        time: performance.now(),
      };
      lastKnownPosRef.current = { x: coords.x, y: coords.y };
      lastSentPosRef.current = coords;
      isPointerDraggingRef.current = false;
      pendingMoveRef.current = null;
      lastMoveSentAtRef.current = 0;

      // Immediate 0ms AMOTION_EVENT_ACTION_DOWN
      sendBinaryTouchRef.current(0, coords.x, coords.y, coords.width, coords.height);
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
      lastNativeTouchAtRef.current = performance.now();
      if (!canControlRef.current || activeTouchIdRef.current === null || !pointerDownPosRef.current) return;

      const touch = findTrackedTouch(e.changedTouches) || findTrackedTouch(e.touches);
      if (!touch) return;

      const coords = getDeviceCoordsRef.current(touch.clientX, touch.clientY);
      if (!coords) return;
      lastKnownPosRef.current = { x: coords.x, y: coords.y };

      const now = performance.now();
      const prevSent = lastSentPosRef.current;
      // 0ms immediate first move, then steady 60Hz (16ms) cadence paired with Host PC smooth velocity pacer
      if (!isPointerDraggingRef.current || (now - lastMoveSentAtRef.current >= 16 && (!prevSent || Math.abs(prevSent.x - coords.x) >= 2 || Math.abs(prevSent.y - coords.y) >= 2))) {
        isPointerDraggingRef.current = true;
        lastMoveSentAtRef.current = now;
        lastSentPosRef.current = coords;
        sendBinaryTouchRef.current(2, coords.x, coords.y, coords.width, coords.height);
      }
    };

    const finishNativeTouch = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
      lastNativeTouchAtRef.current = performance.now();
      if (activeTouchIdRef.current === null) return;

      const touch = findTrackedTouch(e.changedTouches);
      if (!touch && e.touches.length > 0 && findTrackedTouch(e.touches)) return;

      if (canControlRef.current && pointerDownPosRef.current) {
        const endCoords = touch ? getDeviceCoordsRef.current(touch.clientX, touch.clientY) : null;
        const fallbackPos = endCoords || lastSentPosRef.current || { x: pointerDownPosRef.current.x, y: pointerDownPosRef.current.y };
        releaseGestureSmoothlyRef.current(false, fallbackPos);
      }

      activeTouchIdRef.current = null;
      pointerDownPosRef.current = null;
      lastKnownPosRef.current = null;
      lastSentPosRef.current = null;
      isPointerDraggingRef.current = false;
      pendingMoveRef.current = null;
      cachedRectRef.current = null;
    };

    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', finishNativeTouch, { passive: false });
    el.addEventListener('touchcancel', finishNativeTouch, { passive: false });
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', finishNativeTouch);
      el.removeEventListener('touchcancel', finishNativeTouch);
    };
  }, []);

  // Desktop Mouse / Pen 1:1 Pointer Handler (touch is handled natively above at 0ms with zero double-firing)
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' || performance.now() - lastNativeTouchAtRef.current < 400) return;
    if (!e.isPrimary) return;
    if (e.button !== undefined && e.button !== 0) return;
    if (e.cancelable) e.preventDefault();
    if (!canControl) return;

    flushPendingRelease();
    if (overlayRef.current) {
      cachedRectRef.current = overlayRef.current.getBoundingClientRect();
      overlayRef.current.focus();
    }

    const coords = getDeviceCoords(e.clientX, e.clientY);
    if (!coords) return;

    // 2-Tap Exact On-Screen Keyboard Calibration (captures exact Q & Enter rows for this phone)
    if (oskCalStep !== 'idle') {
      const nx = coords.x / coords.width;
      const ny = coords.y / coords.height;
      if (oskCalStep === 'q') {
        oskCalQRef.current = { nx, ny };
        setOskCalStep('enter');
      } else if (oskCalStep === 'enter') {
        const qPt = oskCalQRef.current || { nx: 0.05, ny: 0.735 };
        const row1Y = qPt.ny;
        const rowStepY = Math.max(0.035, Math.min(0.10, (ny - row1Y) / 3));
        const nextCal = { row1Y, rowStepY };
        setOskCal(nextCal);
        oskCalRef.current = nextCal;
        try { localStorage.setItem(oskCalKey, JSON.stringify(nextCal)); } catch { }
        setOskCalStep('idle');
        setUseOnScreenKb(true);
        try { localStorage.setItem('vtx_osk_mode', '1'); } catch { }
      }
      return;
    }

    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch (err) { }

    activePointerIdRef.current = e.pointerId;
    pointerDownPosRef.current = {
      x: coords.x,
      y: coords.y,
      clientX: e.clientX,
      clientY: e.clientY,
      time: performance.now(),
    };
    lastKnownPosRef.current = { x: coords.x, y: coords.y };
    lastSentPosRef.current = coords;
    isPointerDraggingRef.current = false;
    pendingMoveRef.current = null;
    lastMoveSentAtRef.current = 0;
    if (moveRafRef.current !== null) {
      cancelAnimationFrame(moveRafRef.current);
      moveRafRef.current = null;
    }

    // Immediate 0ms AMOTION_EVENT_ACTION_DOWN
    sendBinaryTouch(0, coords.x, coords.y, coords.width, coords.height);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (!pointerDownPosRef.current || !canControl) return;
    if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return;
    if (e.cancelable) e.preventDefault();

    const coords = getDeviceCoords(e.clientX, e.clientY);
    if (!coords) return;
    lastKnownPosRef.current = { x: coords.x, y: coords.y };

    const now = performance.now();
    const prevSent = lastSentPosRef.current;
    // 0ms immediate first move, then steady 60Hz (16ms) cadence paired with Host PC smooth velocity pacer
    if (!isPointerDraggingRef.current || (now - lastMoveSentAtRef.current >= 16 && (!prevSent || Math.abs(prevSent.x - coords.x) >= 2 || Math.abs(prevSent.y - coords.y) >= 2))) {
      isPointerDraggingRef.current = true;
      lastMoveSentAtRef.current = now;
      lastSentPosRef.current = coords;
      sendBinaryTouch(2, coords.x, coords.y, coords.width, coords.height);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (!pointerDownPosRef.current || !canControl) return;
    if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return;
    if (e.cancelable) e.preventDefault();

    if (moveRafRef.current !== null) {
      cancelAnimationFrame(moveRafRef.current);
      moveRafRef.current = null;
    }

    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch (err) { }

    const endCoords = getDeviceCoords(e.clientX, e.clientY);
    const fallbackPos = endCoords || lastSentPosRef.current || { x: pointerDownPosRef.current.x, y: pointerDownPosRef.current.y };
    releaseGestureSmoothly(false, fallbackPos);

    activePointerIdRef.current = null;
    pointerDownPosRef.current = null;
    lastKnownPosRef.current = null;
    lastSentPosRef.current = null;
    isPointerDraggingRef.current = false;
    pendingMoveRef.current = null;
    cachedRectRef.current = null;
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return;
    if (moveRafRef.current !== null) {
      cancelAnimationFrame(moveRafRef.current);
      moveRafRef.current = null;
    }
    if (pointerDownPosRef.current && canControl) {
      const wasDragging = isPointerDraggingRef.current;
      const fallbackPos = lastSentPosRef.current || { x: pointerDownPosRef.current.x, y: pointerDownPosRef.current.y };
      releaseGestureSmoothly(wasDragging, fallbackPos);
    }
    activePointerIdRef.current = null;
    pendingMoveRef.current = null;
    pointerDownPosRef.current = null;
    lastKnownPosRef.current = null;
    lastSentPosRef.current = null;
    isPointerDraggingRef.current = false;
    cachedRectRef.current = null;
  };

  // Global release handler: ensures desktop mouse touch_up releases cleanly at settled position (never snapping back)
  useEffect(() => {
    const onGlobalPointerUp = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || activeTouchIdRef.current !== null) return;
      if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return;
      if (moveRafRef.current !== null) {
        cancelAnimationFrame(moveRafRef.current);
        moveRafRef.current = null;
      }
      if (pointerDownPosRef.current && canControl) {
        const wasDragging = isPointerDraggingRef.current;
        const fallbackPos = lastSentPosRef.current || { x: pointerDownPosRef.current.x, y: pointerDownPosRef.current.y };
        releaseGestureSmoothlyRef.current(wasDragging, fallbackPos);
        activePointerIdRef.current = null;
        pointerDownPosRef.current = null;
        lastKnownPosRef.current = null;
        lastSentPosRef.current = null;
        isPointerDraggingRef.current = false;
        cachedRectRef.current = null;
        pendingMoveRef.current = null;
      }
    };
    window.addEventListener('pointerup', onGlobalPointerUp);
    window.addEventListener('pointercancel', onGlobalPointerUp);
    return () => {
      window.removeEventListener('pointerup', onGlobalPointerUp);
      window.removeEventListener('pointercancel', onGlobalPointerUp);
    };
  }, [canControl]);

  // Map physical PC keyboard keys to touch taps on the phone's portrait QWERTY on-screen keyboard (Gboard/AOSP layout)
  const tapOnScreenKey = (rawKey: string): boolean => {
    const deviceWidth = streamDimensions?.width || videoRef.current?.videoWidth || device?.screen_width || 720;
    const deviceHeight = streamDimensions?.height || videoRef.current?.videoHeight || device?.screen_height || 1600;
    if (deviceWidth > deviceHeight) return false; // Portrait QWERTY only; fall back in landscape

    const row1 = 'qwertyuiop';
    const row2 = 'asdfghjkl';
    const row3 = 'zxcvbnm';

    // Default calibrated for 20:9 Android Gboard with 3-button nav bar (keeps Row 4 Spacebar safely above Home button):
    // Row 1 (q..p) = 0.695, Row 2 (a..l) = 0.758, Row 3 (z..m / Backspace) = 0.821, Row 4 (Space / Enter) = 0.884
    const cal = oskCalRef.current;
    const r1Y = cal ? cal.row1Y : 0.695;
    const rStep = cal ? cal.rowStepY : 0.063;
    const r2Y = r1Y + rStep;
    const r3Y = r1Y + rStep * 2;
    const r4Y = Math.min(0.92, r1Y + rStep * 3);

    const lookupPos = (k: string): { nx: number; ny: number } | null => {
      if (k === 'Backspace') return { nx: 0.915, ny: r3Y };
      if (k === 'Enter') return { nx: 0.905, ny: r4Y };
      if (k === ' ') return { nx: 0.50, ny: r4Y };
      if (k === ',') return { nx: 0.22, ny: r4Y };
      if (k === '.') return { nx: 0.78, ny: r4Y };
      if (k === 'Shift') return { nx: 0.08, ny: r3Y };
      const i1 = row1.indexOf(k);
      if (i1 !== -1) return { nx: 0.05 + i1 * 0.10, ny: r1Y };
      const i2 = row2.indexOf(k);
      if (i2 !== -1) return { nx: 0.10 + i2 * 0.10, ny: r2Y };
      const i3 = row3.indexOf(k);
      if (i3 !== -1) return { nx: 0.20 + i3 * 0.10, ny: r3Y };
      return null;
    };

    const isUpperAlpha = rawKey.length === 1 && rawKey >= 'A' && rawKey <= 'Z';
    const targetPos = lookupPos(isUpperAlpha ? rawKey.toLowerCase() : rawKey);
    if (!targetPos) return false;

    const enqueueTap = (nx: number, ny: number) => {
      const x = Math.round(nx * deviceWidth);
      const y = Math.round(ny * deviceHeight);
      oskQueueRef.current = oskQueueRef.current.then(
        () =>
          new Promise<void>((resolve) => {
            sendBinaryTouchRef.current(0, x, y, deviceWidth, deviceHeight);
            setTimeout(() => {
              sendBinaryTouchRef.current(1, x, y, deviceWidth, deviceHeight);
              setTimeout(resolve, 18);
            }, 28);
          })
      );
    };

    if (isUpperAlpha) {
      const shiftPos = lookupPos('Shift')!;
      enqueueTap(shiftPos.nx, shiftPos.ny);
    }
    enqueueTap(targetPos.nx, targetPos.ny);
    return true;
  };

  const toggleOnScreenKb = (e?: React.MouseEvent<HTMLButtonElement>) => {
    // Blur button immediately so pressing Space or Enter NEVER re-triggers the toggle button!
    if (e?.currentTarget) {
      try { e.currentTarget.blur(); } catch { }
    }
    setUseOnScreenKb((prev) => {
      const next = !prev;
      try { localStorage.setItem('vtx_osk_mode', next ? '1' : '0'); } catch { }
      return next;
    });
    setTimeout(() => {
      try { overlayRef.current?.focus(); } catch { }
    }, 0);
  };

  // Physical external computer keyboard typing listener:
  // Strictly gated by the Side Controls On-Screen Keyboard toggle — when OFF, typing is disabled;
  // when ON, all keystrokes strictly tap the phone's on-screen QWERTY keyboard (no direct text injection).
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (!canControl || !useOnScreenKbRef.current) return;

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          target.closest('input, textarea, [contenteditable="true"]'))
      ) {
        return; // Allow typing in local web inputs
      }

      if (e.key === 'Backspace') {
        e.preventDefault();
        e.stopPropagation();
        tapOnScreenKey('Backspace');
      } else if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        tapOnScreenKey('Enter');
      } else if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        tapOnScreenKey(' ');
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        tapOnScreenKey(e.key);
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown, true);
    if (overlayRef.current) {
      overlayRef.current.focus();
    }

    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown, true);
    };
  }, [canControl, id, shareDeviceId, streamDimensions, device]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    // Handled by global capture listener above
  };

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen();
      setIsFullscreen(true);
    } else {
      document.exitFullscreen();
      setIsFullscreen(false);
    }
  };

  return (
    <div
      ref={containerRef}
      style={{ touchAction: 'none' }}
      className={`${isPublicShare ? 'min-h-screen bg-gray-950 p-2 md:p-4' : 'h-full'} flex flex-col space-y-2 md:space-y-4 select-none`}
    >
      {/* Top Controls Bar: Responsive on mobile & desktop */}
      <div className="flex flex-wrap items-center justify-between gap-2 md:gap-4 p-2.5 md:p-4 bg-gray-900/90 border border-gray-800 rounded-xl md:rounded-2xl backdrop-blur shrink-0">
        <div className="flex items-center gap-2 md:gap-3">
          {isPublicShare ? (
            <div className="p-1.5 md:p-2 rounded-lg md:rounded-xl bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">
              <Smartphone className="h-4 w-4" />
            </div>
          ) : (
            <button
              onClick={() => navigate('/devices')}
              className="p-1.5 md:p-2 rounded-lg md:rounded-xl bg-gray-800 text-gray-300 hover:text-white transition"
              title="Back to Devices"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <div>
            <h2 className="text-sm md:text-base font-bold text-white flex items-center gap-2">
              <span className="truncate max-w-[140px] md:max-w-none">{device?.device_name || 'Android Device'}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${status === 'connected'
                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                  : 'bg-red-500/10 text-red-400 border-red-500/30'
                  }`}
              >
                {status}
              </span>
            </h2>
            <div className="hidden md:flex text-xs text-gray-400 items-center gap-1.5 flex-wrap">
              <span>{device?.manufacturer} {device?.model} • Android {device?.android_version}</span>
              {device?.adb_serial && (
                <>
                  <span>•</span>
                  <span className="font-mono text-emerald-400 font-bold bg-emerald-950/40 px-1.5 py-0.5 rounded border border-emerald-500/30 select-all">
                    SN: {device.adb_serial}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Status Indicators & Action Buttons */}
        <div className="flex items-center gap-1.5 md:gap-3 text-xs">
          <div className="flex items-center gap-1 md:gap-1.5 px-2 md:px-2.5 py-1 rounded-lg bg-gray-800/80 border border-gray-700/60 text-gray-300 text-[10px] md:text-xs">
            <Radio className="h-3.5 w-3.5 text-emerald-400 animate-pulse" />
            <span ref={fpsTextRef}>{fps} FPS</span>
            <span className="text-gray-500">|</span>
            <span ref={latencyTextRef}>{latency}ms</span>
            <span className="text-gray-500">|</span>
            <span className="text-emerald-400 font-bold">
              HOST DIRECT
            </span>
          </div>

          <div className="hidden md:flex items-center gap-1 bg-gray-800/80 border border-gray-700/60 rounded-lg p-0.5 text-xs">
            {(['high', 'medium', 'low'] as const).map((q) => (
              <button
                key={q}
                onClick={() => handleQualityChange(q)}
                className={`px-2 py-0.5 rounded uppercase text-[10px] font-semibold transition ${quality === q ? 'bg-indigo-600 text-white' : 'text-gray-400 hover:text-gray-200'
                  }`}
              >
                {q}
              </button>
            ))}
          </div>

          <button
            onClick={toggleAudio}
            className={`flex items-center gap-1.5 px-2 md:px-3 py-1 md:py-1.5 rounded-lg text-xs font-semibold transition ${!isMuted
              ? 'bg-blue-600/30 text-blue-400 border border-blue-500/40 shadow-lg shadow-blue-500/20'
              : 'bg-gray-800 text-gray-400 hover:text-gray-200 border border-gray-700'
              }`}
            title={isMuted ? 'Click to Enable Audio' : 'Click to Mute Audio'}
          >
            {!isMuted ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{!isMuted ? 'Audio: LIVE' : 'Audio: MUTED'}</span>
          </button>

          <button
            onClick={refreshStream}
            className="p-1 md:px-2.5 md:py-1.5 rounded-lg bg-gray-800 hover:bg-cyan-600/20 text-cyan-400 border border-gray-700 hover:border-cyan-500/40 transition active:scale-95"
            title="Refresh Stream Now"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <button
            onClick={toggleFullscreen}
            className="p-1.5 rounded-lg bg-gray-800 text-gray-300 hover:text-white border border-gray-700"
            title="Fullscreen"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Screen Viewer Centerpiece: Full-bleed edge-to-edge on mobile (ws-scrcpy layout), centered on desktop */}
      <div className="flex-1 flex items-center justify-center p-0 md:p-3 relative min-h-0 w-full overflow-hidden">
        <div ref={viewportWrapperRef} className="flex-1 h-full min-w-0 min-h-0 flex items-center justify-center">
        {/* Device Container: Computed exact fitted box so it always fills viewport cleanly (never PiP-sized) */}
        <div
          style={(() => {
            const targetW = streamDimensions?.width || videoRef.current?.videoWidth || device?.screen_width || 720;
            const targetH = streamDimensions?.height || videoRef.current?.videoHeight || device?.screen_height || 1600;
            const aspect = targetW > 0 && targetH > 0 ? targetW / targetH : 9 / 19.5;
            if (viewportSize.w > 0 && viewportSize.h > 0) {
              if (viewportSize.w / viewportSize.h > aspect) {
                const h = viewportSize.h;
                const w = Math.floor(h * aspect);
                return { width: `${w}px`, height: `${h}px`, touchAction: 'none' as const };
              }
              const w = viewportSize.w;
              const h = Math.floor(w / aspect);
              return { width: `${w}px`, height: `${h}px`, touchAction: 'none' as const };
            }
            return { aspectRatio: `${targetW} / ${targetH}`, height: '100%', maxHeight: '100%', maxWidth: '100%', touchAction: 'none' as const };
          })()}
          className="relative rounded-none md:rounded-3xl bg-black border-0 md:border-4 md:border-gray-800 shadow-2xl overflow-hidden flex items-center justify-center"
        >
          {/* Hardware Accelerated ws-scrcpy Video Player */}
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            disablePictureInPicture
            disableRemotePlayback
            controlsList="nodownload noplaybackrate nofullscreen"
            onLoadedMetadata={() => {
              if (videoRef.current?.videoWidth && videoRef.current?.videoHeight) {
                setStreamDimensions({
                  width: videoRef.current.videoWidth,
                  height: videoRef.current.videoHeight,
                });
              }
            }}
            onResize={() => {
              if (videoRef.current?.videoWidth && videoRef.current?.videoHeight) {
                setStreamDimensions({
                  width: videoRef.current.videoWidth,
                  height: videoRef.current.videoHeight,
                });
              }
            }}
            className="w-full h-full object-fill pointer-events-none select-none"
          />

          {/* Fallback Canvas */}
          <canvas
            ref={canvasRef}
            width={streamDimensions?.width || device?.screen_width || 720}
            height={streamDimensions?.height || device?.screen_height || 1600}
            className="hidden"
          />

          {/* 2-Tap Keyboard Calibration Prompt */}
          {oskCalStep !== 'idle' && (
            <div className="absolute top-3 left-2 right-2 z-30 pointer-events-none flex justify-center">
              <div className="px-3 py-1.5 rounded-xl bg-amber-500/95 text-gray-950 text-xs font-extrabold shadow-xl text-center">
                {oskCalStep === 'q'
                  ? 'Align KB (1/2): Click the Q key on the phone keyboard'
                  : 'Align KB (2/2): Click the Enter key on the phone keyboard'}
              </div>
            </div>
          )}

          {/* Interactive touch/click gesture overlay with zero-delay Pointer Events */}
          <div
            ref={overlayRef}
            tabIndex={0}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerCancel}
            onContextMenu={(e) => e.preventDefault()}
            onKeyDown={handleKeyDown}
            style={{ touchAction: 'none', overscrollBehavior: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' }}
            className={`absolute inset-0 z-10 select-none outline-none ${canControl ? 'cursor-pointer' : 'cursor-default'}`}
          />

          {/* Pretty Printed Subscription Expired Overlay */}
          {status === 'subscription-expired' ? (
            <div className="absolute inset-0 z-30 bg-gray-950/95 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center space-y-4 animate-in fade-in zoom-in-95 duration-200">
              <div className="relative">
                <div className="absolute -inset-1 rounded-full bg-red-500/30 blur-lg animate-pulse" />
                <div className="relative h-16 w-16 rounded-2xl bg-red-950/80 border-2 border-red-500/50 flex items-center justify-center text-red-400 shadow-2xl">
                  <Lock className="h-8 w-8" />
                </div>
              </div>

              <div className="space-y-1 max-w-md">
                <span className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-red-500/20 text-red-400 border border-red-500/30 mb-1">
                  Streaming Suspended
                </span>
                <h2 className="text-xl font-extrabold text-white tracking-tight">
                  Subscription Plan Expired
                </h2>
                <p className="text-xs text-gray-300 leading-relaxed">
                  {errorMessage || 'Your monthly subscription plan is past due. Live device streaming and interactive controls are locked until your subscription is renewed.'}
                </p>
              </div>

              <div className="w-full max-w-sm p-3.5 rounded-xl bg-gray-900/90 border border-gray-800 text-left space-y-2 text-xs">
                <div className="flex items-center justify-between text-gray-400">
                  <span>Stream Status</span>
                  <span className="font-semibold text-rose-400">Blocked by Server</span>
                </div>
                <div className="flex items-center justify-between text-gray-400">
                  <span>Plan Options</span>
                  <span className="font-semibold text-white">Starter ($80) / Enterprise ($100)</span>
                </div>
                <div className="flex items-center justify-between text-gray-400">
                  <span>In-App Payment</span>
                  <span className="font-semibold text-emerald-400">Instant Paystack Unlock</span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 w-full max-w-sm pt-1">
                <button
                  onClick={() => navigate('/subscription')}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white font-bold text-xs shadow-lg shadow-indigo-600/30 flex items-center justify-center gap-2 transition transform active:scale-95"
                >
                  <CreditCard className="h-4 w-4" />
                  <span>Renew Plan Now</span>
                </button>
                <a
                  href="tel:+254706499848"
                  className="py-2.5 px-3 rounded-xl bg-gray-800 hover:bg-gray-700 text-gray-200 border border-gray-700 font-semibold text-xs flex items-center justify-center gap-1.5 transition"
                >
                  <Phone className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Support</span>
                </a>
              </div>
            </div>
          ) : status !== 'connected' && (
            <div className="absolute inset-0 z-20 bg-gray-950/80 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center space-y-3">
              <Smartphone className="h-10 w-10 text-gray-500 animate-bounce" />
              <div className="text-sm font-semibold text-gray-200">
                {status === 'connecting' ? 'Establishing scrcpy cloud stream...' : 'Device stream currently offline'}
              </div>
              <p className="text-xs text-gray-400 max-w-xs">
                {status === 'connecting'
                  ? 'Connecting to Windows agent over WebRTC video bridge...'
                  : 'Ensure your Windows agent is active and phone is attached.'}
              </p>
              {status === 'offline' && (
                <button
                  onClick={() => connectStream()}
                  className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold"
                >
                  Reconnect
                </button>
              )}
            </div>
          )}
        </div>
        </div>

        {/* Mobile Side Controls Toggle Pill: 1-tap collapse/expand */}
        <button
          onClick={() => setShowSideControls((prev) => !prev)}
          className="md:hidden absolute right-0 top-2 z-40 p-1.5 rounded-l-xl bg-gray-900/95 border-l border-y border-gray-700/80 text-gray-300 hover:text-white shadow-xl transition-all active:scale-95 flex items-center justify-center"
          title={showSideControls ? 'Hide Side Controls' : 'Show Side Controls'}
        >
          {showSideControls ? <ChevronRight className="h-3.5 w-3.5 text-cyan-400" /> : <ChevronLeft className="h-3.5 w-3.5 text-gray-300" />}
        </button>

        {/* Slim ws-scrcpy Hardware Toolbar: Docked right-edge strip on both mobile & desktop */}
        <div
          className={`${showSideControls ? 'flex' : 'hidden md:flex'
            } shrink-0 md:ml-4 z-30 flex flex-col items-center justify-center gap-1 md:gap-2 p-1 md:p-2 bg-black/95 md:bg-gray-900/95 md:backdrop-blur-md md:rounded-2xl border-l md:border border-gray-800/80 shadow-2xl h-full md:h-auto overflow-y-auto`}
        >
          {/* Power: Wake / Sleep Screen */}
          <button
            onClick={() => {
              sendInput('power');
              setTimeout(refreshStream, 250);
            }}
            disabled={!canControl}
            className="p-2 md:p-2.5 rounded-xl hover:bg-rose-500/20 text-rose-400 hover:text-rose-300 transition active:scale-90 active:bg-rose-500/30"
            title="Power (Wake / Sleep Screen)"
          >
            <Power className="h-4 w-4 md:h-5 md:w-5" />
          </button>

          {/* Volume Up */}
          <button
            onClick={() => sendInput('volume_up')}
            disabled={!canControl}
            className="p-2 md:p-2.5 rounded-xl hover:bg-emerald-500/20 text-emerald-400 hover:text-emerald-300 transition active:scale-90 active:bg-emerald-500/30"
            title="Volume Up"
          >
            <Volume2 className="h-4 w-4 md:h-5 md:w-5" />
          </button>

          {/* Volume Down */}
          <button
            onClick={() => sendInput('volume_down')}
            disabled={!canControl}
            className="p-2 md:p-2.5 rounded-xl hover:bg-emerald-500/20 text-emerald-400 hover:text-emerald-300 transition active:scale-90 active:bg-emerald-500/30"
            title="Volume Down"
          >
            <Volume1 className="h-4 w-4 md:h-5 md:w-5" />
          </button>

          <div className="w-4 h-[1px] bg-gray-700/80 my-0.5"></div>

          {/* Recent Apps */}
          <button
            onClick={() => sendInput('recents')}
            disabled={!canControl}
            className="p-2 md:p-2.5 rounded-xl hover:bg-purple-500/20 text-purple-400 hover:text-purple-300 transition active:scale-90 active:bg-purple-500/30"
            title="Recent Apps (Overview)"
          >
            <Layers className="h-4 w-4 md:h-5 md:w-5" />
          </button>

          {/* Home */}
          <button
            onClick={() => sendInput('home')}
            disabled={!canControl}
            className="p-2 md:p-2.5 rounded-xl hover:bg-blue-500/20 text-blue-400 hover:text-blue-300 transition active:scale-90 active:bg-blue-500/30"
            title="Home Screen"
          >
            <Circle className="h-4 w-4 md:h-5 md:w-5" />
          </button>

          {/* Back */}
          <button
            onClick={() => sendInput('back')}
            disabled={!canControl}
            className="p-2 md:p-2.5 rounded-xl hover:bg-amber-500/20 text-amber-400 hover:text-amber-300 transition active:scale-90 active:bg-amber-500/30"
            title="Back"
          >
            <ArrowLeft className="h-4 w-4 md:h-5 md:w-5" />
          </button>

          <div className="w-4 h-[1px] bg-gray-700/80 my-0.5"></div>

          {/* On-Screen Keyboard Typing Toggle (ONLY keyboard mode: ON = PC keyboard taps phone QWERTY, OFF = PC typing disabled) */}
          <button
            onClick={toggleOnScreenKb}
            disabled={!canControl}
            className={`relative p-2 md:p-2.5 rounded-xl transition active:scale-90 ${useOnScreenKb
              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 shadow-md shadow-emerald-500/20'
              : 'hover:bg-gray-800 text-gray-400 hover:text-gray-200'
              }`}
            title={useOnScreenKb ? 'On-Screen Keyboard: ON (PC keys tap phone QWERTY — click to turn OFF)' : 'On-Screen Keyboard: OFF (click to turn ON PC keyboard typing)'}
          >
            <Keyboard className="h-4 w-4 md:h-5 md:w-5" />
            <span
              className={`absolute top-1 right-1 h-2 w-2 rounded-full ${useOnScreenKb ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]' : 'bg-gray-600'}`}
            />
          </button>

          {/* 2-Tap Exact Keyboard Alignment Calibration (saved per phone) */}
          {useOnScreenKb && (
            <button
              onClick={() => setOskCalStep((prev) => (prev === 'idle' ? 'q' : 'idle'))}
              disabled={!canControl}
              className={`p-1.5 md:p-2 rounded-xl text-[10px] font-bold transition active:scale-90 ${oskCalStep !== 'idle'
                ? 'bg-amber-500/25 text-amber-300 border border-amber-500/50 animate-pulse'
                : 'hover:bg-gray-800 text-gray-400 hover:text-amber-300'
                }`}
              title="Align Keyboard (2 taps: Q then Enter) so every letter hits exact key on this phone"
            >
              <Sliders className="h-3.5 w-3.5 md:h-4 md:w-4" />
            </button>
          )}

          {/* Rotate Orientation: instant 2-way toggle (Portrait <-> Landscape) */}
          <button
            onClick={() => {
              sendInput('rotate');
            }}
            disabled={!canControl}
            className="p-2 md:p-2.5 rounded-xl hover:bg-indigo-500/20 text-indigo-400 hover:text-indigo-300 transition active:scale-90 active:bg-indigo-500/30"
            title="Rotate Screen Orientation"
          >
            <RotateCw className="h-4 w-4 md:h-5 md:w-5" />
          </button>

          <div className="w-4 h-[1px] bg-gray-700/80 my-0.5"></div>

          {/* Direction B: Remote Mic Transmit (PC Mic -> Phone Audio) */}
          <button
            onClick={toggleMicTransmission}
            disabled={!canControl}
            className={`p-2 md:p-2.5 rounded-xl transition active:scale-90 relative ${isMicTransmitting
              ? 'bg-emerald-500/30 text-emerald-300 ring-2 ring-emerald-500/50 shadow-lg shadow-emerald-500/20'
              : 'hover:bg-emerald-500/20 text-emerald-400 hover:text-emerald-300'
              }`}
            title={isMicTransmitting ? 'Transmitting PC Mic (Click to Stop)' : 'Transmit PC Mic to Phone (WhatsApp Voice & Surveys)'}
          >
            {isMicTransmitting ? (
              <Mic className="h-4 w-4 md:h-5 md:w-5 animate-pulse text-emerald-400" />
            ) : (
              <MicOff className="h-4 w-4 md:h-5 md:w-5" />
            )}
            {isMicTransmitting && (
              <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
              </span>
            )}
          </button>

          {/* Direction B: Inject Photo to Camera (KYC Selfies & Receipts) */}
          <button
            onClick={() => setShowCameraModal(true)}
            disabled={!canControl}
            className="p-2 md:p-2.5 rounded-xl hover:bg-amber-500/20 text-amber-400 hover:text-amber-300 transition active:scale-90 active:bg-amber-500/30 relative"
            title="Inject Photo to Camera / Gallery (KYC & Selfies)"
          >
            <Camera className="h-4 w-4 md:h-5 md:w-5" />
            {cameraInjectStatus === 'success' && (
              <span className="absolute -top-1 -right-1 flex h-2 w-2 rounded-full bg-emerald-400"></span>
            )}
          </button>

          {/* Direction B: Live Face Optical Stream (WhatsApp Video & Face Liveness) */}
          <button
            onClick={showOpticalVideoModal ? stopWebcamOpticalFeed : startWebcamOpticalFeed}
            disabled={!canControl}
            className={`p-2 md:p-2.5 rounded-xl transition active:scale-90 ${showOpticalVideoModal
              ? 'bg-purple-500/30 text-purple-300 ring-2 ring-purple-500/50 shadow-lg shadow-purple-500/20'
              : 'hover:bg-purple-500/20 text-purple-400 hover:text-purple-300'
              }`}
            title="Live Face Optical Stream (WhatsApp Video Calls & Liveness)"
          >
            <Video className="h-4 w-4 md:h-5 md:w-5" />
          </button>

          <div className="w-4 h-[1px] bg-gray-700/80 my-0.5"></div>

          {/* Refresh Stream */}
          <button
            onClick={refreshStream}
            className={`p-2 md:p-2.5 rounded-xl transition active:scale-90 ${isRefreshingStream
              ? 'bg-cyan-500/30 text-cyan-200 ring-2 ring-cyan-400/50'
              : 'hover:bg-cyan-500/20 text-cyan-400 hover:text-cyan-300 active:bg-cyan-500/30'
              }`}
            title="Refresh Stream Now"
          >
            <RotateCcw className={`h-4 w-4 md:h-5 md:w-5 ${isRefreshingStream ? 'animate-spin' : ''}`} />
          </button>

          {/* Reboot Device */}
          <button
            onClick={handleRebootDevice}
            disabled={!canControl}
            className="p-2 md:p-2.5 rounded-xl hover:bg-red-500/20 text-red-400 hover:text-red-300 transition active:scale-90 active:bg-red-500/30"
            title="Reboot Android Device"
          >
            <RefreshCw className="h-4 w-4 md:h-5 md:w-5" />
          </button>
        </div>
      </div>

      {/* MODAL 1: Camera Photo Injector (Direction B: Photo/Receipt/Selfie) */}
      {showCameraModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-md p-6 shadow-2xl relative text-left">
            <button
              onClick={() => setShowCameraModal(false)}
              className="absolute top-4 right-4 text-gray-400 hover:text-white p-1 rounded-lg hover:bg-gray-800 transition"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="flex items-center space-x-3 mb-4">
              <div className="p-3 bg-amber-500/20 rounded-xl text-amber-400">
                <Camera className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">Inject Photo to Phone Camera</h3>
                <p className="text-xs text-gray-400">Pushes directly to /sdcard/DCIM/Camera with zero EXIF leaks</p>
              </div>
            </div>

            <div className="space-y-4">
              <div className="border-2 border-dashed border-gray-700 hover:border-amber-500/50 rounded-xl p-6 text-center transition cursor-pointer relative bg-gray-950/50">
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleInjectPhoto(file);
                  }}
                  className="absolute inset-0 opacity-0 cursor-pointer"
                />
                <div className="flex flex-col items-center space-y-2">
                  <Upload className="h-8 w-8 text-amber-400" />
                  <span className="text-sm font-medium text-gray-300">Click or drag & drop photo here</span>
                  <span className="text-[11px] text-gray-500">Selfie, ID card, or receipt (JPG, PNG, WebP)</span>
                </div>
              </div>

              {/* Status / Feedback message */}
              {cameraInjectStatus !== 'idle' && (
                <div
                  className={`p-3 rounded-xl text-xs font-medium flex items-center space-x-2 ${cameraInjectStatus === 'uploading'
                    ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                    : cameraInjectStatus === 'success'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : 'bg-red-500/20 text-red-300 border border-red-500/30'
                    }`}
                >
                  {cameraInjectStatus === 'success' ? (
                    <Check className="h-4 w-4 text-emerald-400 shrink-0" />
                  ) : (
                    <div className="h-2 w-2 rounded-full bg-current animate-pulse shrink-0"></div>
                  )}
                  <span>{cameraInjectMsg}</span>
                </div>
              )}

              <div className="bg-gray-950/80 rounded-xl p-3 text-[11px] text-gray-400 space-y-1 border border-gray-800">
                <p className="font-semibold text-gray-300 flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 text-emerald-400" /> Automatic Stealth Sanitization Active:
                </p>
                <p>• All PC GPS and computer timezone metadata is stripped in your browser.</p>
                <p>• Pushed directly to Android's camera album and indexed by MediaScanner.</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Live Face Optical Stream (WhatsApp Video & Face Liveness) */}
      {showOpticalVideoModal && (
        <div className="fixed bottom-6 right-6 z-50 w-72 md:w-80 bg-gray-950 border-2 border-purple-500/60 rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
          <div className="bg-purple-950/80 px-4 py-2.5 flex items-center justify-between border-b border-purple-800/50">
            <div className="flex items-center space-x-2">
              <span className="flex h-2 w-2 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500"></span>
              </span>
              <span className="text-xs font-bold text-purple-200">Live Face Optical Feed</span>
            </div>
            <button
              onClick={stopWebcamOpticalFeed}
              className="text-purple-300 hover:text-white p-1 rounded-lg hover:bg-purple-900/50 transition"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="relative aspect-[3/4] bg-black overflow-hidden flex items-center justify-center">
            <video
              ref={webcamVideoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover -scale-x-100"
            />
            {/* Liveness Alignment Face Oval Guide */}
            <div className="absolute inset-x-8 inset-y-10 border-2 border-dashed border-purple-400/50 rounded-[50%] pointer-events-none flex items-center justify-center">
              <span className="text-[10px] text-purple-300/80 bg-black/60 px-2 py-0.5 rounded-full font-medium">
                Align Face Here
              </span>
            </div>
          </div>

          <div className="p-2.5 bg-gray-900/90 text-[11px] text-gray-400 border-t border-gray-800 text-center">
            Position phone front camera towards this feed for live KYC / WhatsApp video calls.
          </div>
        </div>
      )}
    </div>
  );
};
