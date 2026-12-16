import { useEffect, useRef, useState } from 'react';
import { Bell, BellRing, Check, CheckCheck, CheckCircle2, FileCheck2, X } from 'lucide-react';
import type { AppNotification } from '../types';
import { formatShortDate } from '../api';

export function isDesktopNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export async function requestDesktopNotifications(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (!isDesktopNotificationSupported()) return 'unsupported';
  try {
    return await window.Notification.requestPermission();
  } catch {
    return window.Notification.permission;
  }
}

export function fireDesktopNotification(title: string, body: string): void {
  if (!isDesktopNotificationSupported()) return;
  if (window.Notification.permission !== 'granted') return;
  try {
    const n = new window.Notification(title, {
      body,
      tag: title,
    });
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {
    // Ignore blocked browser notification contexts
  }
}

interface NotificationCenterProps {
  notifications: AppNotification[];
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onNavigate: (notif: AppNotification) => void;
}

export function NotificationCenter({
  notifications,
  onMarkRead,
  onMarkAllRead,
  onNavigate,
}: NotificationCenterProps) {
  const [open, setOpen] = useState(false);
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    isDesktopNotificationSupported() ? window.Notification.permission : 'unsupported',
  );
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const handleEnableDesktop = async () => {
    const res = await requestDesktopNotifications();
    setPerm(res);
    if (res === 'granted') {
      fireDesktopNotification(
        'Atelier RFQ Desktop Alerts Enabled',
        'You will now receive instant out-of-app alerts when Purchase Orders are issued or acknowledged.',
      );
    }
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Notifications"
        title="Notifications & Desktop Alerts"
        className="pressable relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#e5e5e5] bg-[#f7f7f7] text-[#141413] hover:border-[#141413]"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#ff385c] px-1 text-[10px] font-bold text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute top-11 right-0 z-50 w-80 overflow-hidden rounded-2xl border border-[#e5e5e5] bg-white shadow-xl sm:w-96">
          <div className="flex items-center justify-between border-b border-[#e5e5e5] px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-[13.5px] font-semibold text-[#141413]">
                Notifications
              </span>
              {unreadCount > 0 && (
                <span className="rounded-full bg-[#fef2f2] px-2 py-0.5 text-[10.5px] font-semibold text-[#c13515]">
                  {unreadCount} new
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#0066cc] hover:underline"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Mark all read
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-full p-1 text-[#87867f] hover:text-[#141413]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Out-of-App Browser Notification Bar */}
          <div className="flex items-center justify-between gap-2 border-b border-[#e5e5e5] bg-[#f7f7f7] px-4 py-2.5 text-[11.5px]">
            {perm === 'granted' ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-[#1b6b46]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Out-of-app browser alerts active
              </span>
            ) : perm === 'denied' ? (
              <span className="text-[#5e5d59]">
                Desktop alerts blocked in browser settings (in-app alerts active)
              </span>
            ) : perm === 'default' ? (
              <>
                <span className="text-[#5e5d59]">Get OS alerts outside this tab:</span>
                <button
                  type="button"
                  onClick={handleEnableDesktop}
                  className="pressable inline-flex items-center gap-1.5 rounded-full bg-[#ff385c] px-3 py-1 text-[11px] font-medium text-white hover:bg-[#e00b41]"
                >
                  <BellRing className="h-3 w-3" />
                  Enable Desktop Alerts
                </button>
              </>
            ) : (
              <span className="text-[#5e5d59]">In-app real-time notification feed</span>
            )}
          </div>

          {/* Notification Items */}
          <div className="max-h-80 divide-y divide-[#e5e5e5] overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="px-4 py-8 text-center text-[13px] text-[#5e5d59]">
                No notifications yet. You will be alerted here and via desktop notification as soon as a vendor acknowledges a PO.
              </div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  onClick={() => {
                    if (!n.is_read) onMarkRead(n.id);
                    onNavigate(n);
                    setOpen(false);
                  }}
                  className={`cursor-pointer px-4 py-3.5 transition hover:bg-[#f7f7f7] ${
                    n.is_read
                      ? 'bg-white opacity-80'
                      : 'border-l-[3px] border-l-[#ff385c] bg-[#f7f7f7]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {!n.is_read && (
                        <span className="h-2 w-2 shrink-0 rounded-full bg-[#ff385c]" />
                      )}
                      <FileCheck2 className="h-3.5 w-3.5 shrink-0 text-[#5e5d59]" />
                      <span className="text-[12.5px] font-semibold text-[#141413]">
                        {n.title}
                      </span>
                    </div>
                    {!n.is_read && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onMarkRead(n.id);
                        }}
                        title="Mark read"
                        className="shrink-0 rounded p-0.5 text-[#87867f] hover:text-[#141413]"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="mt-1 text-[12px] leading-relaxed text-[#5e5d59]">
                    {n.message}
                  </p>
                  <div className="mt-1.5 text-[10.5px] text-[#87867f]">
                    {formatShortDate(n.created_at)}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
