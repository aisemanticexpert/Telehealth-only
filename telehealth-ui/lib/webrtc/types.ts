/**
 * WebRTC Types for SwarmCare Telehealth
 * Real-time video communication between patients and healthcare providers
 */

export type CallStatus =
  | 'idle'
  | 'connecting'
  | 'ringing'
  | 'connected'
  | 'reconnecting'
  | 'ended'
  | 'failed';

export type ParticipantRole = 'patient' | 'doctor' | 'nurse' | 'specialist';

export interface Participant {
  id: string;
  name: string;
  role: ParticipantRole;
  avatar?: string;
  isMuted: boolean;
  isVideoOff: boolean;
  isScreenSharing: boolean;
  isRecording?: boolean;
  connectionQuality: 'excellent' | 'good' | 'fair' | 'poor';
}

export interface CallSession {
  sessionId: string;
  roomId: string;
  startTime: Date;
  endTime?: Date;
  participants: Participant[];
  status: CallStatus;
  isRecording: boolean;
  patientId?: string;
  encounterId?: string;
}

export type SignalingMessageType =
  | 'offer'
  | 'answer'
  | 'ice-candidate'
  | 'join'
  | 'leave'
  | 'mute'
  | 'unmute'
  | 'video-on'
  | 'video-off'
  | 'chat'
  | 'file-share'
  | 'file-data'
  | 'kick'
  | 'force-mute'
  | 'force-disable-video'
  | 'request-unmute'
  | 'hand-raised'
  | 'hand-lowered'
  | 'reaction'
  | 'room-locked'
  | 'room-unlocked'
  | 'recording-started'
  | 'recording-stopped';

export interface SignalingMessage {
  type: SignalingMessageType;
  from: string;
  to?: string;
  roomId: string;
  payload: any;
  timestamp: number;
}

export interface ICEServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface WebRTCConfig {
  iceServers: ICEServer[];
  iceCandidatePoolSize?: number;
  // Bundle policy for media streams
  bundlePolicy?: 'balanced' | 'max-bundle' | 'max-compat';
  // ICE transport policy - 'relay' forces TURN (useful for debugging)
  iceTransportPolicy?: 'all' | 'relay';
  // RTCP multiplexing policy - 'require' is the only valid value in modern browsers
  rtcpMuxPolicy?: 'require';
}

export interface MediaConstraints {
  video: boolean | MediaTrackConstraints;
  audio: boolean | MediaTrackConstraints;
}

export interface CallInvite {
  inviteId: string;
  roomId: string;
  from: Participant;
  to: string;
  scheduledTime?: Date;
  reason?: string;
  expiresAt: Date;
}

export interface CallStats {
  bitrate: {
    audio: number;
    video: number;
  };
  packetLoss: number;
  latency: number;
  resolution: {
    width: number;
    height: number;
  };
  frameRate: number;
}

export interface RecordingStatus {
  isRecording: boolean;
  startTime?: Date;
  duration: number;
  fileSize: number;
  mimeType: string;
  participantCount: number;
  hasAudio: boolean;
  hasVideo: boolean;
  status: 'idle' | 'recording' | 'paused' | 'stopped' | 'error';
  errorMessage?: string;
}

export interface SharedFile {
  id: string;
  name: string;
  size: number;
  type: string;
  url: string;
  sharedBy: string;
  sharedByRole: ParticipantRole;
  sharedAt: Date;
  downloadCount: number;
}

export interface CallControls {
  isAudioEnabled: boolean;
  isVideoEnabled: boolean;
  isScreenSharing: boolean;
  isRecording: boolean;
  isHandRaised: boolean;
  pinnedParticipantId?: string;
}
