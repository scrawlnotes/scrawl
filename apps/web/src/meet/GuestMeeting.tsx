import { locale, t } from '@scrawlnotes/i18n';
import { type FormEvent, type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { canShareScreen, chosenDevices, type DeviceKind, keepDevice, toggleCamera, toggleMic, toggleScreen, useCalls } from '../calls/room';
import { BarButton, CallFace, clockOf, MediaButtons, Stage, useNow } from '../calls/stage';
import { Icon, type IconName } from '../Icon';
import { isIosApp } from '../storage';
import { askAgain, type GuestMessage, type GuestSnapshot, knock, leave, load, say, showChat, useGuest } from './guest';

// A meeting's guest page (design/calls.md 3.6; the mockup's guest pages): before coming in, as
// Meet's, the camera's picture with the mic and camera on it and the devices under it, and on the
// right what the meeting is and the way in; then waiting at the door; then the call, as the team's
// but without People, its chat beside it.

/** The camera's picture before coming in, the microphone and camera chosen, and the devices to choose from. */
function usePreview(on: boolean) {
  const [mic, setMic] = useState(true);
  const [camera, setCamera] = useState(true);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [devices, setDevices] = useState<Record<DeviceKind, MediaDeviceInfo[]>>({ audioinput: [], audiooutput: [], videoinput: [] });
  const [chosen, setChosen] = useState(chosenDevices);

  // Asking for both once lets the browser name the devices; the sound itself is not kept.
  useEffect(() => {
    if (!on || !navigator.mediaDevices) return;
    let live = true;
    let got: MediaStream | null = null;
    const video = camera ? { deviceId: chosen.videoinput ? { ideal: chosen.videoinput } : undefined } : false;
    void navigator.mediaDevices
      .getUserMedia({ video, audio: mic ? { deviceId: chosen.audioinput ? { ideal: chosen.audioinput } : undefined } : false })
      .catch(() => (video ? navigator.mediaDevices.getUserMedia({ video }) : null))
      .catch(() => null)
      .then(async (media) => {
        got = media;
        for (const track of media?.getAudioTracks() ?? []) track.stop();
        if (!live) return void media?.getTracks().forEach((track) => track.stop());
        setStream(media);
        const all = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        if (!live) return;
        const of = (kind: DeviceKind) => all.filter((device) => device.kind === kind && device.deviceId);
        setDevices({ audioinput: of('audioinput'), audiooutput: 'setSinkId' in HTMLMediaElement.prototype ? of('audiooutput') : [], videoinput: of('videoinput') });
      });
    return () => {
      live = false;
      got?.getTracks().forEach((track) => track.stop());
      setStream(null);
    };
  }, [on, camera, chosen.videoinput]);

  const choose = (kind: DeviceKind, id: string) => {
    keepDevice(kind, id);
    setChosen({ ...chosen, [kind]: id });
  };
  return { mic, setMic, camera, setCamera, stream: camera ? stream : null, devices, chosen, choose };
}

function PreviewVideo({ stream }: { stream: MediaStream }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (video.current) video.current.srcObject = stream;
  }, [stream]);
  return <video ref={video} className="vc-video cover mirror" autoPlay playsInline muted />;
}

function DeviceSelect({ icon, kind, devices, chosen, onChoose }: { icon: IconName; kind: DeviceKind; devices: MediaDeviceInfo[]; chosen?: string; onChoose: (kind: DeviceKind, id: string) => void }) {
  if (!devices.length) return null;
  const label = { audioinput: t('call.microphone'), audiooutput: t('call.speaker'), videoinput: t('call.cameras') }[kind];
  return (
    <label className="gm-dev" title={label}>
      <Icon name={icon} />
      <select aria-label={label} value={chosen && devices.some((device) => device.deviceId === chosen) ? chosen : devices[0]!.deviceId} onChange={(event) => onChoose(kind, event.target.value)}>
        {devices.map((device) => (
          <option key={device.deviceId} value={device.deviceId}>
            {device.label || t('call.deviceDefault')}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Before coming in: the picture and the devices on the left; the meeting, the name and the password, or the door's answer, on the right. */
function Door({ guest }: { guest: GuestSnapshot }) {
  const door = guest.door!;
  const asking = guest.step === 'asking';
  const preview = usePreview(guest.step === 'ready' || asking);
  const [name, setName] = useState(guest.name);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    void knock(name, password, { mic: preview.mic, camera: preview.camera }).finally(() => setBusy(false));
  };
  const toggleLabel = (on: boolean, words: [string, string]) => (on ? words[0] : words[1]);
  return (
    <div className="gm-page">
      <div className="gm-pre">
        <div>
          <div className="gm-prev">
            <div className="vc-tile">
              {preview.stream ? (
                <PreviewVideo stream={preview.stream} />
              ) : (
                <span className="vc-face">
                  <CallFace id={name || 'guest'} name={name || '?'} size="xl" />
                </span>
              )}
              {!preview.camera && <span className="vc-nm">{t('guest.cameraOff')}</span>}
            </div>
            <span className="gm-tg">
              <button type="button" className={preview.mic ? '' : 'off'} aria-label={toggleLabel(preview.mic, [t('guest.micOn'), t('guest.micOff')])} title={toggleLabel(preview.mic, [t('guest.micOn'), t('guest.micOff')])} onClick={() => preview.setMic(!preview.mic)} disabled={asking}>
                <Icon name={preview.mic ? 'mic' : 'micOff'} />
              </button>
              <button type="button" className={preview.camera ? '' : 'off'} aria-label={toggleLabel(preview.camera, [t('guest.cameraOn'), t('guest.cameraOffAction')])} title={toggleLabel(preview.camera, [t('guest.cameraOn'), t('guest.cameraOffAction')])} onClick={() => preview.setCamera(!preview.camera)} disabled={asking}>
                <Icon name={preview.camera ? 'video' : 'videoOff'} />
              </button>
            </span>
          </div>
          <div className="gm-devs">
            <DeviceSelect icon="mic" kind="audioinput" devices={preview.devices.audioinput} chosen={preview.chosen.audioinput} onChoose={preview.choose} />
            <DeviceSelect icon="speaker" kind="audiooutput" devices={preview.devices.audiooutput} chosen={preview.chosen.audiooutput} onChoose={preview.choose} />
            <DeviceSelect icon="video" kind="videoinput" devices={preview.devices.videoinput} chosen={preview.chosen.videoinput} onChoose={preview.choose} />
          </div>
        </div>
        <div className="gm-form">
          <h1>{door.name}</h1>
          <p>{t('guest.meetingOn', { name: door.by, host: guest.host })}</p>
          {asking ? (
            <>
              <div className="gm-wait" role="status">
                <span className="gm-spin" />
                <span>
                  <b>{t('guest.asking')}</b>
                  <small>{guest.team ? t('guest.waiting') : t('guest.waitingTeam')}</small>
                </span>
              </div>
              <button type="button" className="gm-plain" onClick={leave}>
                {t('guest.cancel')}
              </button>
            </>
          ) : guest.step === 'denied' ? (
            <>
              <div className="gm-wait no" role="alert">
                <Icon name="lock" />
                <b>{t('guest.denied')}</b>
              </div>
              <button type="button" className="gm-plain" onClick={askAgain}>
                {t('guest.askAgain')}
              </button>
            </>
          ) : (
            <form onSubmit={submit}>
              <label>
                {t('guest.yourName')}
                <input className="vc-in" value={name} autoFocus autoComplete="name" maxLength={80} onChange={(event) => setName(event.target.value)} />
              </label>
              {door.password && (
                <label>
                  {t('guest.password')}
                  <input className="vc-in mono" value={password} inputMode="numeric" autoComplete="off" maxLength={40} onChange={(event) => setPassword(event.target.value)} />
                </label>
              )}
              {guest.error && (
                <p className="gm-err" role="alert">
                  {guest.error}
                </p>
              )}
              <button type="submit" className="gm-go" disabled={busy || !name.trim() || (door.password && !password.trim())}>
                {t('guest.ask')}
              </button>
            </form>
          )}
        </div>
      </div>
      <div className="gm-foot">
        {!asking && <ToScrawl />}
        Scrawl · {guest.host}
      </div>
    </div>
  );
}

/** A message of the meeting's chat: who, when, and its words; its files by name, which a guest does not open. */
function Message({ message }: { message: GuestMessage }) {
  return (
    <div className={`gm-msg${message.mine ? ' mine' : ''}`}>
      <div className="mh">
        <b>{message.name}</b>
        <small>{new Date(message.at).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' })}</small>
      </div>
      {message.deleted ? (
        <p className="gone">{t('guest.deleted')}</p>
      ) : (
        <>
          {message.body && <p>{message.body}</p>}
          {message.files.map((file) => (
            <p key={file} className="file">
              <Icon name="clip" />
              {file}
            </p>
          ))}
        </>
      )}
    </div>
  );
}

/** The meeting's chat beside the call: its messages, and a box to write in; Enter sends, Shift+Enter a new line. */
function GuestChat({ guest, title }: { guest: GuestSnapshot; title: string }) {
  const [text, setText] = useState('');
  const [failed, setFailed] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
    showChat(true);
  }, [guest.messages.length]);
  const send = () => {
    const body = text.trim();
    if (!body) return;
    setText('');
    setFailed(false);
    void say(body).then((sent) => {
      if (!sent) {
        setText(body);
        setFailed(true);
      }
    });
  };
  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send();
    }
  };
  return (
    <aside className="vc-side gm-chat">
      <div className="hd">
        <b>{t('call.chat')}</b>
        <button type="button" className="x" aria-label={t('guest.cancel')} onClick={() => showChat(false)}>
          <Icon name="close" />
        </button>
      </div>
      <div className="list" ref={list}>
        {guest.messages.length ? guest.messages.map((message) => <Message key={message.id} message={message} />) : <p className="none">{t('meet.noMessages')}</p>}
      </div>
      {failed && <p className="gm-err">{t('guest.notSent')}</p>}
      <div className="box">
        <textarea rows={1} value={text} placeholder={t('guest.message', { name: title })} aria-label={t('guest.message', { name: title })} onChange={(event) => setText(event.target.value)} onKeyDown={onKey} />
        <button type="button" aria-label={t('guest.send')} title={t('guest.send')} disabled={!text.trim()} onClick={send}>
          <Icon name="send" />
        </button>
      </div>
    </aside>
  );
}

/** In the call: its name and clock at the top, the people, the bar at its foot; no People, which is the team's to answer. */
function GuestCall({ guest }: { guest: GuestSnapshot }) {
  const { current } = useCalls();
  const [pop, setPop] = useState<'mic' | 'camera' | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const live = current?.state === 'in';
  const now = useNow(live);
  useEffect(() => {
    if (!pop) return;
    const away = (event: PointerEvent) => !bar.current?.contains(event.target as Node) && setPop(null);
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [pop]);
  if (!current) return null;
  const title = guest.door?.name ?? '';
  const unread = current.chatOpen ? 0 : guest.messages.filter((message) => !message.mine && message.seq > current.seenSeq).length;
  return (
    <div className="vc-call gm-call">
      <div className="vc-stage">
        <div className="vc-top">
          <b>{title}</b>
          {live && guest.startedAt !== null && <span className="tm">{clockOf(now - guest.startedAt)}</span>}
        </div>
        <div className="vc-mid">
          <Stage current={current} />
        </div>
        {current.sharing && live && (
          <div className="vc-sharing">
            <Icon name="screen" />
            {t('call.sharing')}
            <button type="button" onClick={toggleScreen}>
              {t('call.stopShare')}
            </button>
          </div>
        )}
        <div className="vc-bar" ref={bar} inert={!live}>
          <MediaButtons current={current} pop={pop} toggle={(which) => setPop(pop === which ? null : which)} onMic={toggleMic} onCamera={toggleCamera} />
          {canShareScreen() && <BarButton icon="screen" label={current.sharing ? t('call.stopShare') : t('call.share')} className={current.sharing ? 'on' : ''} onClick={toggleScreen} />}
          <BarButton icon="chat" label={t('call.chat')} className={current.chatOpen ? 'on' : ''} count={unread} onClick={() => showChat(!current.chatOpen)} />
          <BarButton icon="hangUp" label={t('call.leave')} className="leave" onClick={leave} />
        </div>
      </div>
      {current.chatOpen && <GuestChat guest={guest} title={title} />}
    </div>
  );
}

/** In the iPhone app there is no tab to close: the way to the app itself. */
const ToScrawl = () =>
  isIosApp ? (
    <button type="button" className="gm-plain" onClick={() => location.replace('/')}>
      {t('guest.toScrawl')}
    </button>
  ) : null;

/** What is said in the page's middle when there is nothing else: no such link, a deleted meeting, the meeting over. */
function Said({ title, words, children }: { title?: string; words: string; children?: ReactNode }) {
  return (
    <div className="gm-page">
      <div className="gm-said">
        {title && <h1>{title}</h1>}
        <p>{words}</p>
        {children}
        <ToScrawl />
      </div>
    </div>
  );
}

export function GuestMeeting() {
  const guest = useGuest();
  const { current } = useCalls();
  useEffect(() => void load(), []);
  if (guest.step === 'loading') return <div className="gm-page" />;
  if (guest.step === 'nowhere') return <Said words={t('guest.nowhere')} />;
  if (guest.step === 'gone') return <Said words={t('meet.gone')} />;
  if (guest.step === 'in' && current && current.state !== 'ended') return <GuestCall guest={guest} />;
  if (guest.step === 'in' || guest.step === 'over') {
    const why = guest.why ?? current?.why ?? t('guest.ended');
    return (
      <Said title={guest.door?.name} words={why}>
        <button
          type="button"
          className="gm-go"
          onClick={() => {
            leave();
            askAgain();
          }}
        >
          {t('guest.joinAgain')}
        </button>
      </Said>
    );
  }
  if (!guest.door)
    return (
      <Said words={guest.error ?? t('guest.notReached')}>
        <button type="button" className="gm-go" onClick={() => void load()}>
          {t('sync.retry')}
        </button>
      </Said>
    );
  return <Door guest={guest} />;
}
