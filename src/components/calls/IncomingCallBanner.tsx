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
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const callerHeadingRef = useRef<HTMLHeadingElement | null>(null);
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
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
      callerHeadingRef.current?.focus({ preventScroll: true });
    }
    return () => { if (dialog?.open) dialog.close(); };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      id="incoming-call-fullscreen-container"
      className="nv-answer-screen"
      aria-label={`${label} from ${caller.name}`}
      onCancel={(event) => event.preventDefault()}
    >
      <div className="nv-answer-layout">
        <header className="nv-answer-header">
          <span>Nanivio</span>
          <span>{isVideo ? <Video size={17} aria-hidden="true" /> : <Phone size={17} aria-hidden="true" />}{label}</span>
        </header>
        <div className="nv-answer-stage">
          <div className="nv-answer-portrait">
            <span className="nv-answer-pulse" aria-hidden="true" />
            <div className="nv-answer-avatar">
              <span aria-hidden="true">{caller.initials || caller.name?.slice(0, 2).toUpperCase() || 'NV'}</span>
              {caller.avatar && <img src={caller.avatar} alt="" className="absolute inset-0 h-full w-full rounded-full object-cover" referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true; }} />}
            </div>
          </div>
          <div className="min-w-0 flex-1">
            <h1 ref={callerHeadingRef} tabIndex={-1}>{caller.name}</h1>
            {caller.nvId && <p>NV {caller.nvId}</p>}
          </div>
        </div>
        <div className="nv-answer-footer">
          {isVideo && (
            <video
              ref={localVideoRef}
              autoPlay
              playsInline
              muted
              aria-label="Your camera preview"
              className="nv-answer-self"
            />
          )}
          <div className="nv-answer-controls">
          <button
            id="btn-incoming-call-decline"
            type="button"
            onClick={onDecline}
            title="Decline Call"
            className="nv-answer-control"
          >
            <PhoneOff className="h-5 w-5" aria-hidden="true" />
            Decline
          </button>
          <button
            id="btn-incoming-call-accept"
            type="button"
            onClick={onAccept}
            title="Accept Call"
            className="nv-answer-control"
          >
            {isVideo ? <Video className="h-5 w-5" aria-hidden="true" /> : <Phone className="h-5 w-5" aria-hidden="true" />}
            Accept
          </button>
          </div>
        </div>
      </div>
    </dialog>
  );
};
