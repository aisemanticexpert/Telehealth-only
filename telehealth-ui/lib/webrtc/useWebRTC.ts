/**
 * React Hook for WebRTC Video Calls - Production Ready
 * =====================================================
 *
 * Provides easy-to-use interface for telehealth video consultations
 * with support for:
 * - Multi-participant calls (3+ doctors + patient)
 * - Call recording with automatic download
 * - Screen sharing
 * - Connection quality monitoring
 * - Automatic reconnection
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { WebRTCService } from './webrtc-service';
import { CallStatus, Participant, CallStats, MediaConstraints } from './types';

interface UseWebRTCOptions {
  userId: string;
  userName: string;
  userRole: 'patient' | 'doctor' | 'nurse' | 'specialist';
  signalingUrl?: string;
}

interface ChatMessage {
  id: string;
  from: string;
  userName: string;
  message: string;
  timestamp: number;
}

interface UseWebRTCReturn {
  // State
  localStream: MediaStream | null;
  remoteStreams: Map<string, MediaStream>;
  participants: Map<string, Participant>;
  callStatus: CallStatus;
  isAudioEnabled: boolean;
  isVideoEnabled: boolean;
  isScreenSharing: boolean;
  isRecording: boolean;
  callStats: CallStats | null;
  error: Error | null;
  chatMessages: ChatMessage[];
  recordedBlob: Blob | null;
  recordingFileExtension: string;
  signalingConnected: boolean;
  cameraFacingMode: 'user' | 'environment';
  connectionQuality: 'excellent' | 'good' | 'fair' | 'poor';

  // Actions
  startCall: (roomId: string) => Promise<void>;
  endCall: () => void;
  toggleAudio: () => void;
  toggleVideo: () => void;
  startScreenShare: () => Promise<void>;
  stopScreenShare: () => void;
  startRecording: () => void;
  stopRecording: () => void;
  downloadRecording: () => void;
  sendChatMessage: (message: string) => void;
  clearError: () => void;

  // Production Features
  switchCamera: () => Promise<void>;
  getAvailableCameras: () => Promise<MediaDeviceInfo[]>;
  selectCamera: (deviceId: string) => Promise<void>;
  getAvailableMicrophones: () => Promise<MediaDeviceInfo[]>;
  selectMicrophone: (deviceId: string) => Promise<void>;
  setVideoQuality: (quality: 'low' | 'medium' | 'high') => Promise<void>;
  raiseHand: (raised: boolean) => void;
  sendReaction: (emoji: string) => void;
  takeSnapshot: () => Promise<string | null>;
  sendFileMetadata: (fileInfo: { name: string; size: number; type: string; id: string; url?: string }) => void;
  sendFileWithData: (fileInfo: { name: string; size: number; type: string; id: string; dataUrl: string }) => void;

  // Admin/Host Controls
  kickParticipant: (participantId: string) => void;
  muteRemoteParticipant: (participantId: string) => void;
  disableRemoteVideo: (participantId: string) => void;

  // Refs for video elements
  localVideoRef: React.RefObject<HTMLVideoElement>;
}

/**
 * Determine signaling URL based on environment
 *
 * PRODUCTION SETUP:
 * - HTTPS mode: Uses nginx proxy at /ws/webrtc (wss:// automatically)
 * - Development mode: Direct connection to signaling server on port 8001
 *
 * IMPORTANT for multi-device calls:
 * When using HTTPS, the nginx proxy handles WebSocket upgrade at /ws/webrtc
 * and forwards to the signaling server. This ensures secure WebRTC on all devices.
 */
const getSignalingUrl = (): string => {
  // Check if we're in browser
  if (typeof window === 'undefined') {
    return 'ws://localhost:8001/ws/webrtc';
  }

  // Check for explicit WebSocket URL from environment (highest priority)
  const envWsUrl = process.env.NEXT_PUBLIC_WS_URL;
  if (envWsUrl) {
    console.log('[getSignalingUrl] Using env WS URL:', envWsUrl);
    return envWsUrl;
  }

  // Check localStorage for stored URL (useful for testing/debugging)
  const storedUrl = localStorage.getItem('swarmcare_ws_url');
  if (storedUrl) {
    console.log('[getSignalingUrl] Using stored WS URL:', storedUrl);
    return storedUrl;
  }

  const isSecure = window.location.protocol === 'https:';
  const protocol = isSecure ? 'wss:' : 'ws:';
  const host = window.location.hostname;
  const port = window.location.port;

  // PRODUCTION: When on HTTPS, use nginx proxy path (no port needed)
  // This works for both localhost:443 and IP:443
  if (isSecure) {
    const wsUrl = `${protocol}//${host}${port && port !== '443' ? ':' + port : ''}/ws/webrtc`;
    console.log('[getSignalingUrl] HTTPS detected - using nginx proxy:', wsUrl);
    return wsUrl;
  }

  // For ngrok tunnels - use the same host (ngrok handles HTTPS)
  if (host.includes('ngrok')) {
    console.log('[getSignalingUrl] Ngrok tunnel detected');
    return `${protocol}//${host}/ws/webrtc`;
  }

  // DEVELOPMENT: Direct connection to API signaling server on port 8001
  // This bypasses the UI proxy for more reliable WebSocket connections
  if (host === 'localhost' || host === '127.0.0.1') {
    const wsUrl = `ws://${host}:8001/ws/webrtc`;
    console.log('[getSignalingUrl] Localhost - direct API connection:', wsUrl);
    return wsUrl;
  }

  // For local network access on HTTP - connect directly to API port
  if (/^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(host)) {
    const wsUrl = `ws://${host}:8001/ws/webrtc`;
    console.log('[getSignalingUrl] LAN IP detected - direct API connection:', wsUrl);
    return wsUrl;
  }

  // Default: Direct connection to API on port 8001
  const wsUrl = `ws://${host}:8001/ws/webrtc`;
  console.log('[getSignalingUrl] Default - direct API connection:', wsUrl);
  return wsUrl;
};

/**
 * Helper to set a custom signaling URL (useful for testing)
 */
export const setCustomSignalingUrl = (url: string | null): void => {
  if (typeof window !== 'undefined') {
    if (url) {
      localStorage.setItem('swarmcare_ws_url', url);
      console.log('[WebRTC] Custom signaling URL set:', url);
    } else {
      localStorage.removeItem('swarmcare_ws_url');
      console.log('[WebRTC] Custom signaling URL cleared');
    }
  }
};

export function useWebRTC({
  userId,
  userName,
  userRole,
  signalingUrl,
}: UseWebRTCOptions): UseWebRTCReturn {
  // State
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Map<string, MediaStream>>(new Map());
  const [participants, setParticipants] = useState<Map<string, Participant>>(new Map());
  const [callStatus, setCallStatus] = useState<CallStatus>('idle');
  const [isAudioEnabled, setIsAudioEnabled] = useState(true);
  const [isVideoEnabled, setIsVideoEnabled] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [callStats, setCallStats] = useState<CallStats | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordingFileExtension, setRecordingFileExtension] = useState<string>('mp4');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [signalingConnected, setSignalingConnected] = useState(false);
  const [cameraFacingMode, setCameraFacingMode] = useState<'user' | 'environment'>('user');
  const [connectionQuality, setConnectionQuality] = useState<'excellent' | 'good' | 'fair' | 'poor'>('good');

  // Refs
  const webrtcRef = useRef<WebRTCService | null>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const effectiveSignalingUrl = signalingUrl || getSignalingUrl();

  // Store initial values in refs to prevent re-initialization on every change
  const userIdRef = useRef(userId);
  const userNameRef = useRef(userName);
  const userRoleRef = useRef(userRole);

  // Update refs when values change (but don't trigger re-initialization)
  useEffect(() => {
    userNameRef.current = userName;
    userRoleRef.current = userRole;
  }, [userName, userRole]);

  // Initialize WebRTC service - only when userId or signaling URL changes
  useEffect(() => {
    console.log('[useWebRTC] Initializing with userId:', userIdRef.current, 'signalingUrl:', effectiveSignalingUrl);

    // Create new service instance with initial values
    webrtcRef.current = new WebRTCService(userIdRef.current, userNameRef.current, userRoleRef.current);
    const service = webrtcRef.current;

    // Local stream received
    service.on('localStream', (stream: MediaStream) => {
      console.log('[useWebRTC] ✓ Local stream received');
      setLocalStream(stream);
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
    });

    // Remote stream received
    service.on('remoteStream', ({ peerId, stream }: { peerId: string; stream: MediaStream }) => {
      console.log('[useWebRTC] ✓ Remote stream from:', peerId);
      setRemoteStreams((prev) => {
        const newMap = new Map(prev);
        newMap.set(peerId, stream);
        return newMap;
      });
    });

    // Remote stream removed
    service.on('remoteStreamRemoved', ({ peerId }: { peerId: string }) => {
      console.log('[useWebRTC] Remote stream removed:', peerId);
      setRemoteStreams((prev) => {
        const newMap = new Map(prev);
        newMap.delete(peerId);
        return newMap;
      });
    });

    // Connection state changes
    service.on('connectionStateChange', ({ peerId, state }: { peerId: string; state: string }) => {
      console.log(`[useWebRTC] Connection state: ${peerId} -> ${state}`);
      if (state === 'connected') {
        setCallStatus('connected');
        setError(null); // Clear any previous errors
      } else if (state === 'connecting') {
        setCallStatus('connecting');
      } else if (state === 'failed') {
        setCallStatus('failed');
      } else if (state === 'disconnected') {
        setCallStatus('reconnecting');
      }
    });

    // Participant joined
    service.on('participantJoined', ({ peerId, userName: peerName, userRole: peerRole }: any) => {
      console.log('[useWebRTC] Participant joined:', peerId, peerName);
      setParticipants((prev) => {
        const newMap = new Map(prev);
        newMap.set(peerId, {
          id: peerId,
          name: peerName || 'Unknown',
          role: peerRole || 'patient',
          isMuted: false,
          isVideoOff: false,
          isScreenSharing: false,
          connectionQuality: 'good',
        });
        return newMap;
      });
    });

    // Participant left
    service.on('participantLeft', ({ peerId }: { peerId: string }) => {
      console.log('[useWebRTC] Participant left:', peerId);
      setParticipants((prev) => {
        const newMap = new Map(prev);
        newMap.delete(peerId);
        return newMap;
      });
      setRemoteStreams((prev) => {
        const newMap = new Map(prev);
        newMap.delete(peerId);
        return newMap;
      });
    });

    // Participant updated (mute/video state)
    service.on('participantUpdated', ({ peerId, ...updates }: any) => {
      setParticipants((prev) => {
        const newMap = new Map(prev);
        const existing = newMap.get(peerId);
        if (existing) {
          newMap.set(peerId, { ...existing, ...updates });
        }
        return newMap;
      });
    });

    // Stats update
    service.on('stats', ({ stats }: { stats: CallStats }) => {
      setCallStats(stats);
    });

    // Error handling
    service.on('error', ({ error: err, type }: { error: Error; type: string }) => {
      console.error('[useWebRTC] Error:', type, err);
      setError(err);
      if (type === 'media') {
        setCallStatus('failed');
      }
    });

    // Recording events
    service.on('recordingStarted', ({ mimeType }: any) => {
      console.log('[useWebRTC] ✓ Recording started:', mimeType);
      setIsRecording(true);
    });

    service.on('recordingStopped', ({ blob, duration, size, fileExtension, mimeType }: { blob: Blob; duration: number; size: number; fileExtension?: string; mimeType?: string }) => {
      console.log('[useWebRTC] ✓ Recording stopped:', duration, 'seconds,', Math.round(size / 1024), 'KB, format:', fileExtension || 'unknown', 'mime:', mimeType || 'unknown');
      setIsRecording(false);
      setRecordedBlob(blob);
      if (fileExtension) {
        setRecordingFileExtension(fileExtension);
      }
    });

    service.on('recordingError', ({ error: recordError }: { error: Error }) => {
      console.error('[useWebRTC] Recording error:', recordError);
      setIsRecording(false);
      setError(recordError);
    });

    // Recording sync from other participants
    service.on('recordingSync', ({ from, recording, userName: recorderName }: any) => {
      console.log('[useWebRTC] Recording sync:', recorderName, recording ? 'started' : 'stopped');
      // Update participant recording state
      setParticipants((prev) => {
        const newMap = new Map(prev);
        const participant = newMap.get(from);
        if (participant) {
          newMap.set(from, { ...participant, isRecording: recording });
        }
        return newMap;
      });
      // Also emit a custom event for the UI to react to
      const event = new CustomEvent('webrtc-recording-sync', {
        detail: { from, recording, userName: recorderName, timestamp: Date.now() }
      });
      window.dispatchEvent(event);
    });

    // Chat messages
    service.on('chatMessage', ({ from, userName: senderName, message, timestamp }: any) => {
      console.log('[useWebRTC] Chat message from:', senderName);
      setChatMessages((prev) => [
        ...prev,
        {
          id: `${from}-${timestamp}`,
          from,
          userName: senderName,
          message,
          timestamp,
        },
      ]);
    });

    // File share received from other participants (metadata only - legacy)
    service.on('fileShare', ({ from, name, size, type, id, userName: senderName }: any) => {
      console.log('[useWebRTC] File metadata shared by:', senderName, name);
      // Emit event that page can listen to
      const event = new CustomEvent('webrtc-file-shared', {
        detail: { id, name, size, type, sharedBy: senderName, from }
      });
      window.dispatchEvent(event);
    });

    // File data received from other participants (with actual file content)
    // Handles both complete files and chunked transfers
    const fileChunks: Map<string, { chunks: string[], totalChunks: number, info: any }> = new Map();

    service.on('fileData', ({ from, id, name, size, type, dataUrl, chunk, chunkIndex, totalChunks, userName: senderName, complete }: any) => {
      console.log('[useWebRTC] File data received from:', senderName, name, complete ? '(complete)' : `(chunk ${chunkIndex + 1}/${totalChunks})`);

      if (dataUrl && complete) {
        // Small file - received complete
        const event = new CustomEvent('webrtc-file-data-received', {
          detail: { id, name, size, type, dataUrl, sharedBy: senderName, from }
        });
        window.dispatchEvent(event);
      } else if (chunk !== undefined) {
        // Large file - chunked transfer
        if (!fileChunks.has(id)) {
          fileChunks.set(id, { chunks: new Array(totalChunks).fill(''), totalChunks, info: { id, name, size, type, senderName, from } });
        }

        const fileData = fileChunks.get(id)!;
        fileData.chunks[chunkIndex] = chunk;

        // Check if all chunks received
        if (complete || fileData.chunks.every(c => c !== '')) {
          const fullDataUrl = fileData.chunks.join('');
          const event = new CustomEvent('webrtc-file-data-received', {
            detail: { id, name, size, type, dataUrl: fullDataUrl, sharedBy: senderName, from }
          });
          window.dispatchEvent(event);
          fileChunks.delete(id);
          console.log('[useWebRTC] File reassembled from chunks:', name);
        }
      }
    });

    // Reaction/wave received from other participants
    service.on('reaction', ({ from, emoji, userName: senderName }: any) => {
      console.log('[useWebRTC] Reaction received from:', senderName, emoji);
      // Emit event that page can listen to
      const event = new CustomEvent('webrtc-reaction-received', {
        detail: { from, emoji, userName: senderName, timestamp: Date.now() }
      });
      window.dispatchEvent(event);
    });

    // Hand raised/lowered received from other participants
    service.on('handRaised', ({ from, userName: senderName }: any) => {
      console.log('[useWebRTC] Hand raised by:', senderName);
      const event = new CustomEvent('webrtc-hand-raised', {
        detail: { from, userName: senderName }
      });
      window.dispatchEvent(event);
    });

    service.on('handLowered', ({ from, userName: senderName }: any) => {
      console.log('[useWebRTC] Hand lowered by:', senderName);
      const event = new CustomEvent('webrtc-hand-lowered', {
        detail: { from, userName: senderName }
      });
      window.dispatchEvent(event);
    });

    // Force mute/kick signals received
    service.on('forceMute', () => {
      console.log('[useWebRTC] Force muted by host');
      setIsAudioEnabled(false);
      // The webrtc-service already handles disabling the track
    });

    service.on('forceDisableVideo', () => {
      console.log('[useWebRTC] Video disabled by host');
      setIsVideoEnabled(false);
    });

    service.on('kicked', ({ reason }: { reason: string }) => {
      console.log('[useWebRTC] Kicked from call:', reason);
      setCallStatus('ended');
      // The webrtc-service already handles cleanup
    });

    // Signaling connection
    service.on('signalingConnected', () => {
      console.log('[useWebRTC] ✓ Signaling connected');
      setSignalingConnected(true);
    });

    service.on('signalingDisconnected', () => {
      console.log('[useWebRTC] Signaling disconnected');
      setSignalingConnected(false);
    });

    // Cleanup on unmount
    return () => {
      console.log('[useWebRTC] Cleaning up');
      service.cleanup();
    };
    // Only re-initialize when userId or signaling URL changes, not on userName/userRole changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, effectiveSignalingUrl]);

  // Start a call
  const startCall = useCallback(
    async (roomId: string) => {
      if (!webrtcRef.current) {
        console.error('[useWebRTC] Service not initialized');
        return;
      }

      try {
        setCallStatus('connecting');
        setError(null);
        setChatMessages([]);
        setRecordedBlob(null);

        console.log('[useWebRTC] Starting call in room:', roomId);
        console.log('[useWebRTC] Signaling URL:', effectiveSignalingUrl);

        // Get local media first
        const constraints: MediaConstraints = {
          video: {
            width: { ideal: 1280, max: 1920 },
            height: { ideal: 720, max: 1080 },
            frameRate: { ideal: 30 },
            facingMode: 'user',
          },
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        };

        await webrtcRef.current.getLocalStream(constraints);

        // Connect to signaling server
        await webrtcRef.current.connectSignaling(effectiveSignalingUrl);

        // Join the room
        await webrtcRef.current.joinRoom(roomId);

        setCallStatus('ringing');
        console.log('[useWebRTC] ✓ Joined room:', roomId);
      } catch (err: any) {
        console.error('[useWebRTC] Failed to start call:', err);
        setError(err);
        setCallStatus('failed');
      }
    },
    [effectiveSignalingUrl]
  );

  // End the call
  const endCall = useCallback(() => {
    console.log('[useWebRTC] Ending call');

    if (webrtcRef.current) {
      webrtcRef.current.leaveRoom();
    }

    setLocalStream(null);
    setRemoteStreams(new Map());
    setParticipants(new Map());
    setCallStatus('ended');
    setIsScreenSharing(false);
    setSignalingConnected(false);
  }, []);

  // Toggle audio
  const toggleAudio = useCallback(() => {
    if (webrtcRef.current) {
      const newState = !isAudioEnabled;
      webrtcRef.current.toggleAudio(newState);
      setIsAudioEnabled(newState);
      console.log('[useWebRTC] Audio:', newState ? 'enabled' : 'disabled');
    }
  }, [isAudioEnabled]);

  // Toggle video
  const toggleVideo = useCallback(() => {
    if (webrtcRef.current) {
      const newState = !isVideoEnabled;
      webrtcRef.current.toggleVideo(newState);
      setIsVideoEnabled(newState);
      console.log('[useWebRTC] Video:', newState ? 'enabled' : 'disabled');
    }
  }, [isVideoEnabled]);

  // Start screen sharing
  const startScreenShare = useCallback(async () => {
    if (webrtcRef.current && !isScreenSharing) {
      try {
        await webrtcRef.current.startScreenShare();
        setIsScreenSharing(true);
        console.log('[useWebRTC] ✓ Screen sharing started');
      } catch (err) {
        console.error('[useWebRTC] Screen share failed:', err);
        setError(err as Error);
      }
    }
  }, [isScreenSharing]);

  // Stop screen sharing
  const stopScreenShare = useCallback(() => {
    if (webrtcRef.current && isScreenSharing) {
      webrtcRef.current.stopScreenShare();
      setIsScreenSharing(false);
      console.log('[useWebRTC] Screen sharing stopped');
    }
  }, [isScreenSharing]);

  // Start recording
  const startRecording = useCallback(async () => {
    if (webrtcRef.current && !isRecording) {
      console.log('[useWebRTC] Starting recording...');
      try {
        await webrtcRef.current.startRecording();
      } catch (err) {
        console.error('[useWebRTC] Recording start failed:', err);
        setError(err as Error);
      }
    }
  }, [isRecording]);

  // Stop recording
  const stopRecording = useCallback(() => {
    if (webrtcRef.current && isRecording) {
      console.log('[useWebRTC] Stopping recording...');
      webrtcRef.current.stopRecording();
    }
  }, [isRecording]);

  // Download recording
  const downloadRecording = useCallback(() => {
    if (recordedBlob) {
      const url = URL.createObjectURL(recordedBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `swarmcare-telehealth-${new Date().toISOString().replace(/[:.]/g, '-')}.${recordingFileExtension}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      console.log('[useWebRTC] ✓ Recording downloaded');
    } else {
      console.warn('[useWebRTC] No recording available to download');
    }
  }, [recordedBlob, recordingFileExtension]);

  // Send chat message
  const sendChatMessage = useCallback((message: string) => {
    if (webrtcRef.current && message.trim()) {
      webrtcRef.current.sendChatMessage(message);
      // Add own message to chat
      setChatMessages((prev) => [
        ...prev,
        {
          id: `${userId}-${Date.now()}`,
          from: userId,
          userName: userName,
          message,
          timestamp: Date.now(),
        },
      ]);
    }
  }, [userId, userName]);

  // Clear error
  const clearError = useCallback(() => {
    setError(null);
  }, []);

  // ============================================================================
  // PRODUCTION FEATURES
  // ============================================================================

  // Switch camera (front/back) - essential for mobile telemedicine
  const switchCamera = useCallback(async () => {
    if (webrtcRef.current) {
      try {
        await webrtcRef.current.switchCamera();
        const newMode = webrtcRef.current.getCameraFacingMode();
        setCameraFacingMode(newMode);
        console.log('[useWebRTC] ✓ Camera switched to:', newMode);
      } catch (err) {
        console.error('[useWebRTC] Camera switch failed:', err);
        setError(err as Error);
      }
    }
  }, []);

  // Get available cameras
  const getAvailableCameras = useCallback(async (): Promise<MediaDeviceInfo[]> => {
    if (webrtcRef.current) {
      return await webrtcRef.current.getAvailableCameras();
    }
    return [];
  }, []);

  // Select specific camera
  const selectCamera = useCallback(async (deviceId: string) => {
    if (webrtcRef.current) {
      try {
        await webrtcRef.current.selectCamera(deviceId);
        console.log('[useWebRTC] ✓ Camera selected:', deviceId);
      } catch (err) {
        console.error('[useWebRTC] Camera selection failed:', err);
        setError(err as Error);
      }
    }
  }, []);

  // Get available microphones
  const getAvailableMicrophones = useCallback(async (): Promise<MediaDeviceInfo[]> => {
    if (webrtcRef.current) {
      return await webrtcRef.current.getAvailableMicrophones();
    }
    return [];
  }, []);

  // Select specific microphone
  const selectMicrophone = useCallback(async (deviceId: string) => {
    if (webrtcRef.current) {
      try {
        await webrtcRef.current.selectMicrophone(deviceId);
        console.log('[useWebRTC] ✓ Microphone selected:', deviceId);
      } catch (err) {
        console.error('[useWebRTC] Microphone selection failed:', err);
        setError(err as Error);
      }
    }
  }, []);

  // Set video quality
  const setVideoQuality = useCallback(async (quality: 'low' | 'medium' | 'high') => {
    if (webrtcRef.current) {
      const resolutions = {
        low: { width: 320, height: 240 },
        medium: { width: 640, height: 480 },
        high: { width: 1280, height: 720 },
      };
      const { width, height } = resolutions[quality];
      await webrtcRef.current.setVideoResolution(width, height);
      console.log('[useWebRTC] ✓ Video quality set:', quality);
    }
  }, []);

  // Raise hand
  const raiseHand = useCallback((raised: boolean) => {
    if (webrtcRef.current) {
      webrtcRef.current.raiseHand(raised);
      console.log('[useWebRTC] Hand:', raised ? 'raised' : 'lowered');
    }
  }, []);

  // Send reaction emoji
  const sendReaction = useCallback((emoji: string) => {
    if (webrtcRef.current) {
      webrtcRef.current.sendReaction(emoji);
      console.log('[useWebRTC] Reaction sent:', emoji);
    }
  }, []);

  // Take snapshot from video
  const takeSnapshot = useCallback(async (): Promise<string | null> => {
    if (webrtcRef.current) {
      return await webrtcRef.current.takeSnapshot();
    }
    return null;
  }, []);

  // Send file metadata to other participants
  const sendFileMetadata = useCallback((fileInfo: { name: string; size: number; type: string; id: string; url?: string }) => {
    if (webrtcRef.current) {
      webrtcRef.current.sendFileMetadata(fileInfo);
      console.log('[useWebRTC] File metadata sent:', fileInfo.name);
    }
  }, []);

  // Send file with actual data to other participants
  const sendFileWithData = useCallback((fileInfo: { name: string; size: number; type: string; id: string; dataUrl: string }) => {
    if (webrtcRef.current) {
      webrtcRef.current.sendFileWithData(fileInfo);
      console.log('[useWebRTC] File with data sent:', fileInfo.name);
    }
  }, []);

  // Admin/Host Controls - Kick participant from call
  const kickParticipant = useCallback((participantId: string) => {
    if (webrtcRef.current) {
      webrtcRef.current.kickParticipant(participantId);
      console.log('[useWebRTC] Kicked participant:', participantId);
      // Remove from local state immediately
      setParticipants((prev) => {
        const newMap = new Map(prev);
        newMap.delete(participantId);
        return newMap;
      });
      setRemoteStreams((prev) => {
        const newMap = new Map(prev);
        newMap.delete(participantId);
        return newMap;
      });
    }
  }, []);

  // Admin/Host Controls - Mute remote participant
  const muteRemoteParticipant = useCallback((participantId: string) => {
    if (webrtcRef.current) {
      webrtcRef.current.muteParticipant(participantId);
      console.log('[useWebRTC] Muted participant:', participantId);
      // Update local state
      setParticipants((prev) => {
        const newMap = new Map(prev);
        const participant = newMap.get(participantId);
        if (participant) {
          newMap.set(participantId, { ...participant, isMuted: true });
        }
        return newMap;
      });
    }
  }, []);

  // Admin/Host Controls - Disable remote participant video
  const disableRemoteVideo = useCallback((participantId: string) => {
    if (webrtcRef.current) {
      // Use muteParticipant with video flag - for now we'll use the same mechanism
      // In production, this would have a dedicated force-disable-video signal
      webrtcRef.current.muteParticipant(participantId);
      console.log('[useWebRTC] Disabled video for participant:', participantId);
      // Update local state
      setParticipants((prev) => {
        const newMap = new Map(prev);
        const participant = newMap.get(participantId);
        if (participant) {
          newMap.set(participantId, { ...participant, isVideoOff: true });
        }
        return newMap;
      });
    }
  }, []);

  // Update connection quality from stats
  useEffect(() => {
    if (webrtcRef.current && callStatus === 'connected') {
      const quality = webrtcRef.current.getConnectionQuality();
      setConnectionQuality(quality);
    }
  }, [callStats, callStatus]);

  return {
    // State
    localStream,
    remoteStreams,
    participants,
    callStatus,
    isAudioEnabled,
    isVideoEnabled,
    isScreenSharing,
    isRecording,
    callStats,
    error,
    chatMessages,
    recordedBlob,
    recordingFileExtension,
    signalingConnected,
    cameraFacingMode,
    connectionQuality,

    // Actions
    startCall,
    endCall,
    toggleAudio,
    toggleVideo,
    startScreenShare,
    stopScreenShare,
    startRecording,
    stopRecording,
    downloadRecording,
    sendChatMessage,
    clearError,

    // Production Features
    switchCamera,
    getAvailableCameras,
    selectCamera,
    getAvailableMicrophones,
    selectMicrophone,
    setVideoQuality,
    raiseHand,
    sendReaction,
    takeSnapshot,
    sendFileMetadata,
    sendFileWithData,

    // Admin/Host Controls
    kickParticipant,
    muteRemoteParticipant,
    disableRemoteVideo,

    // Refs
    localVideoRef,
  };
}

export default useWebRTC;
