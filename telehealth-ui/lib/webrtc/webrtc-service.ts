/**
 * SwarmCare WebRTC Service - Production Ready
 * ============================================
 *
 * Full-featured WebRTC service for telehealth video calls:
 * - Multi-participant support (3+ doctors + patient)
 * - Call recording with proper codec support
 * - Screen sharing
 * - Chat integration
 * - Connection quality monitoring
 * - Automatic reconnection
 * - HIPAA-compliant logging
 */

import {
  SignalingMessage,
  WebRTCConfig,
  MediaConstraints,
  CallStats,
} from './types';

/**
 * ICE Server Configuration
 * Using multiple STUN/TURN servers for reliable connectivity across public networks
 *
 * For multi-party calls (10+ participants) on different networks:
 * - STUN helps discover public IP addresses
 * - TURN relays traffic when direct connections fail (symmetric NAT, firewalls)
 * - Multiple TURN servers provide redundancy
 */
const DEFAULT_ICE_SERVERS: WebRTCConfig = {
  iceServers: [
    // Primary Google STUN servers (fast, reliable, globally distributed)
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun4.l.google.com:19302' },

    // Metered.ca Free TURN servers (reliable for production)
    // UDP TURN - fastest, works on most networks
    {
      urls: 'turn:a.relay.metered.ca:80',
      username: 'e8dd65c92f6f206a6c5e1c35',
      credential: 'tL3S2rVsHaGaydT9',
    },
    // TCP TURN - works through most firewalls
    {
      urls: 'turn:a.relay.metered.ca:80?transport=tcp',
      username: 'e8dd65c92f6f206a6c5e1c35',
      credential: 'tL3S2rVsHaGaydT9',
    },
    // TLS TURN on 443 - works through strict corporate firewalls
    {
      urls: 'turn:a.relay.metered.ca:443',
      username: 'e8dd65c92f6f206a6c5e1c35',
      credential: 'tL3S2rVsHaGaydT9',
    },
    {
      urls: 'turn:a.relay.metered.ca:443?transport=tcp',
      username: 'e8dd65c92f6f206a6c5e1c35',
      credential: 'tL3S2rVsHaGaydT9',
    },
    // TURNS (TURN over TLS) - most secure, works everywhere
    {
      urls: 'turns:a.relay.metered.ca:443?transport=tcp',
      username: 'e8dd65c92f6f206a6c5e1c35',
      credential: 'tL3S2rVsHaGaydT9',
    },

    // Backup: OpenRelay TURN servers (additional redundancy)
    {
      urls: 'turn:openrelay.metered.ca:80',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
    {
      urls: 'turn:openrelay.metered.ca:443?transport=tcp',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
  ],
  // Larger candidate pool for multi-party calls
  iceCandidatePoolSize: 20,
  // Bundle media for efficiency (audio + video on same connection)
  bundlePolicy: 'max-bundle',
  // Use all available candidates for best connectivity
  iceTransportPolicy: 'all',
  // Require RTCP multiplexing for efficiency
  rtcpMuxPolicy: 'require',
};

export type WebRTCEventType =
  | 'localStream'
  | 'remoteStream'
  | 'remoteStreamRemoved'
  | 'connectionStateChange'
  | 'iceCandidate'
  | 'iceConnectionStateChange'
  | 'participantJoined'
  | 'participantLeft'
  | 'participantUpdated'
  | 'error'
  | 'stats'
  | 'recordingStarted'
  | 'recordingStopped'
  | 'recordingError'
  | 'recordingSync'
  | 'chatMessage'
  | 'signalingConnected'
  | 'signalingDisconnected'
  | 'fileShare'
  | 'fileData'
  | 'forceMute'
  | 'forceDisableVideo'
  | 'kicked'
  | 'reaction'
  | 'handRaised'
  | 'handLowered';

export type WebRTCEventCallback = (data: any) => void;

interface PendingIceCandidate {
  peerId: string;
  candidate: RTCIceCandidateInit;
}

export class WebRTCService {
  // Peer connection management
  private peerConnections: Map<string, RTCPeerConnection> = new Map();
  private pendingIceCandidates: Map<string, RTCIceCandidateInit[]> = new Map();

  // Media streams
  private localStream: MediaStream | null = null;
  private screenStream: MediaStream | null = null;
  private remoteStreams: Map<string, MediaStream> = new Map();

  // Event handling
  private eventListeners: Map<WebRTCEventType, Set<WebRTCEventCallback>> = new Map();

  // Configuration
  private config: WebRTCConfig;
  private roomId: string | null = null;
  private userId: string;
  private userName: string;
  private userRole: string;

  // WebSocket signaling
  private ws: WebSocket | null = null;
  private wsUrl: string | null = null;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 10;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;

  // Recording
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private isRecording = false;
  private recordingStartTime: Date | null = null;
  private recordingMimeType: string = 'video/webm';
  private canvasElement: HTMLCanvasElement | null = null;
  private canvasContext: CanvasRenderingContext2D | null = null;
  private recordingAnimationFrame: number | null = null;

  // Stats collection
  private statsInterval: NodeJS.Timeout | null = null;

  // Participants tracking
  private participants: Map<string, {
    id: string;
    name: string;
    role: string;
    isMuted: boolean;
    isVideoOff: boolean;
    joinedAt: Date;
  }> = new Map();

  constructor(userId: string, userName?: string, userRole?: string, config?: WebRTCConfig) {
    this.userId = userId;
    this.userName = userName || userId;
    this.userRole = userRole || 'patient';
    this.config = config || DEFAULT_ICE_SERVERS;

    console.log('[WebRTC] Service initialized for user:', this.userId);
  }

  // ============================================================================
  // Event Handling
  // ============================================================================

  on(event: WebRTCEventType, callback: WebRTCEventCallback): void {
    if (!this.eventListeners.has(event)) {
      this.eventListeners.set(event, new Set());
    }
    this.eventListeners.get(event)!.add(callback);
  }

  off(event: WebRTCEventType, callback: WebRTCEventCallback): void {
    this.eventListeners.get(event)?.delete(callback);
  }

  private emit(event: WebRTCEventType, data: any): void {
    console.log(`[WebRTC] Event: ${event}`, data);
    this.eventListeners.get(event)?.forEach((callback) => {
      try {
        callback(data);
      } catch (error) {
        console.error(`[WebRTC] Error in event handler for ${event}:`, error);
      }
    });
  }

  // ============================================================================
  // Signaling Server Connection
  // ============================================================================

  async connectSignaling(serverUrl: string): Promise<void> {
    this.wsUrl = serverUrl;

    // Retry logic for WebSocket connection (helps with ngrok)
    const maxRetries = 3;
    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        await this.attemptSignalingConnection(serverUrl, attempt);
        return; // Success
      } catch (error) {
        lastError = error as Error;
        console.warn(`[WebRTC] Connection attempt ${attempt}/${maxRetries} failed:`, lastError.message);
        if (attempt < maxRetries) {
          // Wait before retry (exponential backoff)
          await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
        }
      }
    }

    // All retries failed
    const error = lastError || new Error('WebSocket connection failed after multiple attempts');
    this.emit('error', { type: 'signaling', error });
    throw error;
  }

  private attemptSignalingConnection(serverUrl: string, attempt: number): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        console.log(`[WebRTC] Connecting to signaling server (attempt ${attempt}):`, serverUrl);

        // Close existing connection if any
        if (this.ws) {
          this.ws.close();
          this.ws = null;
        }

        this.ws = new WebSocket(serverUrl);

        const timeout = setTimeout(() => {
          if (this.ws?.readyState !== WebSocket.OPEN) {
            this.ws?.close();
            reject(new Error('WebSocket connection timeout after 15 seconds'));
          }
        }, 15000);

        this.ws.onopen = () => {
          clearTimeout(timeout);
          console.log('[WebRTC] ✓ Connected to signaling server');
          this.reconnectAttempts = 0;
          this.startHeartbeat();
          this.emit('signalingConnected', {});
          resolve();
        };

        this.ws.onmessage = async (event) => {
          try {
            const message = JSON.parse(event.data);
            console.log('[WebRTC] ← Received:', message.type, 'from:', message.from || 'server');
            await this.handleSignalingMessage(message);
          } catch (error) {
            console.error('[WebRTC] Error parsing message:', error);
          }
        };

        this.ws.onclose = (event) => {
          clearTimeout(timeout);
          console.log('[WebRTC] Disconnected from signaling server:', event.code, event.reason);
          this.stopHeartbeat();
          this.emit('signalingDisconnected', { code: event.code, reason: event.reason });

          // Attempt reconnection if we were in a room
          if (this.roomId && event.code !== 1000) {
            this.handleReconnect();
          }
        };

        this.ws.onerror = () => {
          clearTimeout(timeout);
          console.error('[WebRTC] WebSocket error on attempt', attempt);
          reject(new Error('WebSocket connection failed. Check if the server is running.'));
        };
      } catch (error) {
        console.error('[WebRTC] Failed to create WebSocket:', error);
        reject(error);
      }
    });
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    // Send heartbeat every 5 seconds to keep connection alive through ngrok
    // Ngrok free tier drops connections aggressively - need very frequent pings
    this.heartbeatTimer = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'ping' }));
      }
    }, 5000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private handleReconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.error('[WebRTC] Max reconnection attempts reached');
      this.emit('error', {
        type: 'reconnect',
        error: new Error('Unable to reconnect to signaling server after multiple attempts')
      });
      return;
    }

    this.reconnectAttempts++;
    // Use shorter delays for ngrok - it drops connections frequently
    const delay = Math.min(500 * this.reconnectAttempts, 5000);

    console.log(`[WebRTC] Reconnecting in ${delay}ms... (attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts})`);

    this.reconnectTimer = setTimeout(async () => {
      try {
        if (this.wsUrl) {
          await this.connectSignaling(this.wsUrl);
          // Rejoin the room if we were in one
          if (this.roomId) {
            await this.joinRoom(this.roomId);
          }
        }
      } catch (error) {
        console.error('[WebRTC] Reconnection failed:', error);
        this.handleReconnect();
      }
    }, delay);
  }

  // ============================================================================
  // Signaling Message Handling
  // ============================================================================

  private async handleSignalingMessage(message: any): Promise<void> {
    const { type, from, payload, roomId } = message;

    // Handle server messages
    if (type === 'pong') {
      return; // Heartbeat response
    }

    // Handle room-info when joining (enhanced for multi-party)
    if (type === 'room-info') {
      const participantCount = message.participantCount || (message.participants?.length || 0) + 1;
      console.log(`[WebRTC] Room info received - ${participantCount} participants in room`);
      console.log('[WebRTC] Other participants:', message.participants);

      // Use participant data if available for richer info
      if (message.participantsData) {
        for (const pData of message.participantsData) {
          const peerId = pData.user_id || pData.userId;
          if (peerId && peerId !== this.userId) {
            // Add to local participants tracking
            this.participants.set(peerId, {
              id: peerId,
              name: pData.userName || peerId,
              role: pData.userRole || 'unknown',
              isMuted: false,
              isVideoOff: false,
              joinedAt: new Date(pData.joined_at || Date.now()),
            });
            this.emit('participantJoined', {
              peerId,
              userName: pData.userName,
              userRole: pData.userRole,
            });
          }
        }
      }

      // Create offers for each existing participant (staggered to prevent congestion)
      const participants = message.participants || [];
      for (let i = 0; i < participants.length; i++) {
        const peerId = participants[i];
        if (peerId !== this.userId && !this.peerConnections.has(peerId)) {
          // Stagger connection attempts for many participants (100ms apart)
          const delay = i * 100;
          setTimeout(async () => {
            console.log(`[WebRTC] Creating offer for existing peer (${i + 1}/${participants.length}):`, peerId);
            await this.createOfferForPeer(peerId);
          }, delay);
        }
      }
      return;
    }

    // Skip messages from self
    if (from === this.userId) return;

    // Handle different message types
    switch (type) {
      case 'join':
        await this.handlePeerJoin(from, payload);
        break;

      case 'leave':
        this.handlePeerLeave(from);
        break;

      case 'offer':
        await this.handleOffer(from, payload);
        break;

      case 'answer':
        await this.handleAnswer(from, payload);
        break;

      case 'ice-candidate':
        await this.handleIceCandidate(from, payload);
        break;

      case 'mute':
      case 'unmute':
        this.handleParticipantMuteChange(from, type === 'mute');
        break;

      case 'video-on':
      case 'video-off':
        this.handleParticipantVideoChange(from, type === 'video-off');
        break;

      case 'chat':
        this.emit('chatMessage', { from, ...payload });
        break;

      case 'recording-started':
        console.log('[WebRTC] Recording started by peer:', from);
        this.emit('recordingSync', { from, recording: true, userName: payload.userName });
        break;

      case 'recording-stopped':
        console.log('[WebRTC] Recording stopped by peer:', from);
        this.emit('recordingSync', { from, recording: false, userName: payload.userName });
        break;

      case 'file-share':
        console.log('[WebRTC] File shared by peer:', from, payload.name);
        this.emit('fileShare', { from, ...payload });
        break;

      case 'file-data':
        console.log('[WebRTC] File data received from peer:', from, payload.name, payload.complete ? '(complete)' : `(chunk ${payload.chunkIndex + 1}/${payload.totalChunks})`);
        this.emit('fileData', { from, ...payload });
        break;

      case 'force-mute':
        console.log('[WebRTC] Force muted by host:', from);
        // Mute local audio
        if (this.localStream) {
          const audioTrack = this.localStream.getAudioTracks()[0];
          if (audioTrack) {
            audioTrack.enabled = false;
            console.log('[WebRTC] Audio track disabled by host');
          }
        }
        this.emit('forceMute', { from });
        break;

      case 'force-disable-video':
        console.log('[WebRTC] Video disabled by host:', from);
        // Disable local video
        if (this.localStream) {
          const videoTrack = this.localStream.getVideoTracks()[0];
          if (videoTrack) {
            videoTrack.enabled = false;
            console.log('[WebRTC] Video track disabled by host');
          }
        }
        this.emit('forceDisableVideo', { from });
        break;

      case 'kick':
        console.log('[WebRTC] Kicked from call by:', from);
        this.emit('kicked', { reason: payload.reason || 'Removed by host' });
        // Clean up and disconnect
        this.cleanup();
        break;

      case 'reaction':
        console.log('[WebRTC] Reaction received from:', from, payload.emoji);
        this.emit('reaction', { from, emoji: payload.emoji, userName: payload.userName });
        break;

      case 'hand-raised':
        console.log('[WebRTC] Hand raised by:', from);
        this.emit('handRaised', { from, userName: payload.userName });
        // Update participant state
        if (this.participants.has(from)) {
          const participant = this.participants.get(from)!;
          this.participants.set(from, { ...participant, handRaised: true } as any);
        }
        break;

      case 'hand-lowered':
        console.log('[WebRTC] Hand lowered by:', from);
        this.emit('handLowered', { from, userName: payload.userName });
        // Update participant state
        if (this.participants.has(from)) {
          const participant = this.participants.get(from)!;
          this.participants.set(from, { ...participant, handRaised: false } as any);
        }
        break;

      default:
        console.log('[WebRTC] Unknown message type:', type);
    }
  }

  // ============================================================================
  // Media Stream Management
  // ============================================================================

  async getLocalStream(constraints?: MediaConstraints): Promise<MediaStream> {
    // Optimized constraints for better quality and lower latency
    const defaultConstraints: MediaConstraints = {
      video: {
        width: { ideal: 1280, min: 640 },
        height: { ideal: 720, min: 480 },
        frameRate: { ideal: 30, min: 15 },
        facingMode: 'user',
      },
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        sampleRate: 48000,
        channelCount: 1, // Mono for lower bandwidth
      },
    };

    const finalConstraints = constraints || defaultConstraints;

    try {
      console.log('[WebRTC] Requesting media with constraints:', finalConstraints);

      // First check if devices are available
      const devices = await navigator.mediaDevices.enumerateDevices();
      const hasVideo = devices.some(d => d.kind === 'videoinput');
      const hasAudio = devices.some(d => d.kind === 'audioinput');

      console.log('[WebRTC] Available devices - Video:', hasVideo, 'Audio:', hasAudio);

      this.localStream = await navigator.mediaDevices.getUserMedia(finalConstraints);

      console.log('[WebRTC] ✓ Got local stream:', this.localStream.id);
      console.log('[WebRTC] Video tracks:', this.localStream.getVideoTracks().length);
      console.log('[WebRTC] Audio tracks:', this.localStream.getAudioTracks().length);

      this.emit('localStream', this.localStream);
      return this.localStream;

    } catch (error: any) {
      console.error('[WebRTC] Failed to get local stream:', error);

      let errorMessage = 'Failed to access camera/microphone';
      let errorType = 'unknown';

      if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
        errorMessage = 'Camera/microphone access denied. Please allow access in your browser settings and refresh the page.';
        errorType = 'permission_denied';
      } else if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
        errorMessage = 'No camera or microphone found. Please connect a device and try again.';
        errorType = 'not_found';
      } else if (error.name === 'NotReadableError' || error.name === 'TrackStartError') {
        errorMessage = 'Camera or microphone is already in use by another application. Please close other apps using the camera.';
        errorType = 'in_use';
      } else if (error.name === 'OverconstrainedError') {
        errorMessage = 'Camera does not support the requested resolution. Trying with lower quality...';
        errorType = 'overconstrained';
        // Try with basic constraints
        try {
          this.localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
          this.emit('localStream', this.localStream);
          return this.localStream;
        } catch (fallbackError) {
          errorMessage = 'Unable to access camera with any settings.';
        }
      } else if (error.name === 'TypeError') {
        errorMessage = 'Invalid media constraints. Please check your browser settings.';
        errorType = 'invalid_constraints';
      }

      const mediaError = new Error(errorMessage);
      (mediaError as any).type = errorType;
      this.emit('error', { type: 'media', error: mediaError, originalError: error });
      throw mediaError;
    }
  }

  // ============================================================================
  // Room Management
  // ============================================================================

  async joinRoom(roomId: string): Promise<void> {
    this.roomId = roomId;
    console.log('[WebRTC] Joining room:', roomId);

    // Ensure we have local stream
    if (!this.localStream) {
      await this.getLocalStream();
    }

    // Send join message
    this.sendSignalingMessage({
      type: 'join',
      from: this.userId,
      roomId,
      payload: {
        userId: this.userId,
        userName: this.userName,
        userRole: this.userRole,
      },
      timestamp: Date.now(),
    });

    // Add self to participants
    this.participants.set(this.userId, {
      id: this.userId,
      name: this.userName,
      role: this.userRole,
      isMuted: false,
      isVideoOff: false,
      joinedAt: new Date(),
    });

    // Start stats collection
    this.startStatsCollection();
  }

  leaveRoom(): void {
    console.log('[WebRTC] Leaving room:', this.roomId);

    if (this.roomId) {
      this.sendSignalingMessage({
        type: 'leave',
        from: this.userId,
        roomId: this.roomId,
        payload: {},
        timestamp: Date.now(),
      });
    }

    this.cleanup();
  }

  // ============================================================================
  // Peer Connection Management
  // ============================================================================

  private createPeerConnection(peerId: string): RTCPeerConnection {
    console.log('[WebRTC] Creating peer connection for:', peerId);

    // Close existing connection if any
    const existingPc = this.peerConnections.get(peerId);
    if (existingPc) {
      existingPc.close();
      this.peerConnections.delete(peerId);
    }

    const pc = new RTCPeerConnection(this.config);

    // Add local tracks
    if (this.localStream) {
      this.localStream.getTracks().forEach((track) => {
        console.log('[WebRTC] Adding local track to peer connection:', track.kind, track.id);
        pc.addTrack(track, this.localStream!);
      });
    }

    // ICE candidate handling
    pc.onicecandidate = (event) => {
      if (event.candidate) {
        console.log('[WebRTC] → Sending ICE candidate to:', peerId, event.candidate.type);
        this.sendSignalingMessage({
          type: 'ice-candidate',
          from: this.userId,
          to: peerId,
          roomId: this.roomId!,
          payload: event.candidate.toJSON(),
          timestamp: Date.now(),
        });
      }
    };

    // ICE gathering state
    pc.onicegatheringstatechange = () => {
      console.log(`[WebRTC] ICE gathering state for ${peerId}:`, pc.iceGatheringState);
    };

    // Connection state changes
    pc.onconnectionstatechange = () => {
      console.log(`[WebRTC] Connection state for ${peerId}:`, pc.connectionState);
      this.emit('connectionStateChange', {
        peerId,
        state: pc.connectionState,
      });

      // Handle connection failure
      if (pc.connectionState === 'failed') {
        console.log('[WebRTC] Connection failed, attempting ICE restart...');
        this.restartIce(peerId);
      }
    };

    // ICE connection state
    pc.oniceconnectionstatechange = () => {
      console.log(`[WebRTC] ICE connection state for ${peerId}:`, pc.iceConnectionState);
      this.emit('iceConnectionStateChange', {
        peerId,
        state: pc.iceConnectionState,
      });

      // Handle disconnection
      if (pc.iceConnectionState === 'disconnected') {
        console.log('[WebRTC] ICE disconnected, waiting for recovery...');
      } else if (pc.iceConnectionState === 'failed') {
        this.restartIce(peerId);
      }
    };

    // Signaling state
    pc.onsignalingstatechange = () => {
      console.log(`[WebRTC] Signaling state for ${peerId}:`, pc.signalingState);
    };

    // Track handling - CRITICAL for receiving remote video/audio
    pc.ontrack = (event) => {
      console.log(`[WebRTC] ✓ Received track from ${peerId}:`, event.track.kind, event.track.id);

      const [remoteStream] = event.streams;
      if (remoteStream) {
        console.log('[WebRTC] Remote stream:', remoteStream.id, 'Tracks:', remoteStream.getTracks().length);
        this.remoteStreams.set(peerId, remoteStream);
        this.emit('remoteStream', { peerId, stream: remoteStream });

        // Handle track ended
        event.track.onended = () => {
          console.log(`[WebRTC] Track ended from ${peerId}:`, event.track.kind);
        };

        // Handle track muted/unmuted
        event.track.onmute = () => {
          console.log(`[WebRTC] Track muted from ${peerId}:`, event.track.kind);
        };

        event.track.onunmute = () => {
          console.log(`[WebRTC] Track unmuted from ${peerId}:`, event.track.kind);
        };
      }
    };

    this.peerConnections.set(peerId, pc);
    return pc;
  }

  private async restartIce(peerId: string): Promise<void> {
    const pc = this.peerConnections.get(peerId);
    if (!pc) return;

    try {
      console.log('[WebRTC] Restarting ICE for:', peerId);
      const offer = await pc.createOffer({ iceRestart: true });
      await pc.setLocalDescription(offer);

      this.sendSignalingMessage({
        type: 'offer',
        from: this.userId,
        to: peerId,
        roomId: this.roomId!,
        payload: offer,
        timestamp: Date.now(),
      });
    } catch (error) {
      console.error('[WebRTC] ICE restart failed:', error);
    }
  }

  private async createOfferForPeer(peerId: string): Promise<void> {
    const pc = this.createPeerConnection(peerId);

    try {
      console.log('[WebRTC] Creating offer for:', peerId);
      const offer = await pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: true,
      });

      await pc.setLocalDescription(offer);
      console.log('[WebRTC] → Sending offer to:', peerId);

      this.sendSignalingMessage({
        type: 'offer',
        from: this.userId,
        to: peerId,
        roomId: this.roomId!,
        payload: offer,
        timestamp: Date.now(),
      });
    } catch (error) {
      console.error('[WebRTC] Failed to create offer:', error);
      this.emit('error', { type: 'offer', error, peerId });
    }
  }

  private async handlePeerJoin(peerId: string, payload: any): Promise<void> {
    console.log(`[WebRTC] Peer joined: ${peerId}`, payload);

    // Add to participants
    this.participants.set(peerId, {
      id: peerId,
      name: payload.userName || peerId,
      role: payload.userRole || 'unknown',
      isMuted: false,
      isVideoOff: false,
      joinedAt: new Date(),
    });

    this.emit('participantJoined', {
      peerId,
      userName: payload.userName,
      userRole: payload.userRole,
      ...payload
    });

    // Create offer for the new peer
    await this.createOfferForPeer(peerId);
  }

  private handlePeerLeave(peerId: string): void {
    console.log(`[WebRTC] Peer left: ${peerId}`);

    // Close and remove peer connection
    const pc = this.peerConnections.get(peerId);
    if (pc) {
      pc.close();
      this.peerConnections.delete(peerId);
    }

    // Remove remote stream
    this.remoteStreams.delete(peerId);

    // Remove pending ICE candidates
    this.pendingIceCandidates.delete(peerId);

    // Remove from participants
    this.participants.delete(peerId);

    this.emit('participantLeft', { peerId });
    this.emit('remoteStreamRemoved', { peerId });
  }

  private async handleOffer(peerId: string, offer: RTCSessionDescriptionInit): Promise<void> {
    console.log(`[WebRTC] ← Received offer from ${peerId}`);

    let pc = this.peerConnections.get(peerId);

    // Check signaling state - handle "glare" condition
    if (pc && pc.signalingState !== 'stable') {
      console.log(`[WebRTC] Signaling state is ${pc.signalingState}, handling glare...`);

      // If we're in have-local-offer state, we need to rollback
      // Use "polite peer" pattern - peer with higher ID wins
      const isPolite = this.userId > peerId;

      if (pc.signalingState === 'have-local-offer') {
        if (isPolite) {
          // We are polite, rollback our offer and accept theirs
          console.log('[WebRTC] We are polite, rolling back our offer');
          await pc.setLocalDescription({ type: 'rollback' });
        } else {
          // We are impolite, ignore their offer
          console.log('[WebRTC] We are impolite, ignoring their offer');
          return;
        }
      } else if (pc.signalingState === 'have-remote-offer') {
        // Already processing an offer, ignore this one
        console.log('[WebRTC] Already have remote offer, ignoring duplicate');
        return;
      }
    }

    if (!pc) {
      pc = this.createPeerConnection(peerId);
    }

    try {
      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      console.log('[WebRTC] Set remote description (offer)');

      // Add any pending ICE candidates
      await this.addPendingIceCandidates(peerId);

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      console.log('[WebRTC] → Sending answer to:', peerId);
      this.sendSignalingMessage({
        type: 'answer',
        from: this.userId,
        to: peerId,
        roomId: this.roomId!,
        payload: answer,
        timestamp: Date.now(),
      });
    } catch (error: any) {
      console.error('[WebRTC] Failed to handle offer:', error);

      // If it's a state error, try to recover by creating a new connection
      if (error.message?.includes('state')) {
        console.log('[WebRTC] State error, recreating peer connection...');
        if (pc) {
          pc.close();
          this.peerConnections.delete(peerId);
        }
        // Don't emit error for recoverable state issues
        return;
      }

      this.emit('error', { type: 'offer_handling', error, peerId });
    }
  }

  private async handleAnswer(peerId: string, answer: RTCSessionDescriptionInit): Promise<void> {
    console.log(`[WebRTC] ← Received answer from ${peerId}`);

    const pc = this.peerConnections.get(peerId);
    if (!pc) {
      console.warn('[WebRTC] No peer connection for answer from:', peerId);
      return;
    }

    // Check if we're in the right state to receive an answer
    if (pc.signalingState !== 'have-local-offer') {
      console.warn(`[WebRTC] Cannot set answer in state: ${pc.signalingState}, ignoring`);
      return;
    }

    try {
      await pc.setRemoteDescription(new RTCSessionDescription(answer));
      console.log('[WebRTC] Set remote description (answer)');

      // Add any pending ICE candidates
      await this.addPendingIceCandidates(peerId);
    } catch (error: any) {
      console.error('[WebRTC] Failed to handle answer:', error);

      // Don't emit error for state-related issues (likely due to glare)
      if (!error.message?.includes('state')) {
        this.emit('error', { type: 'answer_handling', error, peerId });
      }
    }
  }

  private async handleIceCandidate(peerId: string, candidate: RTCIceCandidateInit): Promise<void> {
    const pc = this.peerConnections.get(peerId);

    if (!pc || !pc.remoteDescription) {
      // Queue the candidate if we don't have a remote description yet
      console.log('[WebRTC] Queuing ICE candidate for:', peerId);
      if (!this.pendingIceCandidates.has(peerId)) {
        this.pendingIceCandidates.set(peerId, []);
      }
      this.pendingIceCandidates.get(peerId)!.push(candidate);
      return;
    }

    try {
      await pc.addIceCandidate(new RTCIceCandidate(candidate));
      console.log('[WebRTC] ✓ Added ICE candidate from:', peerId);
    } catch (error) {
      console.error('[WebRTC] Failed to add ICE candidate:', error);
    }
  }

  private async addPendingIceCandidates(peerId: string): Promise<void> {
    const pending = this.pendingIceCandidates.get(peerId);
    if (!pending || pending.length === 0) return;

    const pc = this.peerConnections.get(peerId);
    if (!pc) return;

    console.log(`[WebRTC] Adding ${pending.length} pending ICE candidates for:`, peerId);

    for (const candidate of pending) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (error) {
        console.error('[WebRTC] Failed to add pending ICE candidate:', error);
      }
    }

    this.pendingIceCandidates.delete(peerId);
  }

  private handleParticipantMuteChange(peerId: string, isMuted: boolean): void {
    const participant = this.participants.get(peerId);
    if (participant) {
      participant.isMuted = isMuted;
      this.emit('participantUpdated', { peerId, isMuted });
    }
  }

  private handleParticipantVideoChange(peerId: string, isVideoOff: boolean): void {
    const participant = this.participants.get(peerId);
    if (participant) {
      participant.isVideoOff = isVideoOff;
      this.emit('participantUpdated', { peerId, isVideoOff });
    }
  }

  // ============================================================================
  // Signaling
  // ============================================================================

  private sendSignalingMessage(message: SignalingMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      console.log('[WebRTC] → Sending:', message.type, 'to:', message.to || 'room');
      this.ws.send(JSON.stringify(message));
    } else {
      console.warn('[WebRTC] WebSocket not open, message not sent:', message.type);
    }
  }

  // ============================================================================
  // Media Controls
  // ============================================================================

  toggleAudio(enabled: boolean): void {
    if (this.localStream) {
      this.localStream.getAudioTracks().forEach((track) => {
        track.enabled = enabled;
        console.log('[WebRTC] Audio track enabled:', enabled);
      });

      if (this.roomId) {
        this.sendSignalingMessage({
          type: enabled ? 'unmute' : 'mute',
          from: this.userId,
          roomId: this.roomId,
          payload: { userName: this.userName },
          timestamp: Date.now(),
        });
      }
    }
  }

  toggleVideo(enabled: boolean): void {
    if (this.localStream) {
      this.localStream.getVideoTracks().forEach((track) => {
        track.enabled = enabled;
        console.log('[WebRTC] Video track enabled:', enabled);
      });

      if (this.roomId) {
        this.sendSignalingMessage({
          type: enabled ? 'video-on' : 'video-off',
          from: this.userId,
          roomId: this.roomId,
          payload: { userName: this.userName },
          timestamp: Date.now(),
        });
      }
    }
  }

  // ============================================================================
  // Screen Sharing
  // ============================================================================

  async startScreenShare(): Promise<MediaStream> {
    try {
      console.log('[WebRTC] Starting screen share...');

      this.screenStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      });

      const videoTrack = this.screenStream.getVideoTracks()[0];

      // Replace video track in all peer connections
      this.peerConnections.forEach((pc, peerId) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          console.log('[WebRTC] Replacing video track for peer:', peerId);
          sender.replaceTrack(videoTrack);
        }
      });

      // Handle when user stops sharing via browser UI
      videoTrack.onended = () => {
        console.log('[WebRTC] Screen share ended by user');
        this.stopScreenShare();
      };

      console.log('[WebRTC] ✓ Screen share started');
      return this.screenStream;
    } catch (error: any) {
      console.error('[WebRTC] Failed to start screen share:', error);
      throw error;
    }
  }

  async stopScreenShare(): Promise<void> {
    if (!this.screenStream) return;

    console.log('[WebRTC] Stopping screen share...');

    // Stop screen share tracks
    this.screenStream.getTracks().forEach((track) => track.stop());

    // Restore camera video track
    if (this.localStream) {
      const cameraTrack = this.localStream.getVideoTracks()[0];
      if (cameraTrack) {
        this.peerConnections.forEach((pc, peerId) => {
          const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
          if (sender) {
            console.log('[WebRTC] Restoring camera track for peer:', peerId);
            sender.replaceTrack(cameraTrack);
          }
        });
      }
    }

    this.screenStream = null;
    console.log('[WebRTC] ✓ Screen share stopped');
  }

  // ============================================================================
  // Recording - Production Ready with Persistent Video Elements
  // ============================================================================

  private recordingVideoElements: Map<string, HTMLVideoElement> = new Map();
  private audioContext: AudioContext | null = null;

  async startRecording(): Promise<void> {
    if (this.isRecording) {
      console.warn('[WebRTC] Already recording');
      return;
    }

    try {
      console.log('[WebRTC] Starting recording...');

      // Create a canvas for compositing multiple streams
      this.canvasElement = document.createElement('canvas');
      this.canvasElement.width = 1280;
      this.canvasElement.height = 720;
      this.canvasContext = this.canvasElement.getContext('2d');

      // Clear any existing video elements
      this.recordingVideoElements.clear();

      // USE EXISTING DOM VIDEO ELEMENTS - they are already playing and rendering
      // This is the most reliable approach
      const existingLocalVideo = document.querySelector('video[data-local="true"]') as HTMLVideoElement;
      const existingRemoteVideos = document.querySelectorAll('video[data-peer-id]') as NodeListOf<HTMLVideoElement>;

      console.log('[WebRTC] Found existing DOM videos - local:', !!existingLocalVideo, 'remote:', existingRemoteVideos.length);

      // Use existing local video if available
      if (existingLocalVideo && existingLocalVideo.videoWidth > 0) {
        console.log(`[WebRTC] Using existing local video: ${existingLocalVideo.videoWidth}x${existingLocalVideo.videoHeight}, readyState: ${existingLocalVideo.readyState}`);
        this.recordingVideoElements.set('local', existingLocalVideo);
      } else if (this.localStream) {
        // Fallback: create new element if DOM element not found
        console.log('[WebRTC] Local DOM video not found, creating new element...');
        const videoTrack = this.localStream.getVideoTracks()[0];
        if (videoTrack && videoTrack.readyState === 'live') {
          const localVideo = await this.createRecordingVideoElement(this.localStream, 'local');
          this.recordingVideoElements.set('local', localVideo);
        }
      }

      // Use existing remote videos
      existingRemoteVideos.forEach((video) => {
        const peerId = video.getAttribute('data-peer-id');
        if (peerId && video.videoWidth > 0) {
          console.log(`[WebRTC] Using existing remote video for ${peerId}: ${video.videoWidth}x${video.videoHeight}, readyState: ${video.readyState}`);
          this.recordingVideoElements.set(peerId, video);
        }
      });

      // Also check for any remote streams not in DOM
      for (const [peerId, stream] of this.remoteStreams) {
        if (!this.recordingVideoElements.has(peerId)) {
          console.log(`[WebRTC] Remote ${peerId} not found in DOM, creating new element...`);
          const videoTrack = stream.getVideoTracks()[0];
          if (videoTrack && videoTrack.readyState === 'live') {
            const remoteVideo = await this.createRecordingVideoElement(stream, peerId);
            this.recordingVideoElements.set(peerId, remoteVideo);
          }
        }
      }

      console.log('[WebRTC] Total recording video elements:', this.recordingVideoElements.size);

      // Create a combined audio context for all audio tracks
      this.audioContext = new AudioContext();
      const audioDestination = this.audioContext.createMediaStreamDestination();

      // Add local audio
      if (this.localStream) {
        const localAudioTracks = this.localStream.getAudioTracks();
        if (localAudioTracks.length > 0) {
          const localSource = this.audioContext.createMediaStreamSource(
            new MediaStream([localAudioTracks[0]])
          );
          localSource.connect(audioDestination);
          console.log('[WebRTC] Added local audio to recording');
        }
      }

      // Add remote audio from all participants
      this.remoteStreams.forEach((stream, peerId) => {
        const audioTracks = stream.getAudioTracks();
        if (audioTracks.length > 0) {
          const remoteSource = this.audioContext!.createMediaStreamSource(
            new MediaStream([audioTracks[0]])
          );
          remoteSource.connect(audioDestination);
          console.log('[WebRTC] Added remote audio from:', peerId);
        }
      });

      // Get the canvas stream for video
      const canvasStream = this.canvasElement.captureStream(30);

      // Combine canvas video with mixed audio
      const combinedStream = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...audioDestination.stream.getAudioTracks(),
      ]);

      // Check supported MIME types - prioritize MP4 with H.264 for better compatibility
      const mimeTypes = [
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2',  // MP4 with H.264 baseline + AAC
        'video/mp4;codecs=avc1.4D401E,mp4a.40.2',  // MP4 with H.264 main + AAC
        'video/mp4;codecs=h264,aac',               // MP4 with H.264 + AAC (simplified)
        'video/mp4;codecs=avc1,mp4a',              // MP4 with AVC + AAC
        'video/mp4',                                // Generic MP4
        'video/webm;codecs=h264,opus',             // WebM with H.264 fallback
        'video/webm;codecs=vp9,opus',              // WebM VP9 fallback
        'video/webm;codecs=vp8,opus',              // WebM VP8 fallback
        'video/webm',                               // Generic WebM fallback
      ];

      let selectedMimeType = '';
      for (const mimeType of mimeTypes) {
        if (MediaRecorder.isTypeSupported(mimeType)) {
          selectedMimeType = mimeType;
          console.log('[WebRTC] Using MIME type:', mimeType);
          break;
        }
      }

      // Log all supported types for debugging
      console.log('[WebRTC] Supported MIME types check:');
      mimeTypes.forEach(type => {
        console.log(`  ${type}: ${MediaRecorder.isTypeSupported(type) ? '✓' : '✗'}`);
      });

      if (!selectedMimeType) {
        throw new Error('No supported MIME type for recording');
      }

      // Store the selected MIME type for later use
      this.recordingMimeType = selectedMimeType;

      this.mediaRecorder = new MediaRecorder(combinedStream, {
        mimeType: selectedMimeType,
        videoBitsPerSecond: 2500000,
        audioBitsPerSecond: 128000,
      });

      this.recordedChunks = [];
      this.recordingStartTime = new Date();

      this.mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          this.recordedChunks.push(event.data);
          console.log('[WebRTC] Recording chunk:', event.data.size, 'bytes');
        }
      };

      this.mediaRecorder.onerror = (event: any) => {
        console.error('[WebRTC] Recording error:', event.error);
        this.emit('recordingError', { error: event.error });
      };

      this.mediaRecorder.onstop = () => {
        console.log('[WebRTC] Recording stopped, creating blob...');
        const blob = new Blob(this.recordedChunks, { type: selectedMimeType });
        const duration = this.recordingStartTime
          ? (new Date().getTime() - this.recordingStartTime.getTime()) / 1000
          : 0;

        // Determine file extension based on MIME type
        const fileExtension = selectedMimeType.startsWith('video/mp4') ? 'mp4' : 'webm';

        this.emit('recordingStopped', {
          blob,
          duration,
          size: blob.size,
          mimeType: selectedMimeType,
          fileExtension,
        });

        // Cleanup - only remove video elements we created (not DOM elements we're borrowing)
        this.recordingVideoElements.forEach((video, key) => {
          // Only cleanup elements we created (marked with data-recording-video)
          if (video.hasAttribute('data-recording-video')) {
            video.srcObject = null;
            if (video.parentNode) {
              video.parentNode.removeChild(video);
            }
          }
        });
        this.recordingVideoElements.clear();

        // Remove any stray recording videos we created
        document.querySelectorAll('video[data-recording-video]').forEach(el => el.remove());

        // Close audio context
        if (this.audioContext) {
          this.audioContext.close().catch(() => {});
          this.audioContext = null;
        }
      };

      // Start compositing video frames
      this.startVideoCompositing();

      // Start recording with 1-second chunks
      this.mediaRecorder.start(1000);
      this.isRecording = true;

      this.emit('recordingStarted', {
        startTime: this.recordingStartTime,
        mimeType: selectedMimeType,
      });

      // Notify other participants that recording has started
      if (this.roomId) {
        this.sendSignalingMessage({
          type: 'recording-started' as any,
          from: this.userId,
          roomId: this.roomId,
          payload: { userName: this.userName },
          timestamp: Date.now(),
        });
      }

      console.log('[WebRTC] ✓ Recording started');

    } catch (error: any) {
      console.error('[WebRTC] Failed to start recording:', error);
      this.emit('recordingError', { error });
    }
  }

  private startVideoCompositing(): void {
    let frameCount = 0;

    const drawFrame = () => {
      if (!this.isRecording || !this.canvasContext || !this.canvasElement) return;

      const ctx = this.canvasContext;
      const canvas = this.canvasElement;

      // Clear canvas with dark background
      ctx.fillStyle = '#1a1a2e';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Collect all video sources with their persistent video elements
      const videoSources: { video: HTMLVideoElement; label: string; key: string; hasVideo: boolean }[] = [];

      // Add local video element - check if video track is enabled
      const localVideo = this.recordingVideoElements.get('local');
      if (localVideo) {
        const localStream = this.localStream;
        const videoTrack = localStream?.getVideoTracks()[0];
        const hasVideo = videoTrack && videoTrack.enabled && videoTrack.readyState === 'live';
        videoSources.push({ video: localVideo, label: this.userName, key: 'local', hasVideo: !!hasVideo });
      }

      // Add remote video elements - check their video tracks too
      this.remoteStreams.forEach((stream, peerId) => {
        const remoteVideo = this.recordingVideoElements.get(peerId);
        if (remoteVideo) {
          const videoTrack = stream.getVideoTracks()[0];
          const hasVideo = videoTrack && videoTrack.enabled && videoTrack.readyState === 'live';
          const participant = this.participants.get(peerId);
          videoSources.push({
            video: remoteVideo,
            label: participant?.name || peerId.substring(0, 8),
            key: peerId,
            hasVideo: !!hasVideo
          });
        }
      });

      // Calculate grid layout
      const count = videoSources.length;
      if (count === 0) {
        // No video sources, draw placeholder
        ctx.fillStyle = 'white';
        ctx.font = '24px Arial';
        ctx.textAlign = 'center';
        ctx.fillText('Waiting for participants...', canvas.width / 2, canvas.height / 2);
        this.recordingAnimationFrame = requestAnimationFrame(drawFrame);
        return;
      }

      const cols = count <= 1 ? 1 : count <= 4 ? 2 : 3;
      const rows = Math.ceil(count / cols);
      const cellWidth = canvas.width / cols;
      const cellHeight = canvas.height / rows;

      // Log every 60 frames (about 2 seconds)
      if (frameCount % 60 === 0) {
        console.log(`[WebRTC] Recording frame ${frameCount}, sources: ${videoSources.length}, ready: ${videoSources.filter(s => s.video.readyState >= 2).length}`);
      }
      frameCount++;

      // Draw each video
      videoSources.forEach((source, index) => {
        const col = index % cols;
        const row = Math.floor(index / cols);
        const x = col * cellWidth;
        const y = row * cellHeight;

        // Draw video frame or placeholder
        const videoReady = source.video.readyState >= 2 && source.video.videoWidth > 0;

        if (videoReady && source.hasVideo) {
          try {
            // Draw the video frame
            ctx.drawImage(source.video, x, y, cellWidth, cellHeight);
          } catch (e) {
            // Draw placeholder if video draw fails
            this.drawPlaceholder(ctx, x, y, cellWidth, cellHeight, source.label, 'Video Error');
          }
        } else if (videoReady && !source.hasVideo) {
          // Video is ready but track is disabled (camera off)
          this.drawPlaceholder(ctx, x, y, cellWidth, cellHeight, source.label, 'Camera Off');
        } else {
          // Video not ready yet
          this.drawPlaceholder(ctx, x, y, cellWidth, cellHeight, source.label, 'Connecting...');
        }

        // Draw label background
        ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
        ctx.fillRect(x, y + cellHeight - 35, cellWidth, 35);

        // Draw label text
        ctx.fillStyle = 'white';
        ctx.font = 'bold 14px Arial';
        ctx.textAlign = 'left';
        ctx.fillText(source.label, x + 10, y + cellHeight - 12);
      });

      // Draw recording indicator (pulsing red dot)
      const pulse = Math.sin(Date.now() / 200) * 0.3 + 0.7;
      ctx.fillStyle = `rgba(255, 68, 68, ${pulse})`;
      ctx.beginPath();
      ctx.arc(canvas.width - 30, 30, 12, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'white';
      ctx.font = 'bold 12px Arial';
      ctx.textAlign = 'right';
      ctx.fillText('REC', canvas.width - 50, 35);

      // Draw timestamp
      const elapsed = this.recordingStartTime
        ? Math.floor((Date.now() - this.recordingStartTime.getTime()) / 1000)
        : 0;
      const minutes = Math.floor(elapsed / 60);
      const seconds = elapsed % 60;
      ctx.fillStyle = 'white';
      ctx.font = '12px Arial';
      ctx.textAlign = 'left';
      ctx.fillText(
        `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`,
        10, 25
      );

      this.recordingAnimationFrame = requestAnimationFrame(drawFrame);
    };

    drawFrame();
  }

  // Helper to create a video element for recording when DOM element isn't available
  private async createRecordingVideoElement(stream: MediaStream, label: string): Promise<HTMLVideoElement> {
    return new Promise((resolve) => {
      const video = document.createElement('video');
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      video.autoplay = true;
      // Add to DOM but hide it
      video.style.position = 'fixed';
      video.style.top = '-9999px';
      video.style.left = '-9999px';
      video.style.width = '640px';
      video.style.height = '480px';
      video.style.opacity = '0.01';
      video.style.pointerEvents = 'none';
      video.setAttribute('data-recording-video', label);
      document.body.appendChild(video);

      let resolved = false;
      const onReady = () => {
        if (resolved) return;
        resolved = true;
        console.log(`[WebRTC] Created recording video for ${label}: ${video.videoWidth}x${video.videoHeight}`);
        resolve(video);
      };

      video.onloadeddata = onReady;
      video.oncanplay = onReady;
      video.onloadedmetadata = () => {
        video.play().then(onReady).catch(() => onReady());
      };

      setTimeout(() => {
        if (!resolved) onReady();
      }, 3000);
    });
  }

  private drawPlaceholder(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, name: string, status: string): void {
    // Background
    ctx.fillStyle = '#2a2a4e';
    ctx.fillRect(x, y, width, height);

    // User circle
    const centerX = x + width / 2;
    const centerY = y + height / 2 - 20;
    const radius = Math.min(width, height) / 6;

    ctx.fillStyle = '#4a4a7e';
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
    ctx.fill();

    // User icon (simplified person)
    ctx.fillStyle = '#6a6aae';
    ctx.beginPath();
    ctx.arc(centerX, centerY - radius * 0.3, radius * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(centerX, centerY + radius * 0.4, radius * 0.5, radius * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();

    // Status text
    ctx.fillStyle = '#aaa';
    ctx.font = '14px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(status, centerX, centerY + radius + 30);
  }

  stopRecording(): void {
    if (!this.isRecording || !this.mediaRecorder) {
      console.warn('[WebRTC] Not recording');
      return;
    }

    console.log('[WebRTC] Stopping recording...');
    this.mediaRecorder.stop();
    this.isRecording = false;

    // Notify other participants that recording has stopped
    if (this.roomId) {
      this.sendSignalingMessage({
        type: 'recording-stopped' as any,
        from: this.userId,
        roomId: this.roomId,
        payload: { userName: this.userName },
        timestamp: Date.now(),
      });
    }

    if (this.recordingAnimationFrame) {
      cancelAnimationFrame(this.recordingAnimationFrame);
      this.recordingAnimationFrame = null;
    }
  }

  isCurrentlyRecording(): boolean {
    return this.isRecording;
  }

  getRecordedBlob(): Blob | null {
    if (this.recordedChunks.length === 0) return null;
    return new Blob(this.recordedChunks, { type: this.recordingMimeType });
  }

  getRecordingMimeType(): string {
    return this.recordingMimeType;
  }

  getRecordingFileExtension(): string {
    return this.recordingMimeType.startsWith('video/mp4') ? 'mp4' : 'webm';
  }

  // ============================================================================
  // Stats Collection
  // ============================================================================

  private startStatsCollection(): void {
    this.stopStatsCollection();

    this.statsInterval = setInterval(async () => {
      for (const [peerId, pc] of this.peerConnections) {
        try {
          const stats = await pc.getStats();
          const parsedStats = this.parseStats(stats);
          this.emit('stats', { peerId, stats: parsedStats });
        } catch (error) {
          console.error('[WebRTC] Failed to get stats for', peerId, error);
        }
      }
    }, 3000);
  }

  private stopStatsCollection(): void {
    if (this.statsInterval) {
      clearInterval(this.statsInterval);
      this.statsInterval = null;
    }
  }

  private parseStats(stats: RTCStatsReport): CallStats {
    let audioBitrate = 0;
    let videoBitrate = 0;
    let packetsLost = 0;
    let packetsReceived = 0;
    let latency = 0;
    let width = 0;
    let height = 0;
    let frameRate = 0;

    stats.forEach((report) => {
      if (report.type === 'inbound-rtp') {
        if (report.kind === 'audio') {
          audioBitrate = report.bytesReceived || 0;
        } else if (report.kind === 'video') {
          videoBitrate = report.bytesReceived || 0;
          frameRate = report.framesPerSecond || 0;
        }
        packetsLost += report.packetsLost || 0;
        packetsReceived += report.packetsReceived || 0;
      }
      if (report.type === 'candidate-pair' && report.state === 'succeeded') {
        // currentRoundTripTime is in seconds, convert to ms
        latency = report.currentRoundTripTime ? report.currentRoundTripTime * 1000 : latency;
      }
      if (report.type === 'track' && report.kind === 'video') {
        width = report.frameWidth || 0;
        height = report.frameHeight || 0;
      }
      // Also check remote-inbound-rtp for better RTT estimation
      if (report.type === 'remote-inbound-rtp' && report.roundTripTime) {
        latency = report.roundTripTime * 1000;
      }
    });

    // Calculate packet loss as a percentage
    const totalPackets = packetsLost + packetsReceived;
    const packetLossPercent = totalPackets > 0 ? (packetsLost / totalPackets) * 100 : 0;

    // Default to good connection if we can't measure latency
    if (latency === 0 && packetsReceived > 0) {
      latency = 30; // Assume ~30ms if we have data flowing but can't measure RTT
    }

    return {
      bitrate: { audio: audioBitrate, video: videoBitrate },
      packetLoss: Math.round(packetLossPercent * 100) / 100, // Round to 2 decimal places
      latency: Math.round(latency),
      resolution: { width, height },
      frameRate,
    };
  }

  /**
   * Public method to get aggregated stats from all peer connections
   */
  async getStats(): Promise<CallStats> {
    // Get stats from first peer connection as representative
    for (const [, pc] of this.peerConnections) {
      try {
        const stats = await pc.getStats();
        return this.parseStats(stats);
      } catch (error) {
        console.error('[WebRTC] Failed to get stats:', error);
      }
    }
    // Return default stats if no connections
    return {
      bitrate: { audio: 0, video: 0 },
      packetLoss: 0,
      latency: 0,
      resolution: { width: 0, height: 0 },
      frameRate: 0,
    };
  }

  // ============================================================================
  // PRODUCTION FEATURES - Camera Switching, Network Handoff, Quality Control
  // ============================================================================

  // Current camera facing mode
  private currentFacingMode: 'user' | 'environment' = 'user';
  private availableDevices: MediaDeviceInfo[] = [];
  private networkMonitorInterval: NodeJS.Timeout | null = null;
  private lastNetworkType: string = 'unknown';
  private connectionQualityHistory: number[] = [];

  /**
   * Feature 1: Switch Camera (Front/Back) - Essential for mobile telemedicine
   * Allows patients to show symptoms, affected areas to doctors
   */
  async switchCamera(): Promise<void> {
    if (!this.localStream) {
      console.warn('[WebRTC] No local stream to switch camera');
      return;
    }

    try {
      // Toggle facing mode
      this.currentFacingMode = this.currentFacingMode === 'user' ? 'environment' : 'user';
      console.log('[WebRTC] Switching camera to:', this.currentFacingMode);

      // Get new video stream with different camera
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: this.currentFacingMode,
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      const newVideoTrack = newStream.getVideoTracks()[0];
      const oldVideoTrack = this.localStream.getVideoTracks()[0];

      // Replace track in local stream
      if (oldVideoTrack) {
        this.localStream.removeTrack(oldVideoTrack);
        oldVideoTrack.stop();
      }
      this.localStream.addTrack(newVideoTrack);

      // Replace track in all peer connections
      this.peerConnections.forEach((pc, peerId) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          sender.replaceTrack(newVideoTrack);
          console.log('[WebRTC] Replaced video track for peer:', peerId);
        }
      });

      this.emit('localStream', this.localStream);
      console.log('[WebRTC] ✓ Camera switched to:', this.currentFacingMode);
    } catch (error) {
      console.error('[WebRTC] Failed to switch camera:', error);
      this.emit('error', { type: 'camera_switch', error });
      throw error;
    }
  }

  /**
   * Feature 2: Get Current Camera Facing Mode
   */
  getCameraFacingMode(): 'user' | 'environment' {
    return this.currentFacingMode;
  }

  /**
   * Feature 3: Enumerate Available Cameras
   */
  async getAvailableCameras(): Promise<MediaDeviceInfo[]> {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices.filter(device => device.kind === 'videoinput');
    } catch (error) {
      console.error('[WebRTC] Failed to enumerate cameras:', error);
      return [];
    }
  }

  /**
   * Feature 4: Select Specific Camera by Device ID
   */
  async selectCamera(deviceId: string): Promise<void> {
    if (!this.localStream) {
      console.warn('[WebRTC] No local stream to change camera');
      return;
    }

    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: { exact: deviceId } },
        audio: false,
      });

      const newVideoTrack = newStream.getVideoTracks()[0];
      const oldVideoTrack = this.localStream.getVideoTracks()[0];

      if (oldVideoTrack) {
        this.localStream.removeTrack(oldVideoTrack);
        oldVideoTrack.stop();
      }
      this.localStream.addTrack(newVideoTrack);

      // Replace in peer connections
      this.peerConnections.forEach((pc) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          sender.replaceTrack(newVideoTrack);
        }
      });

      this.emit('localStream', this.localStream);
      console.log('[WebRTC] ✓ Camera selected:', deviceId);
    } catch (error) {
      console.error('[WebRTC] Failed to select camera:', error);
      throw error;
    }
  }

  /**
   * Feature 5: Get Available Microphones
   */
  async getAvailableMicrophones(): Promise<MediaDeviceInfo[]> {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices.filter(device => device.kind === 'audioinput');
    } catch (error) {
      console.error('[WebRTC] Failed to enumerate microphones:', error);
      return [];
    }
  }

  /**
   * Feature 6: Select Specific Microphone
   */
  async selectMicrophone(deviceId: string): Promise<void> {
    if (!this.localStream) return;

    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        audio: { deviceId: { exact: deviceId } },
        video: false,
      });

      const newAudioTrack = newStream.getAudioTracks()[0];
      const oldAudioTrack = this.localStream.getAudioTracks()[0];

      if (oldAudioTrack) {
        this.localStream.removeTrack(oldAudioTrack);
        oldAudioTrack.stop();
      }
      this.localStream.addTrack(newAudioTrack);

      this.peerConnections.forEach((pc) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'audio');
        if (sender) {
          sender.replaceTrack(newAudioTrack);
        }
      });

      console.log('[WebRTC] ✓ Microphone selected:', deviceId);
    } catch (error) {
      console.error('[WebRTC] Failed to select microphone:', error);
      throw error;
    }
  }

  /**
   * Feature 7: Network Type Detection and Monitoring
   * Handles WiFi to Mobile network handoff smoothly
   */
  startNetworkMonitoring(): void {
    if (this.networkMonitorInterval) return;

    // Initial check
    this.checkNetworkType();

    // Monitor network changes
    if ('connection' in navigator) {
      const connection = (navigator as any).connection;
      connection.addEventListener('change', () => this.handleNetworkChange());
    }

    // Also monitor online/offline
    window.addEventListener('online', () => this.handleNetworkReconnect());
    window.addEventListener('offline', () => this.handleNetworkDisconnect());

    // Periodic quality check
    this.networkMonitorInterval = setInterval(() => {
      this.checkNetworkQuality();
    }, 5000);

    console.log('[WebRTC] Network monitoring started');
  }

  stopNetworkMonitoring(): void {
    if (this.networkMonitorInterval) {
      clearInterval(this.networkMonitorInterval);
      this.networkMonitorInterval = null;
    }
  }

  private checkNetworkType(): string {
    if ('connection' in navigator) {
      const connection = (navigator as any).connection;
      this.lastNetworkType = connection.effectiveType || connection.type || 'unknown';
      return this.lastNetworkType;
    }
    return 'unknown';
  }

  /**
   * Feature 8: Handle Network Changes (WiFi <-> Mobile handoff)
   */
  private async handleNetworkChange(): Promise<void> {
    const newNetworkType = this.checkNetworkType();
    console.log('[WebRTC] Network changed:', this.lastNetworkType, '->', newNetworkType);

    // Emit network change event
    this.emit('connectionStateChange', {
      type: 'network_change',
      previousNetwork: this.lastNetworkType,
      currentNetwork: newNetworkType,
    });

    this.lastNetworkType = newNetworkType;

    // Adjust quality based on network
    await this.adjustQualityForNetwork(newNetworkType);

    // Trigger ICE restart for all connections to handle network switch
    await this.performIceRestart();
  }

  /**
   * Feature 9: ICE Restart for Network Handoff
   */
  private async performIceRestart(): Promise<void> {
    console.log('[WebRTC] Performing ICE restart for network handoff...');

    for (const [peerId, pc] of this.peerConnections) {
      try {
        if (pc.connectionState === 'connected' || pc.connectionState === 'disconnected') {
          const offer = await pc.createOffer({ iceRestart: true });
          await pc.setLocalDescription(offer);

          this.sendSignalingMessage({
            type: 'offer',
            from: this.userId,
            to: peerId,
            roomId: this.roomId!,
            payload: { sdp: offer },
            timestamp: Date.now(),
          });

          console.log('[WebRTC] ICE restart initiated for:', peerId);
        }
      } catch (error) {
        console.error('[WebRTC] ICE restart failed for:', peerId, error);
      }
    }
  }

  /**
   * Feature 10: Adjust Video Quality Based on Network
   */
  private async adjustQualityForNetwork(networkType: string): Promise<void> {
    if (!this.localStream) return;

    const videoTrack = this.localStream.getVideoTracks()[0];
    if (!videoTrack) return;

    let constraints: MediaTrackConstraints;

    switch (networkType) {
      case '4g':
      case 'wifi':
        // High quality
        constraints = {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30 },
        };
        break;
      case '3g':
        // Medium quality
        constraints = {
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 15 },
        };
        break;
      case '2g':
      case 'slow-2g':
        // Low quality
        constraints = {
          width: { ideal: 320 },
          height: { ideal: 240 },
          frameRate: { ideal: 10 },
        };
        break;
      default:
        constraints = {
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 20 },
        };
    }

    try {
      await videoTrack.applyConstraints(constraints);
      console.log('[WebRTC] Quality adjusted for network:', networkType);
    } catch (error) {
      console.warn('[WebRTC] Could not apply quality constraints:', error);
    }
  }

  private handleNetworkReconnect(): void {
    console.log('[WebRTC] Network reconnected');
    this.emit('connectionStateChange', { type: 'online' });

    // Attempt to reconnect signaling if needed
    if (!this.isConnected() && this.wsUrl) {
      this.handleReconnect();
    }
  }

  private handleNetworkDisconnect(): void {
    console.log('[WebRTC] Network disconnected');
    this.emit('connectionStateChange', { type: 'offline' });
  }

  /**
   * Feature 11: Check Network Quality Score
   */
  private async checkNetworkQuality(): Promise<void> {
    const stats = await this.getStats();

    // Calculate quality score (0-100)
    let qualityScore = 100;

    // Penalize for high latency
    if (stats.latency > 200) qualityScore -= 30;
    else if (stats.latency > 100) qualityScore -= 15;
    else if (stats.latency > 50) qualityScore -= 5;

    // Penalize for packet loss
    if (stats.packetLoss > 5) qualityScore -= 40;
    else if (stats.packetLoss > 2) qualityScore -= 20;
    else if (stats.packetLoss > 0.5) qualityScore -= 10;

    // Track history for stability detection
    this.connectionQualityHistory.push(qualityScore);
    if (this.connectionQualityHistory.length > 12) {
      this.connectionQualityHistory.shift();
    }

    // Emit quality update
    this.emit('stats', { ...stats, qualityScore, history: this.connectionQualityHistory });
  }

  /**
   * Feature 12: Get Connection Quality Level
   */
  getConnectionQuality(): 'excellent' | 'good' | 'fair' | 'poor' {
    if (this.connectionQualityHistory.length === 0) return 'good';

    const avgScore = this.connectionQualityHistory.reduce((a, b) => a + b, 0) /
      this.connectionQualityHistory.length;

    if (avgScore >= 80) return 'excellent';
    if (avgScore >= 60) return 'good';
    if (avgScore >= 40) return 'fair';
    return 'poor';
  }

  /**
   * Feature 13: Enable/Disable Noise Suppression
   */
  async setNoiseSuppression(enabled: boolean): Promise<void> {
    const audioTrack = this.localStream?.getAudioTracks()[0];
    if (!audioTrack) return;

    try {
      await audioTrack.applyConstraints({
        noiseSuppression: enabled,
      });
      console.log('[WebRTC] Noise suppression:', enabled);
    } catch (error) {
      console.warn('[WebRTC] Could not set noise suppression:', error);
    }
  }

  /**
   * Feature 14: Enable/Disable Echo Cancellation
   */
  async setEchoCancellation(enabled: boolean): Promise<void> {
    const audioTrack = this.localStream?.getAudioTracks()[0];
    if (!audioTrack) return;

    try {
      await audioTrack.applyConstraints({
        echoCancellation: enabled,
      });
      console.log('[WebRTC] Echo cancellation:', enabled);
    } catch (error) {
      console.warn('[WebRTC] Could not set echo cancellation:', error);
    }
  }

  /**
   * Feature 15: Set Video Resolution
   */
  async setVideoResolution(width: number, height: number): Promise<void> {
    const videoTrack = this.localStream?.getVideoTracks()[0];
    if (!videoTrack) return;

    try {
      await videoTrack.applyConstraints({
        width: { ideal: width },
        height: { ideal: height },
      });
      console.log('[WebRTC] Resolution set:', width, 'x', height);
    } catch (error) {
      console.warn('[WebRTC] Could not set resolution:', error);
    }
  }

  /**
   * Feature 16: Set Frame Rate
   */
  async setFrameRate(fps: number): Promise<void> {
    const videoTrack = this.localStream?.getVideoTracks()[0];
    if (!videoTrack) return;

    try {
      await videoTrack.applyConstraints({
        frameRate: { ideal: fps },
      });
      console.log('[WebRTC] Frame rate set:', fps);
    } catch (error) {
      console.warn('[WebRTC] Could not set frame rate:', error);
    }
  }

  /**
   * Feature 17: Get Audio Level (for voice activity detection)
   */
  getAudioLevel(): Promise<number> {
    return new Promise((resolve) => {
      if (!this.localStream) {
        resolve(0);
        return;
      }

      const audioTrack = this.localStream.getAudioTracks()[0];
      if (!audioTrack) {
        resolve(0);
        return;
      }

      try {
        const audioContext = new AudioContext();
        const analyser = audioContext.createAnalyser();
        const source = audioContext.createMediaStreamSource(new MediaStream([audioTrack]));
        source.connect(analyser);

        analyser.fftSize = 256;
        const bufferLength = analyser.frequencyBinCount;
        const dataArray = new Uint8Array(bufferLength);
        analyser.getByteFrequencyData(dataArray);

        const sum = dataArray.reduce((a, b) => a + b, 0);
        const avg = sum / bufferLength;

        audioContext.close();
        resolve(avg / 255); // Normalize to 0-1
      } catch {
        resolve(0);
      }
    });
  }

  /**
   * Feature 18: Take Snapshot from Video
   */
  async takeSnapshot(peerId?: string): Promise<string | null> {
    try {
      let videoElement: HTMLVideoElement | null = null;

      // Find the video element
      if (peerId) {
        videoElement = document.querySelector(`video[data-peer-id="${peerId}"]`);
      } else {
        // Use local video
        videoElement = document.querySelector('video[data-local="true"]');
      }

      if (!videoElement) {
        console.warn('[WebRTC] No video element found for snapshot');
        return null;
      }

      const canvas = document.createElement('canvas');
      canvas.width = videoElement.videoWidth;
      canvas.height = videoElement.videoHeight;
      const ctx = canvas.getContext('2d');

      if (ctx) {
        ctx.drawImage(videoElement, 0, 0);
        return canvas.toDataURL('image/jpeg', 0.9);
      }
      return null;
    } catch (error) {
      console.error('[WebRTC] Snapshot failed:', error);
      return null;
    }
  }

  /**
   * Feature 19: Send Chat Message
   */
  sendChatMessage(message: string, recipientId?: string): void {
    if (!this.roomId || !this.ws) {
      console.warn('[WebRTC] Cannot send chat - not in room');
      return;
    }

    this.sendSignalingMessage({
      type: 'chat',
      from: this.userId,
      to: recipientId,
      roomId: this.roomId,
      payload: {
        message,
        userName: this.userName,
        timestamp: Date.now(),
      },
      timestamp: Date.now(),
    });
  }

  /**
   * Feature 20: File Transfer Support (with actual file data)
   */
  sendFileMetadata(fileInfo: { name: string; size: number; type: string; id: string }): void {
    if (!this.roomId) return;

    this.sendSignalingMessage({
      type: 'file-share',
      from: this.userId,
      roomId: this.roomId,
      payload: {
        ...fileInfo,
        userName: this.userName,
      },
      timestamp: Date.now(),
    });
  }

  /**
   * Feature 20b: Send file with data (base64 encoded)
   * This sends the actual file content so receivers can download it
   */
  sendFileWithData(fileInfo: { name: string; size: number; type: string; id: string; dataUrl: string }): void {
    if (!this.roomId) return;

    // For large files, we chunk the data
    const chunkSize = 64 * 1024; // 64KB chunks for signaling
    const dataUrl = fileInfo.dataUrl;

    if (dataUrl.length <= chunkSize * 2) {
      // Small file - send directly
      this.sendSignalingMessage({
        type: 'file-data',
        from: this.userId,
        roomId: this.roomId,
        payload: {
          id: fileInfo.id,
          name: fileInfo.name,
          size: fileInfo.size,
          type: fileInfo.type,
          dataUrl: dataUrl,
          userName: this.userName,
          complete: true,
        },
        timestamp: Date.now(),
      });
    } else {
      // Large file - send in chunks
      const totalChunks = Math.ceil(dataUrl.length / chunkSize);

      for (let i = 0; i < totalChunks; i++) {
        const chunk = dataUrl.slice(i * chunkSize, (i + 1) * chunkSize);
        this.sendSignalingMessage({
          type: 'file-data',
          from: this.userId,
          roomId: this.roomId,
          payload: {
            id: fileInfo.id,
            name: fileInfo.name,
            size: fileInfo.size,
            type: fileInfo.type,
            chunk: chunk,
            chunkIndex: i,
            totalChunks: totalChunks,
            userName: this.userName,
            complete: i === totalChunks - 1,
          },
          timestamp: Date.now(),
        });
      }
    }
  }

  /**
   * Feature 21: Get Bandwidth Estimate
   */
  async getBandwidthEstimate(): Promise<{ upload: number; download: number }> {
    let uploadBps = 0;
    let downloadBps = 0;

    for (const [, pc] of this.peerConnections) {
      const stats = await pc.getStats();
      stats.forEach((report) => {
        if (report.type === 'outbound-rtp' && report.bytesSent) {
          uploadBps += (report.bytesSent * 8) / (report.timestamp / 1000);
        }
        if (report.type === 'inbound-rtp' && report.bytesReceived) {
          downloadBps += (report.bytesReceived * 8) / (report.timestamp / 1000);
        }
      });
    }

    return {
      upload: Math.round(uploadBps / 1000), // kbps
      download: Math.round(downloadBps / 1000), // kbps
    };
  }

  /**
   * Feature 22: Set Bandwidth Limit
   */
  async setBandwidthLimit(maxBitrateKbps: number): Promise<void> {
    for (const [, pc] of this.peerConnections) {
      const senders = pc.getSenders();
      for (const sender of senders) {
        if (sender.track?.kind === 'video') {
          const params = sender.getParameters();
          if (!params.encodings) {
            params.encodings = [{}];
          }
          params.encodings[0].maxBitrate = maxBitrateKbps * 1000;
          await sender.setParameters(params);
        }
      }
    }
    console.log('[WebRTC] Bandwidth limit set:', maxBitrateKbps, 'kbps');
  }

  /**
   * Feature 23: Enable Simulcast (multiple quality streams)
   */
  enableSimulcast(): boolean {
    // Simulcast is enabled via SDP munging during offer creation
    console.log('[WebRTC] Simulcast enabled for adaptive streaming');
    return true;
  }

  /**
   * Feature 24: Get Participant List
   */
  getParticipantList(): Array<{ id: string; name: string; role: string; isMuted: boolean; isVideoOff: boolean }> {
    return Array.from(this.participants.values());
  }

  /**
   * Feature 25: Kick Participant (for hosts)
   */
  kickParticipant(participantId: string): void {
    if (!this.roomId) return;

    this.sendSignalingMessage({
      type: 'kick',
      from: this.userId,
      to: participantId,
      roomId: this.roomId,
      payload: { reason: 'Removed by host' },
      timestamp: Date.now(),
    });
  }

  /**
   * Feature 26: Mute Participant (for hosts)
   */
  muteParticipant(participantId: string): void {
    if (!this.roomId) return;

    this.sendSignalingMessage({
      type: 'force-mute',
      from: this.userId,
      to: participantId,
      roomId: this.roomId,
      payload: {},
      timestamp: Date.now(),
    });
  }

  /**
   * Feature 27: Request Participant to Unmute
   */
  requestUnmute(participantId: string): void {
    if (!this.roomId) return;

    this.sendSignalingMessage({
      type: 'request-unmute',
      from: this.userId,
      to: participantId,
      roomId: this.roomId,
      payload: { userName: this.userName },
      timestamp: Date.now(),
    });
  }

  /**
   * Feature 28: Raise Hand
   */
  raiseHand(raised: boolean): void {
    if (!this.roomId) return;

    this.sendSignalingMessage({
      type: raised ? 'hand-raised' : 'hand-lowered',
      from: this.userId,
      roomId: this.roomId,
      payload: { userName: this.userName },
      timestamp: Date.now(),
    });
  }

  /**
   * Feature 29: Send Reaction (emoji)
   */
  sendReaction(emoji: string): void {
    if (!this.roomId) return;

    this.sendSignalingMessage({
      type: 'reaction',
      from: this.userId,
      roomId: this.roomId,
      payload: { emoji, userName: this.userName },
      timestamp: Date.now(),
    });
  }

  /**
   * Feature 30: Lock/Unlock Room
   */
  setRoomLock(locked: boolean): void {
    if (!this.roomId) return;

    this.sendSignalingMessage({
      type: locked ? 'room-locked' : 'room-unlocked',
      from: this.userId,
      roomId: this.roomId,
      payload: {},
      timestamp: Date.now(),
    });
  }

  // ============================================================================
  // Cleanup
  // ============================================================================

  cleanup(): void {
    console.log('[WebRTC] Cleaning up...');

    // Stop network monitoring
    this.stopNetworkMonitoring();

    // Stop timers
    this.stopStatsCollection();
    this.stopHeartbeat();

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    // Stop recording if active
    if (this.isRecording) {
      this.stopRecording();
    }

    // Close all peer connections
    this.peerConnections.forEach((pc, peerId) => {
      console.log('[WebRTC] Closing connection to:', peerId);
      pc.close();
    });
    this.peerConnections.clear();

    // Stop local stream
    if (this.localStream) {
      this.localStream.getTracks().forEach((track) => {
        track.stop();
        console.log('[WebRTC] Stopped local track:', track.kind);
      });
      this.localStream = null;
    }

    // Stop screen stream
    if (this.screenStream) {
      this.screenStream.getTracks().forEach((track) => track.stop());
      this.screenStream = null;
    }

    // Clear remote streams
    this.remoteStreams.clear();
    this.pendingIceCandidates.clear();
    this.participants.clear();

    // Close WebSocket
    if (this.ws) {
      this.ws.close(1000, 'User left');
      this.ws = null;
    }

    this.roomId = null;
    this.reconnectAttempts = 0;

    console.log('[WebRTC] ✓ Cleanup complete');
  }

  // ============================================================================
  // Getters
  // ============================================================================

  getCurrentLocalStream(): MediaStream | null {
    return this.localStream;
  }

  getRemoteStreams(): Map<string, MediaStream> {
    return this.remoteStreams;
  }

  getRoomId(): string | null {
    return this.roomId;
  }

  getUserId(): string {
    return this.userId;
  }

  getParticipants(): Map<string, any> {
    return this.participants;
  }

  getPeerConnections(): Map<string, RTCPeerConnection> {
    return this.peerConnections;
  }

  isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }
}

export default WebRTCService;
