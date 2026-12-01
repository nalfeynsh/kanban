import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Room, RoomEvent, Track, VideoPresets } from 'livekit-client';
import {
  AlertTriangle,
  ArrowLeft,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  PhoneOff,
  Sparkles,
  UserRoundX,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  Waves,
  X,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import { apiUrl } from '../lib/appConfig';
import { createRnnoiseProcessor } from '../lib/rnnoiseProcessor';

function initials(name) {
  return String(name || '?')
    .trim()
    .slice(0, 1)
    .toUpperCase();
}

function VideoTrack({ track, muted = false, className = '' }) {
  const ref = useRef(null);

  useEffect(() => {
    const element = ref.current;
    if (!element || !track) return undefined;
    track.attach(element);
    return () => {
      track.detach(element);
    };
  }, [track]);

  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      controls={false}
      disablePictureInPicture
      disableRemotePlayback
      className={`vks-video ${className}`}
    />
  );
}

function AudioTrack({ track, volume = 1 }) {
  const ref = useRef(null);

  useEffect(() => {
    const element = ref.current;
    if (!element || !track) return undefined;
    track.attach(element);
    return () => {
      track.detach(element);
    };
  }, [track]);

  useEffect(() => {
    if (typeof track?.setVolume !== 'function') return;
    track.setVolume(Math.max(0, Math.min(1, volume)));
  }, [track, volume]);

  return <audio ref={ref} autoPlay />;
}

function ParticipantTile({
  participant,
  local = false,
  volume = 1,
  onVolumeChange,
  canModerate = false,
  onMute,
  large = false,
  speaking = false,
}) {
  const tileRef = useRef(null);
  const [controlsOpen, setControlsOpen] = useState(false);
  const camera = participant?.getTrackPublication(Track.Source.Camera)?.videoTrack;
  const screen = participant?.getTrackPublication(Track.Source.ScreenShare)?.videoTrack;
  const video = screen || camera;
  const name = participant?.name || participant?.identity || (local ? 'Вы' : 'Участник');
  const muted = participant?.getTrackPublication(Track.Source.Microphone)?.isMuted;

  const toggleFullscreen = async () => {
    const element = tileRef.current;
    if (!element) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await element.requestFullscreen();
      }
    } catch {
      // Браузер может запретить fullscreen без жеста — просто игнорируем.
    }
  };

  return (
    <div
      ref={tileRef}
      className={`group relative min-h-0 overflow-hidden rounded-2xl border bg-slate-950/80 ${
        speaking ? 'border-emerald-400/80 ring-2 ring-emerald-400/25' : 'border-white/10'
      } ${large ? 'h-full' : ''}`}
    >
      {video ? (
        <VideoTrack track={video} muted={local} className="h-full w-full object-contain" />
      ) : (
        <div className="flex h-full min-h-36 items-center justify-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-indigo-500/20 text-lg font-bold text-indigo-200">
            {initials(name)}
          </span>
        </div>
      )}

      <span className="absolute bottom-2 left-2 max-w-[70%] truncate rounded-md bg-slate-950/70 px-2 py-1 text-[0.65rem] font-medium text-white">
        {name} {local ? '· вы' : ''} {muted ? '· микрофон выключен' : ''}
      </span>

      {screen && (
        <span className="absolute top-2 left-2 rounded-md bg-sky-500/80 px-1.5 py-0.5 text-[0.55rem] font-semibold text-white">
          экран
        </span>
      )}

      <button
        type="button"
        onClick={toggleFullscreen}
        className="absolute top-2 right-2 rounded-lg bg-slate-950/70 p-1.5 text-white/80 opacity-0 transition-opacity hover:bg-slate-900 hover:text-white group-hover:opacity-100"
        title="На весь экран"
        aria-label="Открыть видео на весь экран"
      >
        <Maximize2 size={15} />
      </button>

      {!local && (
        <div className="absolute right-2 bottom-2 flex items-center gap-1">
          <button
            type="button"
            onClick={() => setControlsOpen((value) => !value)}
            className="rounded-lg bg-slate-950/70 p-1.5 text-white/80 hover:bg-slate-900 hover:text-white"
            title="Звук участника"
            aria-label="Настроить звук участника"
          >
            {volume > 0 ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </button>
          {canModerate && (
            <button
              type="button"
              onClick={onMute}
              className="rounded-lg bg-slate-950/70 p-1.5 text-rose-300 hover:bg-rose-500/20 hover:text-rose-100"
              title="Выключить микрофон участнику. Он сможет включить его снова."
              aria-label="Выключить микрофон участнику"
            >
              <UserRoundX size={15} />
            </button>
          )}
          {controlsOpen && (
            <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-slate-950/95 px-2 py-1.5 shadow-xl">
              <input
                type="range"
                min="0"
                max="100"
                value={Math.round(volume * 100)}
                onChange={(event) => onVolumeChange?.(Number(event.target.value) / 100)}
                className="h-1 w-20 accent-sky-400"
                aria-label="Громкость участника"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function backgroundDataUrl(mode) {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const sky = ctx.createLinearGradient(0, 0, 0, 720);

  if (mode === 'office') {
    sky.addColorStop(0, '#d9c7ab');
    sky.addColorStop(1, '#8b6f4e');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 1280, 720);
    ctx.fillStyle = '#f3ead7';
    ctx.fillRect(0, 0, 1280, 520);
    ctx.fillStyle = '#b58a5a';
    ctx.fillRect(0, 520, 1280, 200);
    ctx.fillStyle = '#bfd9e8';
    ctx.fillRect(90, 90, 410, 300);
    ctx.strokeStyle = '#f8f2e8';
    ctx.lineWidth = 14;
    ctx.strokeRect(90, 90, 410, 300);
    ctx.strokeStyle = '#f8f2e8';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(295, 90);
    ctx.lineTo(295, 390);
    ctx.moveTo(90, 240);
    ctx.lineTo(500, 240);
    ctx.stroke();
    ctx.fillStyle = '#a8c9d8';
    ctx.fillRect(120, 300, 60, 20);
    ctx.fillRect(200, 280, 70, 20);
    ctx.fillStyle = '#6e4b2a';
    ctx.fillRect(600, 360, 560, 30);
    ctx.fillRect(620, 390, 30, 170);
    ctx.fillRect(1110, 390, 30, 170);
    ctx.fillStyle = '#405b4a';
    ctx.beginPath();
    ctx.arc(1080, 280, 70, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2f4438';
    ctx.beginPath();
    ctx.arc(1050, 250, 45, 0, Math.PI * 2);
    ctx.fill();
  } else if (mode === 'home') {
    sky.addColorStop(0, '#6f4e3d');
    sky.addColorStop(1, '#d8a77f');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 1280, 720);
    ctx.fillStyle = '#f2dfc0';
    ctx.fillRect(0, 0, 1280, 500);
    ctx.fillStyle = '#9c6b4a';
    ctx.fillRect(0, 500, 1280, 220);
    ctx.fillStyle = '#9fc5d8';
    ctx.fillRect(780, 90, 380, 290);
    ctx.strokeStyle = '#f7ebd4';
    ctx.lineWidth = 14;
    ctx.strokeRect(780, 90, 380, 290);
    ctx.strokeStyle = '#f7ebd4';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(970, 90);
    ctx.lineTo(970, 380);
    ctx.stroke();
    ctx.fillStyle = '#3f5d58';
    ctx.fillRect(100, 420, 600, 180);
    ctx.fillStyle = '#2f4945';
    ctx.fillRect(80, 540, 640, 120);
    ctx.fillStyle = '#e2b36c';
    ctx.beginPath();
    ctx.arc(180, 390, 55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6b4c36';
    ctx.fillRect(168, 420, 24, 120);
    ctx.fillStyle = '#385845';
    ctx.beginPath();
    ctx.arc(660, 340, 90, 0, Math.PI * 2);
    ctx.fill();
  } else if (mode === 'city') {
    sky.addColorStop(0, '#0d1b3d');
    sky.addColorStop(1, '#4c2d58');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 1280, 720);
    ctx.fillStyle = '#f8e7b1';
    ctx.beginPath();
    ctx.arc(1080, 110, 52, 0, Math.PI * 2);
    ctx.fill();
    const buildings = [
      [30, 330, 100, 390], [145, 260, 80, 460], [240, 360, 120, 360],
      [375, 190, 90, 530], [480, 300, 110, 420], [605, 230, 70, 490],
      [690, 340, 130, 380], [835, 280, 85, 440], [935, 380, 110, 340],
      [1060, 300, 90, 420], [1160, 400, 100, 320],
    ];
    buildings.forEach(([x, y, w, h]) => {
      ctx.fillStyle = '#16213a';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = 'rgba(255, 214, 120, 0.65)';
      for (let wy = y + 24; wy < 700; wy += 34) {
        for (let wx = x + 14; wx < x + w - 10; wx += 26) {
          ctx.fillRect(wx, wy, 9, 14);
        }
      }
    });
    ctx.fillStyle = '#141c2b';
    ctx.fillRect(0, 690, 1280, 30);
  } else {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, 1280, 720);
  }
  return canvas.toDataURL('image/png');
}

function PreJoin({ displayName, onJoin, onExit }) {
  const videoRef = useRef(null);
  const [devices, setDevices] = useState([]);
  const [cameraId, setCameraId] = useState('');
  const [micId, setMicId] = useState('');
  const [speakerId, setSpeakerId] = useState('');
  const [micOn, setMicOn] = useState(true);
  const [cameraOn, setCameraOn] = useState(true);
  const [stream, setStream] = useState(null);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(true);
  const [backgroundMode, setBackgroundMode] = useState('off');
  const processorRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    let localStream = null;
    let audioContext = null;
    let animation = 0;
    let source = null;

    const start = async () => {
      setStarting(true);
      setError('');
      setLevel(0);
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Браузер не поддерживает камеру и микрофон');
        setStarting(false);
        return;
      }
      if (!micOn && !cameraOn) {
        setStream(null);
        try {
          const all = await navigator.mediaDevices.enumerateDevices();
          if (!cancelled) setDevices(all);
        } catch {
          // Список устройств недоступен без разрешения.
        }
        if (!cancelled) setStarting(false);
        return;
      }
      try {
        localStream = await navigator.mediaDevices.getUserMedia({
          audio: micOn ? (micId ? { deviceId: { exact: micId } } : true) : false,
          video: cameraOn ? (cameraId ? { deviceId: { exact: cameraId } } : true) : false,
        });
        if (cancelled) return;
        setStream(localStream);
        const all = await navigator.mediaDevices.enumerateDevices();
        if (cancelled) return;
        setDevices(all);
        const cameras = all.filter((device) => device.kind === 'videoinput');
        const mics = all.filter((device) => device.kind === 'audioinput');
        const speakers = all.filter((device) => device.kind === 'audiooutput');
        if (!cameraId && cameras[0]) setCameraId(cameras[0].deviceId);
        if (!micId && mics[0]) setMicId(mics[0].deviceId);
        if (!speakerId && speakers[0]) setSpeakerId(speakers[0].deviceId);

        if (micOn) {
          const AudioContextClass = window.AudioContext || window.webkitAudioContext;
          if (AudioContextClass) {
            audioContext = new AudioContextClass();
            source = audioContext.createMediaStreamSource(localStream);
            const analyser = audioContext.createAnalyser();
            analyser.fftSize = 256;
            source.connect(analyser);
            const data = new Uint8Array(analyser.frequencyBinCount);
            const tick = () => {
              if (cancelled) return;
              analyser.getByteFrequencyData(data);
              let sum = 0;
              for (let index = 0; index < data.length; index += 1) sum += data[index] * data[index];
              setLevel(Math.min(1, Math.sqrt(sum / data.length) / 90));
              animation = window.requestAnimationFrame(tick);
            };
            tick();
          }
        }
      } catch (mediaError) {
        if (!cancelled) {
          setError(
            mediaError?.name === 'NotAllowedError'
              ? 'Разрешите доступ к камере и микрофону в браузере'
              : mediaError?.message || 'Не удалось включить камеру и микрофон',
          );
        }
      } finally {
        if (!cancelled) setStarting(false);
      }
    };

    void start();
    return () => {
      cancelled = true;
      if (animation) window.cancelAnimationFrame(animation);
      source?.disconnect();
      if (audioContext) void audioContext.close().catch(() => {});
      localStream?.getTracks().forEach((track) => track.stop());
      setStream(null);
    };
  }, [cameraId, micId, speakerId, micOn, cameraOn]);

  useEffect(() => {
    const element = videoRef.current;
    const track = stream?.getVideoTracks?.()[0];
    if (!element || !track || !cameraOn) return undefined;
    let cancelled = false;
    const run = async () => {
      try {
        if (processorRef.current) {
          await processorRef.current.destroy();
          processorRef.current = null;
        }
        if (backgroundMode === 'off') {
          element.srcObject = stream;
          await element.play().catch(() => {});
          return;
        }
        const { BackgroundProcessor } = await import('@livekit/track-processors');
        const processor = backgroundMode === 'blur'
          ? BackgroundProcessor({ mode: 'background-blur', blurRadius: 14 })
          : BackgroundProcessor({
              mode: 'virtual-background',
              imagePath: backgroundDataUrl(backgroundMode),
            });
        await processor.init({ kind: 'video', track, element });
        if (cancelled) {
          await processor.destroy();
          return;
        }
        processorRef.current = processor;
        if (processor.processedTrack) {
          element.srcObject = new MediaStream([processor.processedTrack]);
          await element.play().catch(() => {});
        }
      } catch (backgroundError) {
        if (!cancelled) {
          setError(backgroundError?.message || 'Не удалось применить фон');
          element.srcObject = stream;
          await element.play().catch(() => {});
        }
      }
    };
    void run();
    return () => {
      cancelled = true;
      if (processorRef.current) {
        void processorRef.current.destroy();
        processorRef.current = null;
      }
    };
  }, [stream, cameraOn, backgroundMode]);

  const toggleMic = () => setMicOn((value) => !value);
  const toggleCamera = () => setCameraOn((value) => !value);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-slate-950 p-4 text-white sm:p-6">
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 lg:flex-row">
        <div className="relative min-h-64 flex-1 overflow-hidden rounded-3xl border border-white/10 bg-black">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`h-full min-h-64 w-full object-cover ${cameraOn && stream ? '' : 'hidden'}`}
          />
          {(!cameraOn || !stream) && (
            <div className="flex h-full min-h-64 items-center justify-center text-sm text-slate-400">
              {cameraOn ? 'Включаем камеру…' : 'Камера выключена'}
            </div>
          )}
          <div className="absolute inset-x-3 bottom-3 flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={toggleMic}
              className={`glass-btn !px-3 !py-2 !text-xs ${micOn ? '' : '!border-rose-400/70 !bg-rose-950/80 !text-white'}`}
            >
              {micOn ? <Mic size={15} /> : <MicOff size={15} />}
              {micOn ? 'Микрофон' : 'Микрофон выкл.'}
            </button>
            <button
              type="button"
              onClick={toggleCamera}
              className={`glass-btn !px-3 !py-2 !text-xs ${cameraOn ? '' : '!border-amber-400/70 !bg-amber-950/70 !text-white'}`}
            >
              {cameraOn ? <Video size={15} /> : <VideoOff size={15} />}
              {cameraOn ? 'Камера' : 'Камера выкл.'}
            </button>
          </div>
        </div>

        <div className="w-full shrink-0 rounded-3xl border border-white/10 bg-white/5 p-4 lg:w-80">
          <p className="text-base font-bold">Готовы войти?</p>
          <p className="mt-1 text-xs text-slate-400">
            {displayName} · проверьте камеру и микрофон до подключения
          </p>

          <div className="mt-3">
            <div className="mb-1 flex items-center justify-between text-[0.65rem] text-slate-400">
              <span>Уровень микрофона</span>
              <span>{Math.round(level * 100)}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-emerald-400 transition-[width] duration-75"
                style={{ width: `${Math.max(3, level * 100)}%` }}
              />
            </div>
          </div>

          <label className="mt-3 block text-[0.65rem] text-slate-400">
            Камера
            <select
              value={cameraId}
              onChange={(event) => setCameraId(event.target.value)}
              className="mt-1 w-full rounded-xl border border-white/10 bg-slate-900 px-2 py-1.5 text-xs text-white"
            >
              {devices.filter((device) => device.kind === 'videoinput').map((device) => (
                <option key={device.deviceId} value={device.deviceId}>
                  {device.label || 'Камера'}
                </option>
              ))}
            </select>
          </label>
          <label className="mt-2 block text-[0.65rem] text-slate-400">
            Микрофон
            <select
              value={micId}
              onChange={(event) => setMicId(event.target.value)}
              className="mt-1 w-full rounded-xl border border-white/10 bg-slate-900 px-2 py-1.5 text-xs text-white"
            >
              {devices.filter((device) => device.kind === 'audioinput').map((device) => (
                <option key={device.deviceId} value={device.deviceId}>
                  {device.label || 'Микрофон'}
                </option>
              ))}
            </select>
          </label>
          <label className="mt-2 block text-[0.65rem] text-slate-400">
            Динамики
            <select
              value={speakerId}
              onChange={(event) => setSpeakerId(event.target.value)}
              className="mt-1 w-full rounded-xl border border-white/10 bg-slate-900 px-2 py-1.5 text-xs text-white"
            >
              {devices.filter((device) => device.kind === 'audiooutput').map((device) => (
                <option key={device.deviceId} value={device.deviceId}>
                  {device.label || 'Динамики'}
                </option>
              ))}
            </select>
          </label>

          <label className="mt-2 block text-[0.65rem] text-slate-400">
            Фон
            <select
              value={backgroundMode}
              onChange={(event) => setBackgroundMode(event.target.value)}
              className="mt-1 w-full rounded-xl border border-white/10 bg-slate-900 px-2 py-1.5 text-xs text-white"
            >
              <option value="off">Обычная камера</option>
              <option value="blur">Размытие фона</option>
              <option value="office">Офис</option>
              <option value="home">Уютный дом</option>
              <option value="city">Город</option>
            </select>
          </label>

          {error && <p className="mt-2 text-xs text-amber-300">{error}</p>}

          <button
            type="button"
            disabled={starting}
            onClick={() => onJoin({ cameraId, micId, speakerId, micOn, cameraOn, backgroundMode })}
            className="glass-btn glass-btn-primary mt-4 w-full !justify-center !px-3 !py-2 !text-sm"
          >
            {starting ? 'Проверяем устройства…' : 'Войти во встречу'}
          </button>
          <button
            type="button"
            onClick={onExit}
            className="glass-btn mt-2 w-full !justify-center !px-3 !py-1.5 !text-xs"
          >
            <ArrowLeft size={14} /> Вернуться
          </button>
        </div>
      </div>
    </div>
  );
}

const LiveKitMeetingRoom = forwardRef(function LiveKitMeetingRoom({
  roomToken,
  onConnected,
  onDisconnected,
  onParticipantsChange,
  onExit,
  canModerate = false,
  displayName = 'Участник',
}, ref) {
  const roomRef = useRef(null);
  const [room, setRoom] = useState(null);
  const [status, setStatus] = useState('connecting');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [version, setVersion] = useState(0);
  const [reconnectKey, setReconnectKey] = useState(0);
  const [micEnabled, setMicEnabled] = useState(false);
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [screenEnabled, setScreenEnabled] = useState(false);
  const [busy, setBusy] = useState('');
  const [volumes, setVolumes] = useState({});
  const [noiseEnabled, setNoiseEnabled] = useState(true);
  const [noiseBusy, setNoiseBusy] = useState(false);
  const noiseProcessorRef = useRef(null);
  const noiseEnabledRef = useRef(true);
  const [joinOptions, setJoinOptions] = useState(null);
  const [speakingIds, setSpeakingIds] = useState([]);
  const [backgroundOpen, setBackgroundOpen] = useState(false);
  const [backgroundMode, setBackgroundMode] = useState('off');
  const [backgroundBusy, setBackgroundBusy] = useState('');
  const backgroundModeRef = useRef('off');
  const recordingAudioRef = useRef(null);
  const recordingCanvasRef = useRef(null);

  useEffect(() => {
    backgroundModeRef.current = backgroundMode;
  }, [backgroundMode]);

  useEffect(() => {
    noiseEnabledRef.current = noiseEnabled;
  }, [noiseEnabled]);

  const attachNoise = useCallback(async () => {
    const currentRoom = roomRef.current;
    const track = currentRoom?.localParticipant.getTrackPublication(Track.Source.Microphone)?.audioTrack;
    if (!currentRoom || !track || !noiseEnabledRef.current) return false;
    try {
      const processor = createRnnoiseProcessor();
      await track.setProcessor(processor);
      noiseProcessorRef.current = processor;
      return true;
    } catch (noiseError) {
      setNotice(`Шумоподавление недоступно: ${noiseError?.message || 'ошибка AudioWorklet'}`);
      window.setTimeout(() => setNotice(''), 5000);
      return false;
    }
  }, []);

  const refresh = useCallback(() => setVersion((value) => value + 1), []);

  useEffect(() => {
    if (!joinOptions) return undefined;
    let disposed = false;
    let room = null;

    const connect = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session?.access_token) {
          setError('Нет активной сессии. Войдите в аккаунт заново.');
          setStatus('error');
          return;
        }

        const response = await fetch(apiUrl('/api/meetings/livekit-token'), {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${session.access_token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ room_token: roomToken }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          setError(
            payload.message ||
              payload.error ||
              (response.status === 503
                ? 'LiveKit ещё не настроен на сервере.'
                : 'Не удалось получить доступ к комнате.'),
          );
          setStatus('error');
          return;
        }

        room = new Room({
          adaptiveStream: true,
          dynacast: true,
          audioCaptureDefaults: {
            deviceId: joinOptions.micId || undefined,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          videoCaptureDefaults: {
            deviceId: joinOptions.cameraId || undefined,
            resolution: VideoPresets.h720.resolution,
          },
        });
        roomRef.current = room;
        setRoom(room);

        const onRoomChange = () => {
          if (!disposed) refresh();
        };
        const onData = (data) => {
          if (disposed) return;
          try {
            const message = JSON.parse(new TextDecoder().decode(data));
            if (
              message?.type === 'force-mute' &&
              message.target === room.localParticipant.identity
            ) {
              void room.localParticipant.setMicrophoneEnabled(false);
              setMicEnabled(false);
              setNotice('Ведущий выключил ваш микрофон. Вы можете включить его снова.');
              window.setTimeout(() => setNotice(''), 5000);
            }
          } catch {
            // Чужие data-сообщения не должны ломать комнату.
          }
        };

        room
          .on(RoomEvent.ParticipantConnected, onRoomChange)
          .on(RoomEvent.ParticipantDisconnected, onRoomChange)
          .on(RoomEvent.TrackSubscribed, onRoomChange)
          .on(RoomEvent.TrackUnsubscribed, onRoomChange)
          .on(RoomEvent.TrackMuted, onRoomChange)
          .on(RoomEvent.TrackUnmuted, onRoomChange)
          .on(RoomEvent.LocalTrackPublished, (publication) => {
            onRoomChange();
            if (publication?.source === Track.Source.Microphone && noiseEnabledRef.current) {
              void attachNoise();
            }
          })
          .on(RoomEvent.LocalTrackUnpublished, onRoomChange)
          .on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
            setSpeakingIds(speakers.map((speaker) => speaker.identity));
            refresh();
          })
          .on(RoomEvent.DataReceived, onData)
          .on(RoomEvent.Disconnected, () => {
            if (disposed) return;
            setStatus('disconnected');
            onDisconnected?.();
          });

        await room.connect(payload.url, payload.token);
        if (disposed) {
          await room.disconnect();
          return;
        }

        setStatus('connected');
        refresh();
        onConnected?.();

        try {
          await room.localParticipant.setMicrophoneEnabled(Boolean(joinOptions.micOn));
          if (!disposed) {
            setMicEnabled(Boolean(joinOptions.micOn));
            if (joinOptions.micOn) void attachNoise();
          }
          if (joinOptions.cameraOn) {
            try {
              await room.localParticipant.setCameraEnabled(true);
              if (!disposed) setCameraEnabled(true);
            } catch {
              // Камера могла быть занята другим приложением.
            }
          }
          if (joinOptions.speakerId && typeof room.switchActiveDevice === 'function') {
            await room.switchActiveDevice('audiooutput', joinOptions.speakerId).catch(() => {});
          }
        } catch {
          if (!disposed) setMicEnabled(false);
        }
      } catch (connectError) {
        if (disposed) return;
        setError(connectError?.message || 'Не удалось подключиться к LiveKit.');
        setStatus('error');
      }
    };

    void connect();

    return () => {
      disposed = true;
      if (room) {
        try {
          void room.disconnect();
        } catch {
          // комната уже закрыта
        }
      }
      roomRef.current = null;
      setRoom(null);
    };
  }, [roomToken, refresh, onConnected, onDisconnected, reconnectKey, attachNoise, joinOptions]);

  useEffect(() => {
    if (status !== 'connected') return;
    const currentRoom = roomRef.current;
    if (!currentRoom) return;
    onParticipantsChange?.(1 + currentRoom.remoteParticipants.size);
  }, [status, version, onParticipantsChange]);

  useEffect(() => {
    if (status !== 'connected' || !cameraEnabled) return;
    const mode = joinOptions?.backgroundMode;
    if (!mode || mode === 'off' || mode === backgroundModeRef.current) return;
    void applyBackground(mode);
  }, [status, cameraEnabled, joinOptions]);

  const toggleMic = async () => {
    const currentRoom = roomRef.current;
    if (!currentRoom || busy) return;
    setBusy('mic');
    try {
      await currentRoom.localParticipant.setMicrophoneEnabled(!micEnabled);
      setMicEnabled((value) => !value);
      if (!micEnabled) void attachNoise();
    } catch (toggleError) {
      setError(toggleError?.message || 'Не удалось переключить микрофон.');
    } finally {
      setBusy('');
    }
  };

  async function applyBackground(mode) {
    const currentRoom = roomRef.current;
    if (!currentRoom) return;
    setBackgroundBusy(mode);
    setError('');
    try {
      let publication = currentRoom.localParticipant.getTrackPublication(Track.Source.Camera);
      if (mode === 'off') {
        const currentTrack = publication?.videoTrack;
        if (currentTrack && typeof currentTrack.stopProcessor === 'function') {
          await currentTrack.stopProcessor();
        }
        setBackgroundMode('off');
        backgroundModeRef.current = 'off';
        setBackgroundOpen(false);
        return;
      }
      if (!publication?.videoTrack) {
        await currentRoom.localParticipant.setCameraEnabled(true);
        setCameraEnabled(true);
        publication = currentRoom.localParticipant.getTrackPublication(Track.Source.Camera);
      }
      const track = publication?.videoTrack;
      if (!track) throw new Error('Камера ещё не готова');

      if (mode === 'blur') {
        const { BackgroundProcessor } = await import('@livekit/track-processors');
        const processor = BackgroundProcessor({ mode: 'background-blur', blurRadius: 14 });
        await track.setProcessor(processor);
      } else {
        const { BackgroundProcessor } = await import('@livekit/track-processors');
        const processor = BackgroundProcessor({
          mode: 'virtual-background',
          imagePath: backgroundDataUrl(
            mode,
          ),
        });
        await track.setProcessor(processor);
      }
      setBackgroundMode(mode);
      backgroundModeRef.current = mode;
      setBackgroundOpen(false);
    } catch (backgroundError) {
      setNotice(backgroundError?.message || 'Не удалось применить фон.');
      window.setTimeout(() => setNotice(''), 5000);
    } finally {
      setBackgroundBusy('');
    }
  }

  const toggleCamera = async () => {
    const currentRoom = roomRef.current;
    if (!currentRoom || busy) return;
    setBusy('camera');
    try {
      const next = !cameraEnabled;
      await currentRoom.localParticipant.setCameraEnabled(next);
      setCameraEnabled(next);
      if (next && backgroundModeRef.current !== 'off') {
        await applyBackground(backgroundModeRef.current);
      }
    } catch (toggleError) {
      setError(toggleError?.message || 'Не удалось переключить камеру.');
    } finally {
      setBusy('');
    }
  };

  const toggleScreen = async () => {
    const currentRoom = roomRef.current;
    if (!currentRoom || busy) return;
    setBusy('screen');
    try {
      await currentRoom.localParticipant.setScreenShareEnabled(!screenEnabled);
      setScreenEnabled((value) => !value);
    } catch (toggleError) {
      if (toggleError?.name !== 'NotAllowedError') {
        setError(toggleError?.message || 'Не удалось включить демонстрацию экрана.');
      }
    } finally {
      setBusy('');
    }
  };

  const changeVolume = (identity, value) => {
    setVolumes((previous) => ({ ...previous, [identity]: value }));
    const participant = roomRef.current?.remoteParticipants.get(identity);
    const audioTrack = participant?.getTrackPublication(Track.Source.Microphone)?.audioTrack;
    if (audioTrack && typeof audioTrack.setVolume === 'function') {
      audioTrack.setVolume(value);
    }
    if (typeof participant?.setVolume === 'function') {
      participant.setVolume(value);
    }
  };

  const muteParticipant = async (participant) => {
    const currentRoom = roomRef.current;
    if (!currentRoom || !canModerate || !participant?.identity) return;
    try {
      const payload = new TextEncoder().encode(
        JSON.stringify({ type: 'force-mute', target: participant.identity }),
      );
      await currentRoom.localParticipant.publishData(payload, {
        reliable: true,
        destinationIdentities: [participant.identity],
      });
      setNotice(`Микрофон участника ${participant.name || participant.identity} выключен.`);
      window.setTimeout(() => setNotice(''), 4000);
    } catch (muteError) {
      setError(muteError?.message || 'Не удалось выключить микрофон участнику.');
    }
  };

  const toggleNoise = async () => {
    if (noiseBusy) return;
    setNoiseBusy(true);
    try {
      if (noiseEnabled) {
        const track = roomRef.current?.localParticipant.getTrackPublication(Track.Source.Microphone)?.audioTrack;
        if (track) await track.stopProcessor();
        noiseProcessorRef.current = null;
        setNoiseEnabled(false);
      } else {
        setNoiseEnabled(true);
        noiseEnabledRef.current = true;
        await attachNoise();
      }
    } finally {
      setNoiseBusy(false);
    }
  };

  const reconnect = () => {
    setError('');
    setStatus('connecting');
    setReconnectKey((value) => value + 1);
  };

  const leave = () => {
    const currentRoom = roomRef.current;
    if (currentRoom) {
      void currentRoom.disconnect();
    }
    setStatus('disconnected');
    onDisconnected?.();
  };

  const releaseRecordingStream = useCallback(async () => {
    const canvasResources = recordingCanvasRef.current;
    recordingCanvasRef.current = null;
    if (canvasResources) {
      if (canvasResources.raf) window.cancelAnimationFrame(canvasResources.raf);
      canvasResources.stream?.getTracks().forEach((track) => track.stop());
      canvasResources.entries.forEach(({ track, element }) => {
        try {
          track.detach(element);
        } catch {
          // Дорожка уже откреплена.
        }
        element.pause();
        element.srcObject = null;
      });
    }

    const resources = recordingAudioRef.current;
    recordingAudioRef.current = null;
    if (!resources) return;
    resources.sources.forEach((node) => {
      try {
        node.disconnect();
      } catch {
        // Узел уже отключён.
      }
    });
    try {
      await resources.audioContext.close();
    } catch {
      // Контекст уже закрыт.
    }
  }, []);

  const createRecordingStream = useCallback(async () => {
    const currentRoom = roomRef.current;
    if (!currentRoom) return null;
    const participants = [currentRoom.localParticipant, ...currentRoom.remoteParticipants.values()];
    const entries = participants
      .map((participant) => {
        const screenPublication = participant.getTrackPublication(Track.Source.ScreenShare);
        const cameraPublication = participant.getTrackPublication(Track.Source.Camera);
        const publication = screenPublication?.videoTrack
          ? screenPublication
          : cameraPublication;
        if (!publication?.videoTrack) return null;
        return {
          participant,
          track: publication.videoTrack,
          isScreen: Boolean(screenPublication?.videoTrack),
        };
      })
      .filter(Boolean);

    await releaseRecordingStream();

    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 720;
    const context = canvas.getContext('2d');
    if (!context) return null;

    const videoEntries = [];
    for (const entry of entries) {
      const element = document.createElement('video');
      element.muted = true;
      element.playsInline = true;
      element.autoplay = true;
      try {
        entry.track.attach(element);
      } catch {
        continue;
      }
      videoEntries.push({ ...entry, element });
      await element.play().catch(() => {});
    }

    const drawContained = (element, x, y, width, height) => {
      context.fillStyle = '#020617';
      context.fillRect(x, y, width, height);
      const sourceWidth = element.videoWidth || 16;
      const sourceHeight = element.videoHeight || 9;
      const scale = Math.min(width / sourceWidth, height / sourceHeight);
      const drawWidth = sourceWidth * scale;
      const drawHeight = sourceHeight * scale;
      context.drawImage(
        element,
        x + (width - drawWidth) / 2,
        y + (height - drawHeight) / 2,
        drawWidth,
        drawHeight,
      );
    };

    const drawFrame = () => {
      context.fillStyle = '#020617';
      context.fillRect(0, 0, canvas.width, canvas.height);
      const screenEntry = videoEntries.find((entry) => entry.isScreen);
      const others = screenEntry
        ? videoEntries.filter((entry) => entry !== screenEntry)
        : videoEntries;

      if (screenEntry) {
        const mainWidth = others.length > 0 ? 960 : 1280;
        drawContained(screenEntry.element, 0, 0, mainWidth, 720);
        others.forEach((entry, index) => {
          const slotHeight = 720 / Math.max(1, others.length);
          drawContained(entry.element, mainWidth, index * slotHeight, 1280 - mainWidth, slotHeight);
        });
      } else if (others.length > 0) {
        const columns = others.length === 1 ? 1 : others.length === 2 ? 2 : others.length <= 4 ? 2 : 3;
        const rows = Math.ceil(others.length / columns);
        const cellWidth = 1280 / columns;
        const cellHeight = 720 / rows;
        others.forEach((entry, index) => {
          const column = index % columns;
          const row = Math.floor(index / columns);
          drawContained(entry.element, column * cellWidth, row * cellHeight, cellWidth, cellHeight);
        });
      }

      const resources = recordingCanvasRef.current;
      if (resources) resources.raf = window.requestAnimationFrame(drawFrame);
    };

    const videoStream = canvas.captureStream(30);
    recordingCanvasRef.current = { stream: videoStream, entries: videoEntries, raf: 0 };
    drawFrame();

    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      return videoStream;
    }
    const audioContext = new AudioContextClass();
    const destination = audioContext.createMediaStreamDestination();
    destination.channelCount = 2;
    destination.channelCountMode = 'explicit';
    const sources = [];
    participants.forEach((participant) => {
      const micTrack = participant.getTrackPublication(Track.Source.Microphone)?.audioTrack?.mediaStreamTrack;
      const screenAudio = participant.getTrackPublication(Track.Source.ScreenShareAudio)?.audioTrack?.mediaStreamTrack;
      [micTrack, screenAudio].filter(Boolean).forEach((track) => {
        try {
          const node = audioContext.createMediaStreamSource(new MediaStream([track]));
          node.connect(destination);
          sources.push(node);
        } catch {
          // Некоторые дорожки могут быть уже остановлены.
        }
      });
    });
    await audioContext.resume().catch(() => {});
    recordingAudioRef.current = { audioContext, destination, sources };
    return new MediaStream([
      videoStream.getVideoTracks()[0],
      ...destination.stream.getAudioTracks(),
    ]);
  }, [releaseRecordingStream]);

  useImperativeHandle(ref, () => ({
    createRecordingStream,
    releaseRecordingStream,
  }), [createRecordingStream, releaseRecordingStream]);

  if (!joinOptions) {
    return <PreJoin displayName={displayName} onJoin={setJoinOptions} onExit={onExit} />;
  }

  if (status === 'connecting') {
    return (
      <div className="flex h-full min-h-64 items-center justify-center bg-slate-950">
        <div className="flex items-center gap-2 text-sm text-slate-300">
          <Loader2 size={18} className="animate-spin" /> Подключаемся к LiveKit…
        </div>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="flex h-full min-h-64 items-center justify-center bg-slate-950 px-4">
        <div className="max-w-md rounded-2xl border border-amber-400/30 bg-amber-400/10 p-5 text-center">
          <AlertTriangle size={26} className="mx-auto text-amber-400" />
          <p className="mt-2 text-sm font-semibold text-white">SFU-комната недоступна</p>
          <p className="mt-1 text-xs text-amber-100/80">{error}</p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <button type="button" onClick={reconnect} className="glass-btn !px-3 !py-1.5 !text-xs">
              Повторить подключение
            </button>
            <button type="button" onClick={onExit} className="glass-btn !px-3 !py-1.5 !text-xs">
              Закрыть
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (status === 'disconnected') {
    return (
      <div className="flex h-full min-h-64 items-center justify-center bg-slate-950">
        <div className="text-center">
          <p className="text-sm font-semibold text-white">Вы вышли из комнаты</p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <button type="button" onClick={reconnect} className="glass-btn glass-btn-primary !px-3 !py-1.5 !text-xs">
              Подключиться снова
            </button>
            <button type="button" onClick={onExit} className="glass-btn !px-3 !py-1.5 !text-xs">
              Закрыть
            </button>
          </div>
        </div>
      </div>
    );
  }

  const all = room ? [room.localParticipant, ...room.remoteParticipants.values()] : [];
  const remoteAudio = all
    .filter((participant) => participant !== room?.localParticipant)
    .map((participant) => ({
      participant,
      track: participant.getTrackPublication(Track.Source.Microphone)?.audioTrack,
    }))
    .filter((item) => item.track);
  const screenParticipant = all.find(
    (participant) => participant.getTrackPublication(Track.Source.ScreenShare)?.videoTrack,
  );
  const otherParticipants = screenParticipant
    ? all.filter((participant) => participant !== screenParticipant)
    : all;
  const gridClass = otherParticipants.length <= 1
    ? 'grid-cols-1'
    : otherParticipants.length === 2
      ? 'grid-cols-1 sm:grid-cols-2'
      : otherParticipants.length === 3
        ? 'grid-cols-1 sm:grid-cols-3'
        : otherParticipants.length === 4
          ? 'grid-cols-2'
          : 'grid-cols-2 xl:grid-cols-3';

  return (
    <div className="relative flex h-full flex-col bg-slate-950">
      {remoteAudio.map(({ participant, track }) => (
        <AudioTrack
          key={track.sid || participant.identity}
          track={track}
          volume={volumes[participant.identity] ?? 1}
        />
      ))}

      {notice && (
        <div className="mx-3 mt-3 rounded-xl border border-sky-400/30 bg-sky-500/10 px-3 py-1.5 text-xs text-sky-100">
          {notice}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto p-2 sm:p-3">
        {screenParticipant ? (
          <div className="grid h-full min-h-0 gap-2 lg:grid-cols-[minmax(0,1fr)_13rem]">
            <div className="min-h-0">
              <ParticipantTile
                participant={screenParticipant}
                local={screenParticipant === room?.localParticipant}
                volume={volumes[screenParticipant.identity] ?? 1}
                onVolumeChange={(value) => changeVolume(screenParticipant.identity, value)}
                canModerate={canModerate}
                onMute={() => muteParticipant(screenParticipant)}
                large
                speaking={speakingIds.includes(screenParticipant.identity)}
              />
            </div>
            <div className="grid min-h-0 auto-rows-fr grid-cols-2 gap-2 lg:grid-cols-1">
              {otherParticipants.map((participant) => (
                <ParticipantTile
                  key={participant.sid || participant.identity}
                  participant={participant}
                  local={participant === room?.localParticipant}
                  volume={volumes[participant.identity] ?? 1}
                  onVolumeChange={(value) => changeVolume(participant.identity, value)}
                  canModerate={canModerate}
                  onMute={() => muteParticipant(participant)}
                  speaking={speakingIds.includes(participant.identity)}
                />
              ))}
            </div>
          </div>
        ) : (
          <div className={`grid h-full auto-rows-fr gap-2 ${gridClass}`}>
            {otherParticipants.map((participant) => (
              <ParticipantTile
                key={participant.sid || participant.identity}
                participant={participant}
                local={participant === room?.localParticipant}
                volume={volumes[participant.identity] ?? 1}
                onVolumeChange={(value) => changeVolume(participant.identity, value)}
                canModerate={canModerate}
                onMute={() => muteParticipant(participant)}
                speaking={speakingIds.includes(participant.identity)}
              />
            ))}
          </div>
        )}
      </div>

      {backgroundOpen && (
        <div className="absolute right-4 bottom-[4.5rem] z-20 w-64 rounded-2xl border border-white/15 bg-slate-950/95 p-2 shadow-2xl">
          <div className="mb-1.5 flex items-center justify-between px-1">
            <span className="text-xs font-semibold text-white">Фон камеры</span>
            <button
              type="button"
              onClick={() => setBackgroundOpen(false)}
              className="rounded p-0.5 text-slate-400 hover:text-white"
              aria-label="Закрыть выбор фона"
            >
              <X size={14} />
            </button>
          </div>
          {[
            ['off', 'Обычная камера'],
            ['blur', 'Размытие фона'],
            ['office', 'Офис'],
            ['home', 'Уютный дом'],
            ['city', 'Город'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => { setBackgroundOpen(false); void applyBackground(key); }}
              disabled={Boolean(backgroundBusy)}
              className={`block w-full rounded-lg px-2 py-1.5 text-left text-xs ${
                backgroundMode === key
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              {backgroundBusy === key ? 'Готовим…' : label}
            </button>
          ))}
          <p className="mt-1 px-1 text-[0.6rem] leading-tight text-slate-500">
            Обработка идёт в браузере. Первый запуск может занять несколько секунд.
          </p>
        </div>
      )}

      <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 border-t border-white/10 bg-slate-950/95 px-4 py-3">
        <button
          type="button"
          onClick={toggleMic}
          disabled={Boolean(busy)}
          className={`glass-btn !px-3 !py-2 !text-xs ${micEnabled ? '' : '!border-rose-400/70 !bg-rose-950/80 !text-white'}`}
          title={micEnabled ? 'Выключить микрофон' : 'Включить микрофон'}
        >
          {micEnabled ? <Mic size={16} /> : <MicOff size={16} />}
          <span className="hidden sm:inline">{micEnabled ? 'Микрофон' : 'Включить микрофон'}</span>
        </button>
        <button
          type="button"
          onClick={toggleCamera}
          disabled={Boolean(busy)}
          className={`glass-btn !px-3 !py-2 !text-xs ${cameraEnabled ? '' : '!border-amber-400/70 !bg-amber-950/70 !text-white'}`}
          title={cameraEnabled ? 'Выключить камеру' : 'Включить камеру'}
        >
          {cameraEnabled ? <Video size={16} /> : <VideoOff size={16} />}
          <span className="hidden sm:inline">{cameraEnabled ? 'Камера' : 'Включить камеру'}</span>
        </button>
        <button
          type="button"
          onClick={toggleNoise}
          disabled={noiseBusy}
          className={`glass-btn !px-3 !py-2 !text-xs ${noiseEnabled ? '!border-emerald-400 !bg-emerald-800 !text-white' : '!text-slate-200'}`}
          title={noiseEnabled ? 'Шумоподавление включено' : 'Включить шумоподавление'}
        >
          <Waves size={16} />
          <span className="hidden sm:inline">Шумодав</span>
        </button>
        <button
          type="button"
          onClick={() => setBackgroundOpen((value) => !value)}
          disabled={Boolean(backgroundBusy)}
          className={`glass-btn !px-3 !py-2 !text-xs ${backgroundMode !== 'off' ? '!border-sky-400 !bg-sky-700 !text-white' : ''}`}
          title="Выбрать фон камеры"
        >
          <Sparkles size={16} />
          <span className="hidden sm:inline">Фон</span>
        </button>
        <button
          type="button"
          onClick={toggleScreen}
          disabled={Boolean(busy)}
          className={`glass-btn !px-3 !py-2 !text-xs ${screenEnabled ? '!border-sky-400 !bg-sky-700 !text-white' : ''}`}
          title={screenEnabled ? 'Остановить показ экрана' : 'Показать экран'}
        >
          {screenEnabled ? <MonitorOff size={16} /> : <Monitor size={16} />}
          <span className="hidden sm:inline">Экран</span>
        </button>
        <button
          type="button"
          onClick={leave}
          className="glass-btn glass-btn-danger !px-3 !py-2 !text-xs"
          title="Выйти из комнаты"
        >
          <PhoneOff size={16} /> Выйти
        </button>
      </div>
    </div>
  );
}
);

export default LiveKitMeetingRoom;
