'use client';

import { useEffect, useRef, useState } from 'react';
import { useActivityFeed } from '@/lib/hooks/useActivityFeed';

type Scope = 'staff' | 'customer';

export function ActivityAlerts({ scope, slug }: { scope: Scope; slug?: string }) {
  const events = useActivityFeed({
    scope,
    slug,
    channels: ['messages', 'orders', 'reservations'],
    intervalMs: 4000,
  });
  const [permission, setPermission] = useState<NotificationPermission>('default');
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [unread, setUnread] = useState(0);
  const lastHandled = useRef('0');
  const audio = useRef<AudioContext | null>(null);

  useEffect(() => {
    if ('Notification' in window) setPermission(Notification.permission);
    setSoundEnabled(window.localStorage.getItem('sugar-alert-sound') === 'on');
  }, []);

  useEffect(() => {
    const fresh = events.filter((event) => {
      if (BigInt(event.id) <= BigInt(lastHandled.current)) return false;
      return true;
    });
    if (!fresh.length) return;
    lastHandled.current = fresh[fresh.length - 1].id;
    setUnread((count) => Math.min(99, count + fresh.length));

    const latest = fresh[fresh.length - 1];
    const message = latest.channel === 'messages'
      ? (scope === 'staff' ? 'A customer sent your team a message.' : 'The restaurant replied to your message.')
      : latest.channel === 'orders'
        ? (scope === 'staff' ? 'A new order or order update needs attention.' : 'Your order has been updated.')
        : (scope === 'staff' ? 'A reservation needs your attention.' : 'Your reservation has been updated.');
    const title = latest.channel === 'messages' ? 'New message' : latest.channel === 'orders' ? 'Order update' : 'Reservation update';

    if (document.visibilityState === 'hidden' && permission === 'granted') {
      try {
        new Notification(title, { body: message, tag: `sugar-${latest.channel}-${latest.entity_id ?? latest.id}` });
      } catch { /* Browser notification support varies. */ }
    }

    if (soundEnabled) playCue(audio);
  }, [events, permission, scope, soundEnabled]);

  const enableNotifications = async () => {
    if (!('Notification' in window)) return;
    const next = await Notification.requestPermission();
    setPermission(next);
  };

  const toggleSound = async () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    window.localStorage.setItem('sugar-alert-sound', next ? 'on' : 'off');
    if (next) {
      try {
        const AudioContextClass = window.AudioContext;
        audio.current ??= new AudioContextClass();
        await audio.current.resume();
        playCue(audio);
      } catch { /* Sound remains opt-in; unsupported devices stay silent. */ }
    }
  };

  return (
    <div className="sugar-alert-controls" aria-label="Notification settings">
      <button
        type="button"
        onClick={() => { setUnread(0); void enableNotifications(); }}
        title={permission === 'granted' ? 'Browser notifications enabled' : 'Enable browser notifications'}
        aria-label={permission === 'granted' ? 'Browser notifications enabled' : 'Enable browser notifications'}
        className="sugar-alert-button"
      >
        <span aria-hidden="true">♧</span>
        {unread > 0 ? <span className="sugar-alert-count">{unread > 9 ? '9+' : unread}</span> : null}
      </button>
      <button
        type="button"
        onClick={() => void toggleSound()}
        title={soundEnabled ? 'Turn notification sounds off' : 'Turn notification sounds on'}
        aria-label={soundEnabled ? 'Turn notification sounds off' : 'Turn notification sounds on'}
        className={`sugar-alert-button ${soundEnabled ? 'is-enabled' : ''}`}
      >
        <span aria-hidden="true">{soundEnabled ? '♫' : '♪'}</span>
      </button>
    </div>
  );
}

function playCue(audio: React.MutableRefObject<AudioContext | null>) {
  try {
    const AudioContextClass = window.AudioContext;
    audio.current ??= new AudioContextClass();
    if (audio.current.state === 'suspended') void audio.current.resume();
    const context = audio.current;
    const now = context.currentTime;
    [880, 1174.66].forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, now + index * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.12, now + index * 0.12 + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + index * 0.12 + 0.22);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(now + index * 0.12);
      oscillator.stop(now + index * 0.12 + 0.24);
    });
  } catch { /* Audio is a progressive enhancement. */ }
}
