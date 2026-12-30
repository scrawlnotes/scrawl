import { t } from '@scrawlnotes/i18n';
import type { Track } from 'livekit-client';
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { hueOf } from '../hue';
import { Icon, type IconName } from '../Icon';
import { type CallPerson, chooseDevice, type DeviceKind, type InCall, leaveCall } from './room';

// The call's screen as both the app and a meeting's guest page show it (design/calls.md 2.4, 3.6):
// pictures, the stage, the bar's buttons, the devices. Nothing here knows the app's servers.

/** Now, again every second (or `every`) while `on`: a call's clock. */
export function useNow(on: boolean, every = 1000): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!on) return;
    const timer = window.setInterval(() => setNow(Date.now()), every);
    return () => window.clearInterval(timer);
  }, [on, every]);
  // Drawn between two ticks, as for a meeting that just came, it is the time then, not the last tick's.
  return on ? Date.now() : now;
}

/** How long a call has lasted, as its clock shows it: 3:12, 1:04:31. */
export function clockOf(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  return hours ? `${hours}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}` : `${two(Math.floor(seconds / 60))}:${two(seconds % 60)}`;
}

type FaceProps = { id: string; name: string; size: 'md' | 'xl' };

/** A face by its initial, in its colour; the app shows people's pictures instead (`showFacesWith`). */
let FaceShown = ({ id, name, size }: FaceProps): ReactNode => (
  <span className={`ch-face ${size} h${hueOf(id)}`} aria-hidden="true">
    {(name.trim()[0] ?? '?').toUpperCase()}
  </span>
);

/** The faces the call shows: the app's, with pictures. */
export function showFacesWith(face: (props: FaceProps) => ReactNode) {
  FaceShown = face;
}

export const CallFace = (props: FaceProps) => <>{FaceShown(props)}</>;

/** A camera's or a screen's picture, as LiveKit gives it. */
export function TrackVideo({ track, mirror = false, fit = 'cover' }: { track: Track; mirror?: boolean; fit?: 'cover' | 'contain' }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    track.attach(element);
    return () => void track.detach(element);
  }, [track]);
  return <video ref={video} className={`vc-video ${fit}${mirror ? ' mirror' : ''}`} autoPlay playsInline muted />;
}

/** Someone in the call: their camera's picture, or their face while it is off; their name at the foot, the mic struck through when muted, green while they speak. */
export function Tile({ person, className = '', named = true }: { person: CallPerson; className?: string; named?: boolean }) {
  return (
    <div className={`vc-tile${person.speaking ? ' speak' : ''}${className ? ` ${className}` : ''}`}>
      {person.camera ? (
        <TrackVideo track={person.camera} mirror={person.mirrored} />
      ) : (
        <span className="vc-face">
          <CallFace id={person.identity} name={person.name} size="xl" />
        </span>
      )}
      {named && (
        <span className="vc-nm">
          {!person.mic && <Icon name="micOff" />}
          {person.me ? t('call.you') : person.name}
        </span>
      )}
    </div>
  );
}

/** What the call's middle shows: why it ended, joining, a screen shared with the faces under it, two people, or the grid. */
export function Stage({ current, onPorts }: { current: InCall; onPorts?: () => void }) {
  if (current.state === 'ended')
    return (
      <p className="vc-say">
        {current.why}
        {current.ports && onPorts && (
          <button type="button" className="vc-help" onClick={() => (leaveCall(), onPorts())}>
            {t('call.portsHelp')}
          </button>
        )}
      </p>
    );
  if (current.state === 'joining') return <p className="vc-say">{t('call.joining')}</p>;
  const others = current.people.filter((person) => !person.me);
  const mine = current.people.find((person) => person.me);
  if (current.screen)
    return (
      <div className="vc-share">
        <div className="vc-shot">
          <TrackVideo track={current.screen.track} fit="contain" />
          <span className="vc-nm">{current.screen.identity === mine?.identity ? t('call.sharing') : t('call.screenOf', { name: current.screen.name })}</span>
        </div>
        <div className="vc-row">
          {current.people.map((person) => (
            <Tile key={person.identity} person={person} />
          ))}
        </div>
      </div>
    );
  if (others.length === 1 && mine)
    return (
      <div className="vc-one">
        <Tile person={others[0]!} />
        <Tile person={mine} className="pip" />
      </div>
    );
  // Up to 20 (design/calls.md 2.8): as many columns as keep the tiles large, as many rows as fit the stage.
  const count = current.people.length;
  const columns = count <= 3 ? Math.max(count, 1) : count === 4 ? 2 : count <= 9 ? 3 : count <= 16 ? 4 : 5;
  return (
    <div className="vc-grid" style={{ '--cols': columns, '--rows': Math.max(1, Math.ceil(count / columns)) } as CSSProperties}>
      {current.people.map((person) => (
        <Tile key={person.identity} person={person} />
      ))}
    </div>
  );
}

/** A button of the call's bar: its icon, ⌃ where it has devices to choose, its name under it. */
export function BarButton({ icon, label, onClick, className = '', count = 0, more, open = false, children }: {
  icon: IconName;
  label: string;
  onClick: () => void;
  className?: string;
  count?: number;
  /** The devices of a microphone or a camera. */
  more?: () => void;
  open?: boolean;
  children?: ReactNode;
}) {
  return (
    <span className={`vc-b${className ? ` ${className}` : ''}${open ? ' open' : ''}`}>
      <span className="rw">
        <button type="button" className="bx" aria-label={label} onClick={onClick}>
          <Icon name={icon} />
          {count > 0 && <em>{count}</em>}
        </button>
        {more && (
          <button type="button" className="dd" aria-label={t('call.devices')} aria-expanded={open} onClick={more}>
            <Icon name="chevron" />
          </button>
        )}
      </span>
      <small>{label}</small>
      {children}
    </span>
  );
}

/** Mute's ⌃: the microphones and the speakers; Camera's: the cameras. The one in use ticked. */
export function Devices({ current, kinds }: { current: InCall; kinds: { kind: DeviceKind; label: string }[] }) {
  return (
    <div className="vc-pop" role="menu">
      {kinds
        .filter(({ kind }) => current.devices[kind].length > 0)
        .map(({ kind, label }, i) => (
          <div key={kind}>
            {i > 0 && <div className="sep" />}
            <div className="cap">{label}</div>
            {current.devices[kind].map((device) => (
              <button type="button" role="menuitemradio" aria-checked={current.chosen[kind] === device.deviceId} key={device.deviceId} className="r" onClick={() => chooseDevice(kind, device.deviceId)}>
                <span className="tk">{current.chosen[kind] === device.deviceId && <Icon name="check" />}</span>
                <span className="nm">{device.label || t('call.deviceDefault')}</span>
              </button>
            ))}
          </div>
        ))}
    </div>
  );
}

/** Mute, Camera and their devices: the bar's first two buttons, with a window of devices that `pop` opens. */
export function MediaButtons({ current, pop, toggle, onMic, onCamera }: { current: InCall; pop: string | null; toggle: (which: 'mic' | 'camera') => void; onMic: () => void; onCamera: () => void }) {
  return (
    <>
      <BarButton icon={current.mic ? 'mic' : 'micOff'} label={current.mic ? t('call.mute') : t('call.unmute')} className={current.mic ? '' : 'off'} onClick={onMic} more={() => toggle('mic')} open={pop === 'mic'}>
        {pop === 'mic' && (
          <Devices
            current={current}
            kinds={[
              { kind: 'audioinput', label: t('call.microphone') },
              { kind: 'audiooutput', label: t('call.speaker') },
            ]}
          />
        )}
      </BarButton>
      <BarButton icon={current.camera ? 'video' : 'videoOff'} label={t('call.camera')} onClick={onCamera} more={() => toggle('camera')} open={pop === 'camera'}>
        {pop === 'camera' && <Devices current={current} kinds={[{ kind: 'videoinput', label: t('call.cameras') }]} />}
      </BarButton>
    </>
  );
}
