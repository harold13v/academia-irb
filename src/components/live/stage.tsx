'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { can } from '@/lib/roles';
import type { LiveMessage } from '@/server/live';
import { endLive, markAttended, moderateMessage, reactLive, sendLiveMessage, setLiveMedia } from '@/server/live-actions';
import { Avatar, Icon } from '../sin/ui';
import { useToast } from '../ui/toast';

type Me = { id: string; name: string; role: string };
type Session = { id: number; title: string; description: string; mode: 'camera' | 'embed'; embedUrl: string | null; hostName: string; startedAt: string | null };
type Media = { cam: boolean; mic: boolean; screen: boolean };
type Float = { id: number; emoji: string; x: number };

const REACTIONS = ['❤️', '✨', '🙏', '👏', '🔥'];

const elapsed = (from: string | null, now: number) => {
  if (!from) return '00:00';
  const s = Math.max(0, Math.floor((now - Date.parse(from)) / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
};

/**
 * Sala en vivo. El anfitrión (admin) transmite su cámara o su pantalla por WebRTC directo a cada persona (malla 1→N,
 * ideal hasta ~25 personas; para audiencias grandes se usa el modo enlace con YouTube/Vimeo). La señalización viaja por SSE
 * (/api/live/[id]/stream) y POST (/api/live/[id]/signal). El chat, las reacciones y el estado van por el mismo stream.
 */
export function LiveStage({ session, me, isHost, initialMessages, ice, ended: endedInitially = false }: { session: Session; me: Me; isHost: boolean; initialMessages: LiveMessage[]; ice: RTCIceServer[]; ended?: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const video = useRef<HTMLVideoElement>(null);
  const peerId = useRef<string | null>(null);
  const local = useRef<MediaStream | null>(null);
  const camTrack = useRef<MediaStreamTrack | null>(null);
  const pcs = useRef(new Map<string, RTCPeerConnection>());
  const pending = useRef(new Map<string, RTCIceCandidateInit[]>());
  const [messages, setMessages] = useState<LiveMessage[]>(initialMessages);
  const [viewers, setViewers] = useState(0);
  const [media, setMedia] = useState<Media>({ cam: true, mic: true, screen: false });
  const [connected, setConnected] = useState(false);
  const [hasVideo, setHasVideo] = useState(false);
  const [muted, setMuted] = useState(true);
  const [ended, setEnded] = useState(endedInitially);
  const [floats, setFloats] = useState<Float[]>([]);
  const [now, setNow] = useState<number | null>(null); // el reloj arranca al montar (sin desajuste de hidratación)
  const [camError, setCamError] = useState<string | null>(null);
  const [reconnect, setReconnect] = useState(0);
  const moderator = can(me.role, 'live.moderate');

  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const signal = useCallback(
    (to: string, kind: 'offer' | 'answer' | 'ice', data: unknown) =>
      fetch(`/api/live/${session.id}/signal`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ from: peerId.current, to, kind, data }) }).catch(() => {}),
    [session.id],
  );

  const closePeer = useCallback((id: string) => {
    pcs.current.get(id)?.close();
    pcs.current.delete(id);
    pending.current.delete(id);
  }, []);

  const newPeer = useCallback(
    (remote: string) => {
      closePeer(remote);
      const pc = new RTCPeerConnection({ iceServers: ice });
      pcs.current.set(remote, pc);
      pc.onicecandidate = (e) => e.candidate && void signal(remote, 'ice', e.candidate.toJSON());
      pc.onconnectionstatechange = () => {
        if (!isHost) setConnected(pc.connectionState === 'connected');
        if (pc.connectionState === 'failed') closePeer(remote);
      };
      return pc;
    },
    [ice, signal, closePeer, isHost],
  );

  const flushIce = async (id: string, pc: RTCPeerConnection) => {
    for (const c of pending.current.get(id) ?? []) await pc.addIceCandidate(c).catch(() => {});
    pending.current.delete(id);
  };

  /* ---------- anfitrión: cámara y micrófono ---------- */
  useEffect(() => {
    if (!isHost || session.mode !== 'camera') return;
    let stop = false;
    navigator.mediaDevices
      .getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }, audio: { echoCancellation: true, noiseSuppression: true } })
      .then((s) => {
        if (stop) return s.getTracks().forEach((t) => t.stop());
        local.current = s;
        camTrack.current = s.getVideoTracks()[0] ?? null;
        if (video.current) video.current.srcObject = s;
        setHasVideo(true);
        // si alguien ya estaba esperando, se le ofrece la señal ahora
        setReconnect((n) => n + 1);
      })
      .catch((e: Error) => setCamError(e.name === 'NotAllowedError' ? 'Permite el acceso a la cámara y al micrófono en tu navegador para transmitir.' : 'No encontramos una cámara disponible.'));
    return () => {
      stop = true;
      local.current?.getTracks().forEach((t) => t.stop());
    };
  }, [isHost, session.mode]);

  const offerTo = useCallback(
    async (viewer: string) => {
      const s = local.current;
      if (!s) return;
      const pc = newPeer(viewer);
      for (const t of s.getTracks()) pc.addTrack(t, s);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await signal(viewer, 'offer', offer);
    },
    [newPeer, signal],
  );

  /* ---------- stream de la sala ---------- */
  useEffect(() => {
    if (ended) return;
    const es = new EventSource(`/api/live/${session.id}/stream`);
    const waiting = new Set<string>();
    es.addEventListener('hello', (e) => {
      peerId.current = (JSON.parse((e as MessageEvent).data) as { peerId: string }).peerId;
    });
    es.addEventListener('viewers', (e) => setViewers((JSON.parse((e as MessageEvent).data) as { n: number }).n));
    es.addEventListener('join', (e) => {
      const d = JSON.parse((e as MessageEvent).data) as { from: string; name: string };
      if (!isHost || session.mode !== 'camera') return;
      if (local.current) void offerTo(d.from);
      else waiting.add(d.from);
    });
    es.addEventListener('leave', (e) => closePeer((JSON.parse((e as MessageEvent).data) as { from: string }).from));
    es.addEventListener('host-ready', () => {
      // el anfitrión volvió a conectarse: se reabre el stream para pedirle la señal otra vez
      setTimeout(() => setReconnect((n) => n + 1), 300);
    });
    es.addEventListener('signal', async (e) => {
      const d = JSON.parse((e as MessageEvent).data) as { from: string; kind: string; data: RTCSessionDescriptionInit & RTCIceCandidateInit };
      if (d.kind === 'offer' && !isHost) {
        const pc = newPeer(d.from);
        pc.ontrack = (t) => {
          if (video.current && t.streams[0]) {
            video.current.srcObject = t.streams[0];
            setHasVideo(true);
            void video.current.play().catch(() => {});
          }
        };
        await pc.setRemoteDescription(d.data);
        await flushIce(d.from, pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await signal(d.from, 'answer', answer);
      } else if (d.kind === 'answer' && isHost) {
        const pc = pcs.current.get(d.from);
        if (pc && pc.signalingState === 'have-local-offer') {
          await pc.setRemoteDescription(d.data);
          await flushIce(d.from, pc);
        }
      } else if (d.kind === 'ice') {
        const pc = pcs.current.get(d.from);
        if (pc?.remoteDescription) await pc.addIceCandidate(d.data).catch(() => {});
        else pending.current.set(d.from, [...(pending.current.get(d.from) ?? []), d.data]);
      }
    });
    es.addEventListener('chat', (e) => {
      const { msg } = JSON.parse((e as MessageEvent).data) as { msg: LiveMessage };
      setMessages((m) => (m.some((x) => x.id === msg.id) ? m : [...m.slice(-299), msg]));
    });
    es.addEventListener('chat-update', (e) => {
      const d = JSON.parse((e as MessageEvent).data) as { id: number; kind: string };
      setMessages((m) => (d.kind === 'removed' ? m.filter((x) => x.id !== d.id) : m.map((x) => (x.id === d.id ? { ...x, kind: d.kind } : d.kind === 'pinned' && x.kind === 'pinned' ? { ...x, kind: 'msg' } : x))));
    });
    es.addEventListener('react', (e) => {
      const { emoji } = JSON.parse((e as MessageEvent).data) as { emoji: string };
      const f = { id: Math.random(), emoji, x: 10 + Math.random() * 80 };
      setFloats((l) => [...l.slice(-24), f]);
      setTimeout(() => setFloats((l) => l.filter((x) => x.id !== f.id)), 3200);
    });
    es.addEventListener('media', (e) => !isHost && setMedia(JSON.parse((e as MessageEvent).data) as Media));
    es.addEventListener('state', (e) => {
      if ((JSON.parse((e as MessageEvent).data) as { status: string }).status === 'ended') {
        setEnded(true);
        es.close();
        router.refresh();
      }
    });
    // cuando la cámara del anfitrión llega después de que alguien entró
    const t = setInterval(() => {
      if (local.current && waiting.size) for (const w of waiting) (waiting.delete(w), void offerTo(w));
    }, 500);
    const conns = pcs.current;
    return () => {
      clearInterval(t);
      es.close();
      for (const id of [...conns.keys()]) closePeer(id);
    };
  }, [session.id, session.mode, isHost, ended, reconnect, newPeer, offerTo, closePeer, signal, router]);

  // quien mira suma su asistencia una vez (el worker da el XP)
  useEffect(() => {
    if (isHost) return;
    const t = setTimeout(() => void markAttended(session.id), 60_000);
    return () => clearTimeout(t);
  }, [isHost, session.id]);

  /* ---------- controles del anfitrión ---------- */
  const pushMedia = (m: Media) => {
    setMedia(m);
    void setLiveMedia(session.id, m);
  };
  const toggleMic = () => {
    const on = !media.mic;
    local.current?.getAudioTracks().forEach((t) => (t.enabled = on));
    pushMedia({ ...media, mic: on });
  };
  const toggleCam = () => {
    const on = !media.cam;
    camTrack.current && (camTrack.current.enabled = on);
    pushMedia({ ...media, cam: on });
  };
  const replaceVideo = async (track: MediaStreamTrack) => {
    for (const pc of pcs.current.values()) for (const s of pc.getSenders()) if (s.track?.kind === 'video') await s.replaceTrack(track);
    const s = local.current!;
    for (const t of s.getVideoTracks()) s.removeTrack(t);
    s.addTrack(track);
    if (video.current) video.current.srcObject = s;
  };
  const toggleScreen = async () => {
    if (!local.current) return;
    if (media.screen) {
      local.current.getVideoTracks()[0]?.stop();
      if (camTrack.current) await replaceVideo(camTrack.current);
      return pushMedia({ ...media, screen: false });
    }
    try {
      const d = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 15 }, audio: false });
      const tr = d.getVideoTracks()[0]!;
      tr.onended = () => {
        if (camTrack.current) void replaceVideo(camTrack.current);
        setMedia((m) => ({ ...m, screen: false }));
        void setLiveMedia(session.id, { ...media, screen: false });
      };
      await replaceVideo(tr);
      pushMedia({ ...media, screen: true });
    } catch {
      /* canceló el selector */
    }
  };
  const finish = async () => {
    if (!confirm('¿Terminar la transmisión para todas las personas?')) return;
    const r = await endLive(session.id);
    if (!r.ok) return toast(r.error, true);
    local.current?.getTracks().forEach((t) => t.stop());
    setEnded(true);
    router.refresh();
  };

  /* ---------- chat ---------- */
  const [text, setText] = useState('');
  const [question, setQuestion] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  useEffect(() => {
    const el = list.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages]);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    setText('');
    stick.current = true;
    const r = await sendLiveMessage({ id: session.id, body, question });
    if (!r.ok) (setText(body), toast(r.error, true));
    else if (r.data) setMessages((m) => (m.some((x) => x.id === r.data!.id) ? m : [...m, r.data!]));
    setQuestion(false);
  };
  const pinned = useMemo(() => messages.filter((m) => m.kind === 'pinned').at(-1), [messages]);
  const react = (emoji: string) => void reactLive(session.id, emoji);

  return (
    <div className="stage">
      <div className="stage-main">
        <div className="stage-video" data-host={isHost}>
          {session.mode === 'embed' && session.embedUrl ? (
            <iframe src={session.embedUrl} title={session.title} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen />
          ) : (
            <>
              <video ref={video} autoPlay playsInline muted={isHost || muted} data-mirror={isHost && !media.screen} />
              {!hasVideo && (
                <div className="stage-wait">
                  <span className="stage-wait-ring" />
                  <b>{isHost ? (camError ? 'Cámara no disponible' : 'Encendiendo tu cámara…') : ended ? 'La transmisión terminó' : connected ? 'Recibiendo video…' : `Conectando con ${session.hostName.split(' ')[0]}…`}</b>
                  <span>{isHost ? (camError ?? 'Tu navegador te pedirá permiso.') : 'Si tarda, revisa tu conexión o recarga la página.'}</span>
                </div>
              )}
              {!isHost && hasVideo && !media.cam && !media.screen && (
                <div className="stage-wait">
                  <Avatar name={session.hostName} size={64} />
                  <b>Cámara en pausa</b>
                </div>
              )}
              {!isHost && hasVideo && muted && (
                <button type="button" className="stage-unmute" onClick={() => (setMuted(false), void video.current?.play())}>
                  <Icon name="volume_up" fill /> Activar sonido
                </button>
              )}
            </>
          )}

          <div className="stage-top">
            <span className="live-badge">
              <span className="live-dot" /> {ended ? 'Terminó' : 'En vivo'}
            </span>
            <span className="stage-chip tnum">{now === null ? '··:··' : elapsed(session.startedAt, now)}</span>
            <span className="stage-chip tnum" title="Personas conectadas">
              <Icon name="visibility" size={16} /> {viewers}
            </span>
            {!isHost && !media.mic && <span className="stage-chip warn">Micrófono en silencio</span>}
          </div>

          <div className="stage-floats" aria-hidden="true">
            {floats.map((f) => (
              <span key={f.id} style={{ left: `${f.x}%` }}>
                {f.emoji}
              </span>
            ))}
          </div>

          {isHost && !ended && (
            <div className="stage-controls" role="toolbar" aria-label="Controles de la transmisión">
              {session.mode === 'camera' && (
                <>
                  <button type="button" className="sc-btn" data-off={!media.mic} onClick={toggleMic} aria-pressed={!media.mic} title={media.mic ? 'Silenciar micrófono' : 'Activar micrófono'}>
                    <Icon name={media.mic ? 'mic' : 'mic_off'} fill />
                  </button>
                  <button type="button" className="sc-btn" data-off={!media.cam} onClick={toggleCam} aria-pressed={!media.cam} title={media.cam ? 'Apagar cámara' : 'Encender cámara'}>
                    <Icon name={media.cam ? 'videocam' : 'videocam_off'} fill />
                  </button>
                  <button type="button" className="sc-btn" data-on={media.screen} onClick={() => void toggleScreen()} aria-pressed={media.screen} title={media.screen ? 'Dejar de compartir' : 'Compartir pantalla'}>
                    <Icon name={media.screen ? 'stop_screen_share' : 'present_to_all'} fill />
                  </button>
                </>
              )}
              <button
                type="button"
                className="sc-btn"
                onClick={() => void navigator.clipboard?.writeText(location.href).then(() => toast('Enlace copiado'))}
                title="Copiar enlace de la sala"
              >
                <Icon name="link" />
              </button>
              <button type="button" className="sc-end" onClick={() => void finish()}>
                <Icon name="call_end" fill /> Terminar
              </button>
            </div>
          )}
        </div>

        <div className="stage-info">
          <div className="stack" style={{ gap: 6, minWidth: 0 }}>
            <h1 className="stage-title">{session.title}</h1>
            <span className="t-body-m c-variant">
              Con <b className="c-on">{session.hostName}</b>
              {session.description && ` · ${session.description}`}
            </span>
          </div>
          {!ended && (
            <div className="stage-reacts" aria-label="Reaccionar">
              {REACTIONS.map((r) => (
                <button key={r} type="button" onClick={() => react(r)} aria-label={`Reaccionar ${r}`}>
                  {r}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <aside className="stage-chat" aria-label="Chat de la clase">
        <header className="chat-h">
          <b>Chat de la clase</b>
          <span className="t-label-m c-variant tnum">{viewers} conectadas</span>
        </header>
        {pinned && (
          <div className="chat-pin">
            <Icon name="push_pin" fill size={16} />
            <span>
              <b>{pinned.name.split(' ')[0]}</b> {pinned.body}
            </span>
            {moderator && (
              <button type="button" onClick={() => void moderateMessage(session.id, pinned.id, 'unpin')} aria-label="Desfijar">
                <Icon name="close" size={16} />
              </button>
            )}
          </div>
        )}
        <div
          className="chat-list"
          ref={list}
          onScroll={(e) => {
            const el = e.currentTarget;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
          }}
          aria-live="polite"
        >
          {messages.length === 0 && <p className="chat-empty">Saluda y cuéntanos desde dónde te conectas ✨</p>}
          {messages.map((m) => (
            <div key={m.id} className="chat-msg" data-kind={m.kind} data-staff={m.role !== 'alumno'} data-me={m.userId === me.id}>
              <Avatar name={m.name} size={32} />
              <div className="chat-body">
                <span className="chat-meta">
                  <b>{m.userId === me.id ? 'Tú' : m.name.split(' ')[0]}</b>
                  {m.role !== 'alumno' && <span className="chat-badge">{m.badge ?? 'Equipo'}</span>}
                  {m.kind === 'question' && <span className="chat-badge q">Pregunta</span>}
                  <time className="tnum" suppressHydrationWarning>{new Date(m.createdAt).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })}</time>
                </span>
                <p>{m.body}</p>
              </div>
              {moderator && !ended && (
                <span className="chat-mod">
                  <button type="button" onClick={() => void moderateMessage(session.id, m.id, 'pin')} title="Fijar" aria-label="Fijar mensaje">
                    <Icon name="push_pin" size={16} />
                  </button>
                  <button type="button" onClick={() => void moderateMessage(session.id, m.id, 'remove')} title="Ocultar" aria-label="Ocultar mensaje">
                    <Icon name="delete" size={16} />
                  </button>
                </span>
              )}
            </div>
          ))}
        </div>
        {ended ? (
          <p className="chat-closed">La transmisión terminó. El chat quedó guardado.</p>
        ) : (
          <form className="chat-form" onSubmit={send}>
            <button type="button" className="chat-q" aria-pressed={question} onClick={() => setQuestion((q) => !q)} title="Marcar como pregunta para Ximena">
              <Icon name="help" fill={question} />
            </button>
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder={question ? 'Escribe tu pregunta…' : 'Escribe un mensaje…'} aria-label="Mensaje" />
            <button type="submit" className="chat-send" disabled={!text.trim()} aria-label="Enviar">
              <Icon name="send" fill />
            </button>
          </form>
        )}
      </aside>
    </div>
  );
}
