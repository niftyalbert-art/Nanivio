import React, { useEffect, useRef, useState } from 'react';
import { Phone, PhoneOff, Video } from 'lucide-react';
import { agoraClient } from '../../lib/agoraClient';
import { Participant } from '../../types';

interface IncomingCallBannerProps {
  caller: Participant;
  callType: 'audio' | 'video';
  onAccept: () => void;
  onDecline: () => void;
}

export const IncomingCallBanner: React.FC<IncomingCallBannerProps> = ({
  caller,
  callType,
  onAccept,
  onDecline,
}) => {
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(() => agoraClient.getLocalStream());
  const isVideo = callType === 'video';

  useEffect(() => {
    let active = true;
    if (isVideo) {
      agoraClient.startLocalPreview('video').then((stream) => {
        if (active && stream) setLocalStream(stream);
      });
    }
    return () => { active = false; };
  }, [isVideo]);

  useEffect(() => {
    if (localVideoRef.current && localStream) localVideoRef.current.srcObject = localStream;
  }, [localStream]);

  const label = isVideo ? 'Incoming video call' : 'Incoming voice call';

  return (
    <div
      id="incoming-call-fullscreen-container"
      className="incoming-call-dock pointer-events-none fixed inset-x-0 top-0 z-[80] flex justify-center px-3 pt-[calc(env(safe-area-inset-top)+0.75rem)] select-none"
    >
      <div
        role="alertdialog"
        aria-live="assertive"
        aria-label={`${label} from ${caller.name}`}
        className="pointer-events-auto w-full max-w-[26rem] rounded-[26px] border border-[#dce5fb] bg-white/95 p-3.5 text-[#11145f] shadow-[0_18px_48px_rgba(10,40,140,0.28)] backdrop-blur-xl animate-in fade-in slide-in-from-top-4 duration-300"
      >
        <div className="flex items-center gap-3">
          <div className="relative h-14 w-14 shrink-0">
            <span className="absolute inset-0 rounded-full bg-[#0a6cf2]/25 animate-ping" aria-hidden="true" />
            <div className="relative h-14 w-14 overflow-hidden rounded-full bg-gradient-to-br from-[#0a6cf2] to-[#6d3ee8] p-[2px]">
              {caller.avatar ? (
                <img src={caller.avatar} alt="" className="h-full w-full rounded-full object-cover" referrerPolicy="no-referrer" />
              ) : (
                <div className="flex h-full w-full items-center justify-center rounded-full bg-gradient-to-br from-[#0a6cf2] to-[#3f3fe0] text-lg font-black text-white">
                  {caller.initials || caller.name?.slice(0, 2).toUpperCase() || 'NV'}
                </div>
              )}
            </div>
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-extrabold leading-tight text-[#11145f]">{caller.name}</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs font-semibold text-[#0649ed]">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
              {label}
            </p>
            {caller.nvId && <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">NV {caller.nvId}</p>}
          </div>
          {isVideo && (
            <video
              ref={localVideoRef}
              autoPlay
              playsInline
              muted
              aria-label="Your camera preview"
              className="h-[72px] w-[54px] shrink-0 rounded-2xl bg-slate-200 object-cover [transform:scaleX(-1)]"
            />
          )}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <button
            id="btn-incoming-call-decline"
            type="button"
            onClick={onDecline}
            title="Decline Call"
            className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-rose-600 text-sm font-bold text-white shadow-[0_8px_20px_rgba(225,29,72,0.35)] transition active:scale-95 hover:bg-rose-500"
          >
            <PhoneOff className="h-5 w-5" aria-hidden="true" />
            Decline
          </button>
          <button
            id="btn-incoming-call-accept"
            type="button"
            onClick={onAccept}
            title="Accept Call"
            className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-emerald-500 text-sm font-bold text-white shadow-[0_8px_20px_rgba(16,185,129,0.4)] transition active:scale-95 hover:bg-emerald-400"
          >
            {isVideo ? <Video className="h-5 w-5" aria-hidden="true" /> : <Phone className="h-5 w-5" aria-hidden="true" />}
            Accept
          </button>
        </div>
      </div>
    </div>
  );
};
