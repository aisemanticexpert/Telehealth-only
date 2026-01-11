'use client';

/**
 * Telehealth Video Consultation Page - Production Ready
 * ======================================================
 *
 * Microsoft Teams-style video calling with:
 * - Multi-participant calls (3+ doctors + patient)
 * - Dynamic grid layout (adapts to participant count)
 * - Call recording with download
 * - Screen sharing with banner notification
 * - File sharing during calls
 * - In-call chat
 * - Connection quality monitoring
 * - Pin/spotlight participants
 * - HIPAA-compliant design
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Monitor,
  MonitorOff,
  MessageSquare,
  Users,
  Settings,
  Maximize2,
  Minimize2,
  SignalHigh,
  SignalLow,
  SignalMedium,
  Clock,
  User,
  Shield,
  CheckCircle,
  Loader2,
  Copy,
  RefreshCw,
  Grid,
  AlertCircle,
  Circle,
  Download,
  Send,
  X,
  Camera,
  Pin,
  PinOff,
  Upload,
  FileText,
  Image as ImageIcon,
  File,
  MoreVertical,
  Hand,
  Smile,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils/cn';
import { useAuthStore } from '@/store/authStore';
import { useWebRTC } from '@/lib/webrtc';
import { CallStatus } from '@/lib/webrtc/types';

// Types
type ViewMode = 'gallery' | 'speaker' | 'sidebar';

// Shared file type
interface SharedFile {
  id: string;
  name: string;
  size: number;
  type: string;
  url: string;
  sharedBy: string;
  sharedAt: Date;
  progress?: number;
  downloadable?: boolean;
}

// Wave/Reaction notification type
interface ReactionNotification {
  id: string;
  from: string;
  userName: string;
  emoji: string;
  timestamp: number;
}

// Recording participant info
interface RecordingParticipant {
  id: string;
  name: string;
}

// Check if we're in a secure context (required for WebRTC)
const isSecureContext = (): boolean => {
  if (typeof window === 'undefined') return true;

  // localhost is always secure
  if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
    return true;
  }

  // HTTPS is secure
  if (window.location.protocol === 'https:') {
    return true;
  }

  // Check the browser's isSecureContext property
  if (window.isSecureContext !== undefined) {
    return window.isSecureContext;
  }

  // For local network IPs, Chrome may still allow if configured
  // Check if mediaDevices API is available as a proxy
  return typeof navigator !== 'undefined' &&
         navigator.mediaDevices !== undefined &&
         navigator.mediaDevices.getUserMedia !== undefined;
};

export default function TelehealthPage() {
  const { user } = useAuthStore();
  const [secureContextWarning, setSecureContextWarning] = useState<string | null>(null);

  // Check secure context on mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const hostname = window.location.hostname;
      const protocol = window.location.protocol;

      // Check if we're on a non-localhost HTTP connection
      if (protocol === 'http:' && hostname !== 'localhost' && hostname !== '127.0.0.1') {
        // Test if getUserMedia is actually available
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          // Simplified message - direct user to HTTPS
          const httpsUrl = `https://${hostname}${window.location.port ? ':443' : ''}/telehealth`;
          setSecureContextWarning(
            `WebRTC requires a secure HTTPS connection for camera/microphone access.\n\n` +
            `You're currently on: ${protocol}//${hostname}\n\n` +
            `Solution: Access via HTTPS:\n` +
            `   ${httpsUrl}\n\n` +
            `If HTTPS is not set up, run the setup script:\n` +
            `   cd swarmcare-ui && ./scripts/setup-https.sh\n` +
            `   docker-compose -f docker-compose.https.yml up -d`
          );
        }
      }
    }
  }, []);

  // Generate stable user ID
  const [stableUserId] = useState(() => user?.id || `user-${Math.random().toString(36).substring(2, 8)}`);
  const userName = user?.name || 'Guest User';

  // Role selection state - allows users to select their role before joining
  const [selectedRole, setSelectedRole] = useState<'patient' | 'doctor' | 'nurse' | 'specialist'>(
    (user?.role as 'patient' | 'doctor' | 'nurse' | 'specialist') || 'patient'
  );
  const userRole = selectedRole;

  // Use WebRTC hook
  const {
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
    chatMessages: webrtcChatMessages,
    recordedBlob,
    recordingFileExtension,
    signalingConnected,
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
    sendReaction,
    sendFileWithData,
    raiseHand: webrtcRaiseHand,
    localVideoRef,
  } = useWebRTC({
    userId: stableUserId,
    userName,
    userRole,
  });

  // Call state
  const [roomId, setRoomId] = useState('');
  const [callDuration, setCallDuration] = useState(0);
  const [displayStatus, setDisplayStatus] = useState<CallStatus>('idle');

  // UI state
  const [viewMode, setViewMode] = useState<ViewMode>('gallery');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [showParticipants, setShowParticipants] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showFiles, setShowFiles] = useState(false);
  const [newMessage, setNewMessage] = useState('');
  const [connectionQuality, setConnectionQuality] = useState<'excellent' | 'good' | 'fair' | 'poor'>('excellent');
  const [copied, setCopied] = useState(false);
  const [selectedVideoDevice, setSelectedVideoDevice] = useState<string>('');
  const [selectedAudioDevice, setSelectedAudioDevice] = useState<string>('');
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [pinnedParticipant, setPinnedParticipant] = useState<string | null>(null);
  const [sharedFiles, setSharedFiles] = useState<SharedFile[]>([]);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [speakingParticipants, setSpeakingParticipants] = useState<Set<string>>(new Set());
  const [isMobile, setIsMobile] = useState(false);
  const [isPortrait, setIsPortrait] = useState(false);
  const [localPipMinimized, setLocalPipMinimized] = useState(false);

  // Wave/Reaction notifications
  const [reactionNotifications, setReactionNotifications] = useState<ReactionNotification[]>([]);

  // Track who is recording (for showing recording indicator to all)
  const [recordingParticipants, setRecordingParticipants] = useState<RecordingParticipant[]>([]);

  // Track if anyone in the call is recording (including self)
  const anyoneIsRecording = isRecording || recordingParticipants.length > 0;

  // Detect mobile and orientation
  useEffect(() => {
    const checkDevice = () => {
      const mobile = window.innerWidth <= 768 ||
        /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
      const portrait = window.innerHeight > window.innerWidth;
      setIsMobile(mobile);
      setIsPortrait(portrait);
    };

    checkDevice();
    window.addEventListener('resize', checkDevice);
    window.addEventListener('orientationchange', checkDevice);

    return () => {
      window.removeEventListener('resize', checkDevice);
      window.removeEventListener('orientationchange', checkDevice);
    };
  }, []);

  // Refs
  const remoteVideoRefs = useRef<Map<string, HTMLVideoElement>>(new Map());
  const callTimerRef = useRef<NodeJS.Timeout | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioAnalyzersRef = useRef<Map<string, AnalyserNode>>(new Map());

  // Update display status based on WebRTC call status
  useEffect(() => {
    setDisplayStatus(callStatus);

    // Start call timer when connected
    if (callStatus === 'connected' && !callTimerRef.current) {
      callTimerRef.current = setInterval(() => {
        setCallDuration((prev) => prev + 1);
      }, 1000);
    }

    // Stop timer when call ends
    if (callStatus === 'ended' || callStatus === 'failed' || callStatus === 'idle') {
      if (callTimerRef.current) {
        clearInterval(callTimerRef.current);
        callTimerRef.current = null;
      }
    }
  }, [callStatus]);

  // Attach remote streams to video elements and ensure they play
  useEffect(() => {
    console.log('[Telehealth] remoteStreams updated, count:', remoteStreams.size);
    remoteStreams.forEach((stream, peerId) => {
      console.log('[Telehealth] Processing stream for:', peerId, 'tracks:', stream.getTracks().length);
      const videoEl = remoteVideoRefs.current.get(peerId);
      if (videoEl && videoEl.srcObject !== stream) {
        console.log('[Telehealth] Attaching stream to video element for:', peerId);
        videoEl.srcObject = stream;
        // Explicitly play the video
        videoEl.play().catch((err) => {
          console.warn('[Telehealth] Could not auto-play remote video:', peerId, err.message);
        });
      }
    });
  }, [remoteStreams]);

  // Keep local video element synced with local stream
  // This is needed because the video element changes when remoteStreams.size changes
  useEffect(() => {
    if (localStream && localVideoRef.current) {
      console.log('[Telehealth] Syncing local video element with stream');
      if (localVideoRef.current.srcObject !== localStream) {
        localVideoRef.current.srcObject = localStream;
        localVideoRef.current.play().catch((err) => {
          console.warn('[Telehealth] Could not auto-play local video:', err.message);
        });
      }
    }
  }, [localStream, localVideoRef, remoteStreams.size]);

  // Update connection quality based on stats
  useEffect(() => {
    if (callStats) {
      const { latency, packetLoss } = callStats;
      if (latency < 50 && packetLoss < 1) {
        setConnectionQuality('excellent');
      } else if (latency < 100 && packetLoss < 3) {
        setConnectionQuality('good');
      } else if (latency < 200 && packetLoss < 5) {
        setConnectionQuality('fair');
      } else {
        setConnectionQuality('poor');
      }
    }
  }, [callStats]);

  // Enumerate available devices (only in secure contexts)
  useEffect(() => {
    // Check if mediaDevices API is available (requires secure context)
    if (typeof navigator === 'undefined' || !navigator.mediaDevices) {
      console.warn('[Telehealth] mediaDevices API not available - requires HTTPS or localhost');
      return;
    }

    const getDevices = async () => {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        setVideoDevices(devices.filter(d => d.kind === 'videoinput'));
        setAudioDevices(devices.filter(d => d.kind === 'audioinput'));
      } catch (err) {
        console.error('Failed to enumerate devices:', err);
      }
    };
    getDevices();

    // Re-enumerate when devices change
    navigator.mediaDevices.addEventListener('devicechange', getDevices);
    return () => {
      navigator.mediaDevices.removeEventListener('devicechange', getDevices);
    };
  }, []);

  // Auto-scroll chat to bottom when new messages arrive
  useEffect(() => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
    }
  }, [webrtcChatMessages]);

  // Handle joining a call
  const handleJoinCall = async () => {
    if (!roomId.trim()) {
      alert('Please enter a room ID');
      return;
    }
    await startCall(roomId);
  };

  // Handle ending a call
  const handleEndCall = () => {
    endCall();
    setCallDuration(0);
  };

  // Handle screen share toggle
  const handleToggleScreenShare = async () => {
    if (isScreenSharing) {
      stopScreenShare();
    } else {
      await startScreenShare();
    }
  };

  // Handle recording toggle - also saves to server when stopped
  const handleToggleRecording = async () => {
    if (isRecording) {
      stopRecording();
      // Give time for the recording to be processed, then save to server
      setTimeout(async () => {
        if (recordedBlob) {
          try {
            const ext = recordingFileExtension || 'mp4';
            const formData = new FormData();
            formData.append('file', recordedBlob, `recording-${roomId}-${Date.now()}.${ext}`);
            formData.append('room_id', roomId);
            formData.append('user_id', stableUserId);
            formData.append('user_name', userName);
            formData.append('duration', String(callDuration));
            formData.append('file_extension', ext);

            console.log(`[Telehealth] Uploading recording to server (format: ${ext})...`);
            const response = await fetch('/api/telehealth/recordings/upload', {
              method: 'POST',
              body: formData,
            });

            if (response.ok) {
              const result = await response.json();
              console.log('[Telehealth] Recording saved successfully:', result.filename, 'format:', result.format);
              // Optionally show a toast notification here
            } else {
              console.error('[Telehealth] Failed to save recording:', await response.text());
            }
          } catch (error) {
            console.error('[Telehealth] Error saving recording:', error);
          }
        }
      }, 1000);
    } else {
      startRecording();
    }
  };

  // Toggle fullscreen
  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen();
      setIsFullscreen(true);
    } else {
      document.exitFullscreen();
      setIsFullscreen(false);
    }
  };

  // Send chat message via WebRTC
  const handleSendMessage = useCallback(() => {
    if (!newMessage.trim()) return;
    sendChatMessage(newMessage.trim());
    setNewMessage('');
  }, [newMessage, sendChatMessage]);

  // Format duration
  const formatDuration = (seconds: number) => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;

    if (hrs > 0) {
      return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Generate simple 4-digit room code for easy sharing
  const generateRoomId = () => {
    const code = Math.floor(1000 + Math.random() * 9000).toString();
    setRoomId(code);
  };

  // Copy room link
  const copyRoomLink = async () => {
    const link = `${window.location.origin}/telehealth?room=${roomId}`;
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Handle file sharing - now sends to all participants
  const handleFileSelect = useCallback((files: FileList | null) => {
    if (!files || files.length === 0) return;

    Array.from(files).forEach((file) => {
      const fileId = `file-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;

      const newFile: SharedFile = {
        id: fileId,
        name: file.name,
        size: file.size,
        type: file.type,
        url: URL.createObjectURL(file),
        sharedBy: userName,
        sharedAt: new Date(),
        progress: 0,
        downloadable: true,
      };

      setSharedFiles((prev) => [...prev, newFile]);

      // Read file as data URL and send to other participants
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = reader.result as string;

        // Send file to all participants via WebRTC
        sendFileWithData({
          id: fileId,
          name: file.name,
          size: file.size,
          type: file.type,
          dataUrl,
        });

        // Mark upload complete
        setSharedFiles((prev) =>
          prev.map((f) => f.id === fileId ? { ...f, progress: 100, downloadable: true } : f)
        );
      };

      // Simulate progress while reading
      let progress = 0;
      const progressInterval = setInterval(() => {
        progress += Math.random() * 20;
        if (progress >= 90) {
          progress = 90;
          clearInterval(progressInterval);
        }
        setSharedFiles((prev) =>
          prev.map((f) => f.id === fileId ? { ...f, progress } : f)
        );
      }, 100);

      reader.readAsDataURL(file);
    });
  }, [userName, sendFileWithData]);

  // Handle file drop
  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
    handleFileSelect(e.dataTransfer.files);
  }, [handleFileSelect]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
  }, []);

  // Toggle pin participant
  const togglePinParticipant = useCallback((participantId: string) => {
    setPinnedParticipant((prev) => prev === participantId ? null : participantId);
  }, []);

  // Toggle hand raise - sends signal to all participants
  const toggleHandRaise = useCallback(() => {
    const newState = !handRaised;
    setHandRaised(newState);
    webrtcRaiseHand(newState);
  }, [handRaised, webrtcRaiseHand]);

  // Send wave/reaction to other participants
  const sendWave = useCallback(() => {
    sendReaction('👋');
    // Show locally too
    setReactionNotifications((prev) => [
      ...prev,
      {
        id: `reaction-${Date.now()}`,
        from: stableUserId,
        userName: userName,
        emoji: '👋',
        timestamp: Date.now(),
      },
    ]);
    // Auto-remove after 3 seconds
    setTimeout(() => {
      setReactionNotifications((prev) => prev.filter((r) => r.timestamp > Date.now() - 3000));
    }, 3000);
  }, [sendReaction, stableUserId, userName]);

  // Format file size
  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  // Get file icon based on type
  const getFileIcon = (type: string) => {
    if (type.startsWith('image/')) return ImageIcon;
    if (type.includes('pdf') || type.includes('document')) return FileText;
    return File;
  };

  // Connection quality icon
  const ConnectionQualityIcon = () => {
    switch (connectionQuality) {
      case 'excellent':
        return <SignalHigh className="h-4 w-4 text-green-500" />;
      case 'good':
        return <SignalMedium className="h-4 w-4 text-green-500" />;
      case 'fair':
        return <SignalMedium className="h-4 w-4 text-yellow-500" />;
      case 'poor':
        return <SignalLow className="h-4 w-4 text-red-500" />;
    }
  };

  // Get participants as array
  const participantsList = Array.from(participants.values());

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (callTimerRef.current) {
        clearInterval(callTimerRef.current);
      }
    };
  }, []);

  // Check URL for room parameter
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const room = urlParams.get('room');
    if (room) {
      setRoomId(room);
    }
  }, []);

  // Listen for file data received from other participants
  useEffect(() => {
    const handleFileDataReceived = (event: CustomEvent) => {
      const { id, name, size, type, dataUrl, sharedBy } = event.detail;
      console.log('[Telehealth] File data received:', name, 'from:', sharedBy);

      // Add file to shared files list with downloadable data
      setSharedFiles((prev) => {
        // Check if file already exists
        if (prev.some((f) => f.id === id)) {
          return prev.map((f) =>
            f.id === id ? { ...f, url: dataUrl, downloadable: true, progress: 100 } : f
          );
        }
        return [
          ...prev,
          {
            id,
            name,
            size,
            type,
            url: dataUrl,
            sharedBy,
            sharedAt: new Date(),
            progress: 100,
            downloadable: true,
          },
        ];
      });
    };

    window.addEventListener('webrtc-file-data-received', handleFileDataReceived as EventListener);
    return () => {
      window.removeEventListener('webrtc-file-data-received', handleFileDataReceived as EventListener);
    };
  }, []);

  // Track recording state from other participants
  useEffect(() => {
    // Update recording participants list when participant data changes
    const recordingPeople: RecordingParticipant[] = [];
    participants.forEach((p) => {
      if (p.isRecording) {
        recordingPeople.push({ id: p.id, name: p.name });
      }
    });
    setRecordingParticipants(recordingPeople);
  }, [participants]);

  // Listen for recording sync events (when other participants start/stop recording)
  useEffect(() => {
    const handleRecordingSync = (event: CustomEvent) => {
      const { from, recording, userName: recorderName } = event.detail;
      console.log('[Telehealth] Recording sync event:', recorderName, recording ? 'started' : 'stopped');

      // Update recording participants directly (in case participants state doesn't update fast enough)
      if (recording) {
        setRecordingParticipants((prev) => {
          if (prev.some((p) => p.id === from)) return prev;
          return [...prev, { id: from, name: recorderName }];
        });
      } else {
        setRecordingParticipants((prev) => prev.filter((p) => p.id !== from));
      }
    };

    window.addEventListener('webrtc-recording-sync', handleRecordingSync as EventListener);
    return () => {
      window.removeEventListener('webrtc-recording-sync', handleRecordingSync as EventListener);
    };
  }, []);

  // Listen for reaction/wave notifications from other participants
  useEffect(() => {
    const handleReactionReceived = (event: CustomEvent) => {
      const { from, emoji, userName: senderName, timestamp } = event.detail;
      console.log('[Telehealth] Reaction received:', emoji, 'from:', senderName);

      // Add to notifications (skip if from self)
      if (from !== stableUserId) {
        setReactionNotifications((prev) => [
          ...prev,
          {
            id: `reaction-${timestamp}-${from}`,
            from,
            userName: senderName,
            emoji,
            timestamp,
          },
        ]);

        // Auto-remove after 3 seconds
        setTimeout(() => {
          setReactionNotifications((prev) =>
            prev.filter((r) => r.timestamp > Date.now() - 3000)
          );
        }, 3000);
      }
    };

    window.addEventListener('webrtc-reaction-received', handleReactionReceived as EventListener);
    return () => {
      window.removeEventListener('webrtc-reaction-received', handleReactionReceived as EventListener);
    };
  }, [stableUserId]);

  // Idle / Setup View
  if (displayStatus === 'idle' || displayStatus === 'ended') {
    return (
      <div className="min-h-screen p-3 sm:p-4 md:p-6 bg-gradient-mesh">
        <div className="max-w-4xl mx-auto">
          {/* Header */}
          <div className="text-center mb-6 sm:mb-8">
            <div className="inline-flex items-center justify-center w-12 h-12 sm:w-16 sm:h-16 rounded-xl sm:rounded-2xl bg-gradient-to-br from-primary to-teal-500 shadow-lg shadow-primary/25 mb-3 sm:mb-4">
              <Video className="h-6 w-6 sm:h-8 sm:w-8 text-white" />
            </div>
            <h1 className="text-xl sm:text-2xl md:text-3xl font-bold mb-2">Telehealth Video Consultation</h1>
            <p className="text-sm sm:text-base text-muted-foreground">
              Secure, HIPAA-compliant video calls with your healthcare team
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1 hidden sm:block">
              Multiple doctors can join to discuss patient care
            </p>
          </div>

          {/* Secure Context Warning */}
          {secureContextWarning && (
            <div className="mb-6 p-4 bg-yellow-50 dark:bg-yellow-900/20 rounded-xl border border-yellow-200 dark:border-yellow-800">
              <div className="flex items-center gap-2 text-yellow-600 dark:text-yellow-400">
                <AlertCircle className="h-5 w-5" />
                <span className="font-medium">Secure Connection Required</span>
              </div>
              <p className="mt-2 text-sm text-yellow-700 dark:text-yellow-300 whitespace-pre-line font-mono text-xs">
                {secureContextWarning}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button
                  variant="default"
                  size="sm"
                  className="bg-yellow-600 hover:bg-yellow-700 text-white"
                  onClick={() => {
                    const httpsUrl = `https://${window.location.hostname}${window.location.pathname}`;
                    window.location.href = httpsUrl;
                  }}
                >
                  Switch to HTTPS
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="text-yellow-700 border-yellow-300 hover:bg-yellow-100 dark:text-yellow-300 dark:border-yellow-700 dark:hover:bg-yellow-900"
                  onClick={() => window.location.href = `http://localhost:3000${window.location.pathname}`}
                >
                  Open via localhost
                </Button>
              </div>
            </div>
          )}

          {/* Error display */}
          {error && (
            <div className="mb-6 p-4 bg-red-50 dark:bg-red-900/20 rounded-xl border border-red-200 dark:border-red-800">
              <div className="flex items-center gap-2 text-red-600 dark:text-red-400">
                <AlertCircle className="h-5 w-5" />
                <span className="font-medium">Connection Error</span>
              </div>
              <p className="mt-1 text-sm text-red-600 dark:text-red-400">{error.message}</p>
              <p className="mt-2 text-xs text-red-500">
                Make sure you allow camera and microphone access when prompted.
              </p>
            </div>
          )}

          <div className="grid gap-4 sm:gap-6 md:grid-cols-2">
            {/* Join Call Card */}
            <Card className="hover:shadow-lg transition-all duration-300">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Phone className="h-5 w-5 text-primary" />
                  Join a Call
                </CardTitle>
                <CardDescription>
                  Enter a room ID to join an existing consultation
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex gap-2">
                  <Input
                    placeholder="Enter 4-digit Room Code"
                    value={roomId}
                    onChange={(e) => setRoomId(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    className="flex-1 text-center text-2xl font-mono tracking-widest"
                    maxLength={4}
                  />
                  <Button variant="outline" size="icon" onClick={generateRoomId} title="Generate new room code">
                    <RefreshCw className="h-4 w-4" />
                  </Button>
                </div>

                {/* Role Selection */}
                <div className="space-y-2">
                  <label className="text-sm font-medium text-muted-foreground">Join as:</label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { value: 'doctor', label: 'Doctor', icon: '👨‍⚕️' },
                      { value: 'patient', label: 'Patient', icon: '🏥' },
                      { value: 'nurse', label: 'Nurse', icon: '👩‍⚕️' },
                      { value: 'specialist', label: 'Specialist', icon: '🔬' },
                    ].map((role) => (
                      <button
                        key={role.value}
                        onClick={() => setSelectedRole(role.value as typeof selectedRole)}
                        className={cn(
                          'p-3 rounded-lg border-2 transition-all flex items-center gap-2',
                          selectedRole === role.value
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-muted hover:border-primary/50'
                        )}
                      >
                        <span>{role.icon}</span>
                        <span className="font-medium">{role.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Current User Display */}
                <div className="p-3 rounded-lg bg-primary/10 border border-primary/20 flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary to-teal-500 flex items-center justify-center text-white font-bold shrink-0">
                    {userName.charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-foreground truncate">{userName}</p>
                    <p className="text-xs text-primary capitalize">Joining as {selectedRole}</p>
                  </div>
                </div>

                <Button
                  className="w-full"
                  variant="gradient"
                  size="lg"
                  onClick={handleJoinCall}
                  disabled={!roomId.trim()}
                >
                  <Video className="mr-2 h-5 w-5" />
                  Start Call as {selectedRole.charAt(0).toUpperCase() + selectedRole.slice(1)}
                </Button>
                <p className="text-xs text-muted-foreground text-center">
                  Your browser will ask for camera/microphone permission
                </p>
              </CardContent>
            </Card>

            {/* Start New Call Card */}
            <Card className="hover:shadow-lg transition-all duration-300">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Users className="h-5 w-5 text-primary" />
                  Start New Call
                </CardTitle>
                <CardDescription>
                  Create a new room and invite your care team
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="p-4 bg-muted/50 rounded-lg">
                  <p className="text-sm text-muted-foreground mb-2">Your new room ID:</p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 px-3 py-2 bg-background rounded-md font-mono text-lg">
                      {roomId || 'Click Generate'}
                    </code>
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={copyRoomLink}
                      disabled={!roomId}
                      title="Copy room link"
                    >
                      {copied ? <CheckCircle className="h-4 w-4 text-green-500" /> : <Copy className="h-4 w-4" />}
                    </Button>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" className="flex-1" onClick={generateRoomId}>
                    Generate Room
                  </Button>
                  <Button
                    className="flex-1"
                    onClick={handleJoinCall}
                    disabled={!roomId.trim()}
                  >
                    Start Call
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Features */}
          <div className="mt-6 sm:mt-8 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {[
              { icon: Shield, label: 'HIPAA Compliant', desc: 'End-to-end encrypted' },
              { icon: Video, label: 'HD Video', desc: 'Up to 1080p quality' },
              { icon: Monitor, label: 'Screen Share', desc: 'Share test results' },
              { icon: Users, label: 'Multi-Doctor', desc: 'Team consultations' },
            ].map((feature, i) => (
              <div
                key={i}
                className="p-3 sm:p-4 rounded-lg sm:rounded-xl bg-card border text-center hover:shadow-md transition-all duration-300"
              >
                <feature.icon className="h-6 w-6 sm:h-8 sm:w-8 mx-auto mb-2 text-primary" />
                <p className="font-medium text-xs sm:text-sm">{feature.label}</p>
                <p className="text-[10px] sm:text-xs text-muted-foreground hidden sm:block">{feature.desc}</p>
              </div>
            ))}
          </div>

          {displayStatus === 'ended' && (
            <div className="mt-6 p-4 bg-green-50 dark:bg-green-900/20 rounded-xl border border-green-200 dark:border-green-800 text-center">
              <CheckCircle className="h-8 w-8 mx-auto mb-2 text-green-600" />
              <p className="font-medium text-green-800 dark:text-green-200">Call Ended Successfully</p>
              <p className="text-sm text-green-600 dark:text-green-400">
                Duration: {formatDuration(callDuration)}
              </p>
              <Button variant="outline" className="mt-3" onClick={downloadRecording}>
                <Download className="h-4 w-4 mr-2" />
                Download Recording
              </Button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Connecting / Waiting View
  if (displayStatus === 'connecting' || displayStatus === 'ringing') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900">
        <div className="text-center text-white">
          {/* Caller Info Badge */}
          <div className="mb-6 inline-flex items-center gap-3 px-4 py-2 rounded-full bg-gradient-to-r from-primary/20 to-teal-500/20 border border-primary/30">
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary to-teal-500 flex items-center justify-center text-white font-bold">
              {userName.charAt(0).toUpperCase()}
            </div>
            <div className="text-left">
              <p className="font-semibold text-white">{userName}</p>
              <p className="text-xs text-primary capitalize">{userRole}</p>
            </div>
          </div>

          <div className="relative mb-6">
            <div className="w-24 h-24 rounded-full bg-primary/20 flex items-center justify-center mx-auto">
              {displayStatus === 'connecting' ? (
                <Loader2 className="h-12 w-12 animate-spin text-primary" />
              ) : (
                <Phone className="h-12 w-12 text-primary animate-pulse" />
              )}
            </div>
            {displayStatus === 'ringing' && (
              <div className="absolute -bottom-2 left-1/2 -translate-x-1/2">
                <Badge variant="secondary" className="animate-bounce">
                  Waiting for others
                </Badge>
              </div>
            )}
          </div>
          <h2 className="text-2xl font-bold mb-2">
            {displayStatus === 'connecting' ? 'Connecting...' : 'Waiting Room'}
          </h2>
          <p className="text-slate-400 mb-6">
            {displayStatus === 'connecting'
              ? 'Setting up your video call'
              : `${userName} (${userRole}) is hosting this call`}
          </p>
          <p className="text-sm text-slate-500 mb-4">Room: {roomId}</p>

          {/* Preview */}
          <div className="relative w-64 h-48 mx-auto rounded-xl overflow-hidden bg-slate-800 mb-6">
            <video
              ref={localVideoRef}
              data-local="true"
              autoPlay
              muted
              playsInline
              className="w-full h-full object-cover"
            />
            {!isVideoEnabled && (
              <div className="absolute inset-0 flex items-center justify-center bg-slate-700">
                <VideoOff className="h-12 w-12 text-slate-400" />
              </div>
            )}
          </div>

          {/* Pre-call controls */}
          <div className="flex justify-center gap-4 mb-6">
            <Button
              size="icon"
              onClick={toggleAudio}
              className={cn(
                "h-12 w-12 rounded-full border-2",
                isAudioEnabled
                  ? 'bg-slate-600 hover:bg-slate-500 border-slate-500 text-white'
                  : 'bg-red-600 hover:bg-red-500 border-red-500 text-white'
              )}
            >
              {isAudioEnabled ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
            </Button>
            <Button
              size="icon"
              onClick={toggleVideo}
              className={cn(
                "h-12 w-12 rounded-full border-2",
                isVideoEnabled
                  ? 'bg-slate-600 hover:bg-slate-500 border-slate-500 text-white'
                  : 'bg-red-600 hover:bg-red-500 border-red-500 text-white'
              )}
            >
              {isVideoEnabled ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
            </Button>
          </div>

          <div className="flex justify-center gap-4">
            <Button
              className="bg-slate-700 hover:bg-slate-600 text-white border border-slate-600"
              onClick={copyRoomLink}
            >
              <Copy className="mr-2 h-4 w-4" />
              Copy Room Link
            </Button>
            <Button
              className="bg-red-600 hover:bg-red-500 text-white"
              onClick={handleEndCall}
            >
              <PhoneOff className="mr-2 h-4 w-4" />
              Cancel
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // Failed view
  if (displayStatus === 'failed') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900">
        <div className="text-center text-white max-w-md">
          <AlertCircle className="h-16 w-16 mx-auto mb-4 text-red-500" />
          <h2 className="text-2xl font-bold mb-2">Connection Failed</h2>
          <p className="text-slate-400 mb-4">
            {error?.message || 'Unable to establish connection'}
          </p>
          <div className="text-sm text-slate-500 mb-6 text-left bg-slate-800 p-4 rounded-lg">
            <p className="font-medium mb-2">Troubleshooting tips:</p>
            <ul className="list-disc list-inside space-y-1">
              <li>Allow camera/microphone access in browser settings</li>
              <li>Check if another app is using your camera</li>
              <li>Try refreshing the page</li>
              <li>Make sure you're using a supported browser (Chrome, Firefox, Safari)</li>
            </ul>
          </div>
          <Button
            className="bg-blue-600 hover:bg-blue-500 text-white"
            onClick={() => setDisplayStatus('idle')}
          >
            <RefreshCw className="mr-2 h-4 w-4" />
            Try Again
          </Button>
        </div>
      </div>
    );
  }

  // Active Call View (connected or reconnecting)
  return (
    <div ref={containerRef} className="h-screen bg-slate-900 flex flex-col overflow-hidden safe-area-top">
      {/* Top Bar */}
      <div className="h-12 sm:h-14 px-2 sm:px-4 flex items-center justify-between bg-slate-800/80 backdrop-blur-sm border-b border-slate-700">
        <div className="flex items-center gap-2 sm:gap-4">
          <Badge variant="success" className="gap-1 sm:gap-1.5 text-xs sm:text-sm">
            <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-green-500 animate-pulse" />
            {displayStatus === 'reconnecting' ? 'Reconnecting' : 'Live'}
          </Badge>
          <div className="flex items-center gap-1 sm:gap-2 text-white">
            <Clock className="h-3 w-3 sm:h-4 sm:w-4 text-slate-400" />
            <span className="font-mono text-xs sm:text-sm">{formatDuration(callDuration)}</span>
          </div>
          <div className="hidden sm:flex items-center gap-2 text-slate-400">
            <ConnectionQualityIcon />
            <span className="text-sm capitalize">{connectionQuality}</span>
          </div>
          {/* Recording indicator - shows when anyone is recording */}
          {anyoneIsRecording && (
            <Badge variant="destructive" className="gap-1 sm:gap-1.5 animate-pulse text-xs">
              <Circle className="h-1.5 w-1.5 sm:h-2 sm:w-2 fill-current" />
              <span className="hidden sm:inline">
                {isRecording
                  ? 'Recording'
                  : `${recordingParticipants[0]?.name || 'Someone'} is Recording`}
              </span>
              <span className="sm:hidden">REC</span>
            </Badge>
          )}
        </div>

        <div className="hidden md:flex items-center gap-2 text-white text-sm">
          <Shield className="h-4 w-4 text-green-500" />
          <span>Encrypted</span>
          <span className="text-slate-500 mx-2">|</span>
          <span className="text-slate-400">Room: {roomId}</span>
        </div>

        <div className="flex items-center gap-1 sm:gap-2">
          {/* View Mode Toggle - Gallery/Speaker */}
          <div className="flex items-center bg-slate-700 rounded-lg p-0.5">
            <button
              className={cn(
                'px-2 py-1 sm:px-3 sm:py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors',
                viewMode === 'gallery' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              )}
              onClick={() => setViewMode('gallery')}
              title="Gallery View - All participants equal size"
            >
              <Grid className="h-4 w-4 sm:hidden" />
              <span className="hidden sm:inline">Grid</span>
            </button>
            <button
              className={cn(
                'px-2 py-1 sm:px-3 sm:py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors',
                viewMode === 'speaker' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              )}
              onClick={() => setViewMode('speaker')}
              title="Speaker View - Focus on one speaker"
            >
              <User className="h-4 w-4 sm:hidden" />
              <span className="hidden sm:inline">Speaker</span>
            </button>
          </div>
          <Button
            size="icon"
            className="h-8 w-8 sm:h-10 sm:w-10 hidden sm:flex bg-slate-700 hover:bg-slate-600 text-white rounded-lg"
            onClick={toggleFullscreen}
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4 sm:h-5 sm:w-5" /> : <Maximize2 className="h-4 w-4 sm:h-5 sm:w-5" />}
          </Button>
        </div>
      </div>

      {/* Main Content - fills remaining height minus bottom controls */}
      <div className="flex-1 flex overflow-hidden" style={{ paddingBottom: '60px' }}>
        {/* Video Area - ALWAYS takes priority, full width on mobile */}
        <div
          className="flex-1 relative min-h-0"
          style={{ minHeight: '200px' }}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          {/* Screen Share Banner */}
          {isScreenSharing && (
            <div className="screen-share-banner">
              <Monitor className="h-4 w-4" />
              <span>You are sharing your screen</span>
              <button onClick={stopScreenShare}>Stop Sharing</button>
            </div>
          )}

          {/* File Drop Overlay */}
          {isDraggingFile && (
            <div className="absolute inset-0 bg-blue-500/20 backdrop-blur-sm flex items-center justify-center z-50 pointer-events-none">
              <div className="bg-slate-800/90 rounded-2xl p-8 text-center border-2 border-dashed border-blue-500">
                <Upload className="h-12 w-12 mx-auto mb-4 text-blue-500" />
                <p className="text-white text-xl font-semibold">Drop files to share</p>
                <p className="text-slate-400 text-sm mt-2">Files will be shared with all participants</p>
              </div>
            </div>
          )}

          {/* Wave/Reaction Notifications Overlay */}
          {reactionNotifications.length > 0 && (
            <div className="absolute top-4 left-1/2 -translate-x-1/2 z-50 flex flex-col gap-2 pointer-events-none">
              {reactionNotifications.map((notification) => (
                <div
                  key={notification.id}
                  className="reaction-notification bg-slate-800/90 backdrop-blur-sm rounded-full px-4 py-2 flex items-center gap-2 text-white shadow-lg border border-slate-700 animate-bounce-in"
                >
                  <span className="text-2xl">{notification.emoji}</span>
                  <span className="text-sm font-medium">{notification.userName} waved!</span>
                </div>
              ))}
            </div>
          )}

          {/* Global Recording Indicator (when others are recording) */}
          {anyoneIsRecording && !isRecording && (
            <div className="absolute top-4 right-4 z-50">
              <div className="bg-red-600/90 backdrop-blur-sm rounded-lg px-3 py-2 flex items-center gap-2 text-white shadow-lg animate-pulse">
                <Circle className="h-3 w-3 fill-current" />
                <span className="text-sm font-medium">
                  {recordingParticipants[0]?.name || 'Someone'} is recording
                </span>
              </div>
            </div>
          )}

          {/* Video Grid - fills entire video area */}
          {/* GALLERY VIEW - All participants in equal-sized grid */}
          {viewMode === 'gallery' && (
            <div
              className="teams-video-container absolute inset-0"
              data-count={Math.min(remoteStreams.size + 1, 12)}
            >
              {/* All participant videos including local */}
              {remoteStreams.size > 0 ? (
                <>
                  {/* Remote Videos - sorted with pinned first */}
                  {Array.from(remoteStreams.entries())
                    .sort(([idA], [idB]) => {
                      if (pinnedParticipant === idA) return -1;
                      if (pinnedParticipant === idB) return 1;
                      return 0;
                    })
                  .map(([peerId, stream]) => {
                    const participant = participants.get(peerId);
                    const isPinned = pinnedParticipant === peerId;
                    const isSpeaking = speakingParticipants.has(peerId);
                    return (
                      <div
                        key={peerId}
                        className={cn(
                          'teams-video-tile smooth-appear',
                          isPinned && 'pinned',
                          isSpeaking && 'speaking',
                          participant?.isVideoOff && 'video-off'
                        )}
                      >
                        <video
                          data-peer-id={peerId}
                          ref={(el) => {
                            if (el) {
                              remoteVideoRefs.current.set(peerId, el);
                              if (el.srcObject !== stream) {
                                console.log('[Telehealth] Setting srcObject for remote video:', peerId);
                                el.srcObject = stream;
                                // Explicitly play to handle autoplay restrictions
                                el.play().catch((err) => {
                                  console.warn('[Telehealth] Video play failed, user interaction may be needed:', err);
                                });
                              }
                            }
                          }}
                          autoPlay
                          playsInline
                          muted={false}
                          style={{ background: '#1a1a1a' }}
                        />
                        {/* Avatar for video off */}
                        {participant?.isVideoOff && (
                          <div className={cn('teams-avatar', isPinned && 'large')}>
                            {participant?.name?.charAt(0)?.toUpperCase() || 'P'}
                          </div>
                        )}
                        {/* Pin button */}
                        <button
                          className="teams-pin-btn"
                          onClick={() => togglePinParticipant(peerId)}
                          title={isPinned ? 'Unpin' : 'Pin'}
                        >
                          {isPinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                        </button>
                        {/* More options */}
                        <button className="teams-more-btn" title="More options">
                          <MoreVertical className="h-4 w-4" />
                        </button>
                        {/* Participant info overlay */}
                        <div className="teams-participant-info">
                          <div className="teams-participant-name">
                            <span>{participant?.name || 'Participant'}</span>
                            {participant?.role && (
                              <span className="teams-participant-role">
                                {participant.role}
                              </span>
                            )}
                          </div>
                          <div className="teams-participant-indicators">
                            {participant?.isMuted && (
                              <span className="teams-indicator muted">
                                <MicOff className="h-3 w-3" />
                              </span>
                            )}
                            {participant?.isVideoOff && (
                              <span className="teams-indicator video-off">
                                <VideoOff className="h-3 w-3" />
                              </span>
                            )}
                            {participant?.isScreenSharing && (
                              <span className="teams-indicator screen-sharing">
                                <Monitor className="h-3 w-3" />
                              </span>
                            )}
                            {participant?.isRecording && (
                              <span className="teams-indicator recording">
                                <Circle className="h-2 w-2 fill-current" />
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                {/* Local Video Tile - PiP mode on mobile, regular tile on desktop */}
                <div className={cn(
                  'teams-video-tile smooth-appear',
                  isMobile && remoteStreams.size > 0 && 'local-pip',
                  isMobile && localPipMinimized && 'minimized',
                  !isMobile && pinnedParticipant === 'local' && 'pinned',
                  !isVideoEnabled && 'video-off'
                )}>
                  <video
                    data-local="true"
                    ref={(el) => {
                      // Keep the localVideoRef updated
                      if (localVideoRef) {
                        (localVideoRef as React.MutableRefObject<HTMLVideoElement | null>).current = el;
                      }
                      // Attach stream when element is available
                      if (el && localStream && el.srcObject !== localStream) {
                        console.log('[Telehealth] Attaching local stream to video element (with remotes)');
                        el.srcObject = localStream;
                        el.play().catch((err) => {
                          console.warn('[Telehealth] Local video play failed:', err.message);
                        });
                      }
                    }}
                    autoPlay
                    muted
                    playsInline
                    style={{ background: '#1a1a1a', transform: 'scaleX(-1)' }}
                    className={cn(!isVideoEnabled && 'hidden')}
                  />
                  {!isVideoEnabled && (
                    <div className={cn('teams-avatar', !isMobile && 'large')}>
                      {userName.charAt(0).toUpperCase()}
                    </div>
                  )}
                  {/* Minimize button for PiP on mobile */}
                  {isMobile && remoteStreams.size > 0 && (
                    <button
                      className="pip-minimize-btn"
                      onClick={() => setLocalPipMinimized(!localPipMinimized)}
                      title={localPipMinimized ? 'Expand' : 'Minimize'}
                    >
                      {localPipMinimized ? <Maximize2 className="h-3 w-3" /> : <Minimize2 className="h-3 w-3" />}
                    </button>
                  )}
                  {/* Pin button - only on desktop */}
                  {!isMobile && (
                    <button
                      className="teams-pin-btn"
                      onClick={() => togglePinParticipant('local')}
                      title={pinnedParticipant === 'local' ? 'Unpin' : 'Pin'}
                    >
                      {pinnedParticipant === 'local' ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                    </button>
                  )}
                  {/* Participant info - hide on minimized PiP */}
                  {!(isMobile && localPipMinimized) && (
                    <div className="teams-participant-info">
                      <div className="teams-participant-name">
                        <span>{isMobile ? 'You' : `${userName} (You)`}</span>
                        {!isMobile && <span className="teams-participant-role">{userRole}</span>}
                      </div>
                      <div className="teams-participant-indicators">
                        {!isAudioEnabled && (
                          <span className="teams-indicator muted">
                            <MicOff className="h-3 w-3" />
                          </span>
                        )}
                        {!isVideoEnabled && (
                          <span className="teams-indicator video-off">
                            <VideoOff className="h-3 w-3" />
                          </span>
                        )}
                        {isScreenSharing && (
                          <span className="teams-indicator screen-sharing">
                            <Monitor className="h-3 w-3" />
                          </span>
                        )}
                        {isRecording && (
                          <span className="teams-indicator recording">
                            <Circle className="h-2 w-2 fill-current" />
                          </span>
                        )}
                        {handRaised && (
                          <span className="teams-indicator" style={{ background: '#f59e0b' }}>
                            <Hand className="h-3 w-3" />
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </>
            ) : (
              /* No remote - show local video full screen with waiting message */
              <div className="teams-video-tile solo-waiting">
                <video
                  data-local="true"
                  ref={(el) => {
                    // Keep the localVideoRef updated
                    if (localVideoRef) {
                      (localVideoRef as React.MutableRefObject<HTMLVideoElement | null>).current = el;
                    }
                    // Attach stream when element is available
                    if (el && localStream && el.srcObject !== localStream) {
                      console.log('[Telehealth] Attaching local stream to video element (solo)');
                      el.srcObject = localStream;
                      el.play().catch((err) => {
                        console.warn('[Telehealth] Local video play failed (solo):', err.message);
                      });
                    }
                  }}
                  autoPlay
                  muted
                  playsInline
                  style={{ background: '#1a1a1a', transform: 'scaleX(-1)' }}
                  className={cn(!isVideoEnabled && 'hidden')}
                />
                {!isVideoEnabled && (
                  <div className="teams-avatar large">
                    {userName.charAt(0).toUpperCase()}
                  </div>
                )}
                {/* Overlay waiting message - responsive for mobile */}
                <div className="absolute inset-0 flex items-center justify-center bg-black/50 backdrop-blur-sm">
                  <div className="text-center text-white p-4 sm:p-6 max-w-sm mx-auto">
                    <div className="w-12 h-12 sm:w-16 sm:h-16 mx-auto mb-3 sm:mb-4 rounded-full bg-white/10 flex items-center justify-center animate-pulse">
                      <Users className="h-6 w-6 sm:h-8 sm:w-8" />
                    </div>
                    <p className="text-lg sm:text-xl font-semibold mb-2">Waiting for others to join</p>
                    <div className="bg-white/10 backdrop-blur rounded-xl sm:rounded-2xl px-4 sm:px-6 py-2 sm:py-3 mb-3 sm:mb-4">
                      <p className="text-xs sm:text-sm text-slate-300 mb-1">Room Code</p>
                      <p className="font-mono font-bold text-2xl sm:text-3xl tracking-widest">{roomId}</p>
                    </div>
                    <Button
                      size={isMobile ? 'sm' : 'default'}
                      className="bg-blue-600 hover:bg-blue-500 text-white border-2 border-blue-500"
                      onClick={copyRoomLink}
                    >
                      <Copy className="mr-2 h-3 w-3 sm:h-4 sm:w-4" />
                      {copied ? 'Copied!' : 'Copy Room Link'}
                    </Button>
                  </div>
                </div>
                <div className="teams-participant-info">
                  <div className="teams-participant-name">
                    <span>{isMobile ? 'You' : `${userName} (You)`}</span>
                  </div>
                  <div className="teams-participant-indicators">
                    {!isAudioEnabled && (
                      <span className="teams-indicator muted">
                        <MicOff className="h-3 w-3" />
                      </span>
                    )}
                    {!isVideoEnabled && (
                      <span className="teams-indicator video-off">
                        <VideoOff className="h-3 w-3" />
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
          )}

          {/* SPEAKER VIEW - One large speaker + thumbnail strip of others */}
          {viewMode === 'speaker' && (
            <div className="absolute inset-0 flex flex-col bg-[#0f0f0f]">
              {/* Main Speaker - Large View */}
              <div className="flex-1 relative min-h-0">
                {(() => {
                  // Get the speaker (pinned participant or first remote or self)
                  const speakerId = pinnedParticipant || (remoteStreams.size > 0 ? Array.from(remoteStreams.keys())[0] : 'local');
                  const isLocalSpeaker = speakerId === 'local' || !remoteStreams.has(speakerId);
                  const speakerStream = isLocalSpeaker ? localStream : remoteStreams.get(speakerId);
                  const speakerParticipant = isLocalSpeaker ? null : participants.get(speakerId);

                  return (
                    <div className="teams-video-tile w-full h-full">
                      <video
                        ref={(el) => {
                          if (el && speakerStream && el.srcObject !== speakerStream) {
                            el.srcObject = speakerStream;
                            el.play().catch(() => {});
                          }
                        }}
                        autoPlay
                        muted={isLocalSpeaker}
                        playsInline
                        style={{ background: '#1a1a1a', transform: isLocalSpeaker ? 'scaleX(-1)' : 'none' }}
                        className={cn(
                          'w-full h-full object-contain',
                          (isLocalSpeaker ? !isVideoEnabled : speakerParticipant?.isVideoOff) && 'hidden'
                        )}
                      />
                      {(isLocalSpeaker ? !isVideoEnabled : speakerParticipant?.isVideoOff) && (
                        <div className="absolute inset-0 flex items-center justify-center">
                          <div className="teams-avatar large">
                            {isLocalSpeaker ? userName.charAt(0).toUpperCase() : speakerParticipant?.name?.charAt(0)?.toUpperCase() || 'P'}
                          </div>
                        </div>
                      )}
                      <div className="teams-participant-info">
                        <div className="teams-participant-name">
                          <span>{isLocalSpeaker ? `${userName} (You)` : speakerParticipant?.name || 'Participant'}</span>
                          {!isLocalSpeaker && speakerParticipant?.role && (
                            <span className="teams-participant-role">{speakerParticipant.role}</span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Thumbnail Strip - Other participants */}
              {(remoteStreams.size > 0 || pinnedParticipant !== 'local') && (
                <div className="speaker-thumbnail-strip">
                  {/* Local video thumbnail (if not the main speaker) */}
                  {pinnedParticipant !== 'local' && (
                    <div
                      className={cn('teams-video-tile cursor-pointer', pinnedParticipant === null && 'ring-2 ring-blue-500')}
                      onClick={() => setPinnedParticipant('local')}
                    >
                      <video
                        ref={(el) => {
                          if (el && localStream && el.srcObject !== localStream) {
                            el.srcObject = localStream;
                            el.play().catch(() => {});
                          }
                        }}
                        autoPlay
                        muted
                        playsInline
                        style={{ transform: 'scaleX(-1)' }}
                        className={cn(!isVideoEnabled && 'hidden')}
                      />
                      {!isVideoEnabled && (
                        <div className="absolute inset-0 flex items-center justify-center bg-slate-800">
                          <span className="text-white text-sm font-medium">{userName.charAt(0)}</span>
                        </div>
                      )}
                      <div className="absolute bottom-1 left-1 text-white text-xs bg-black/50 px-1 rounded">You</div>
                    </div>
                  )}
                  {/* Remote participants thumbnails */}
                  {Array.from(remoteStreams.entries())
                    .filter(([peerId]) => peerId !== pinnedParticipant)
                    .map(([peerId, stream]) => {
                      const participant = participants.get(peerId);
                      return (
                        <div
                          key={peerId}
                          className="teams-video-tile cursor-pointer hover:ring-2 hover:ring-blue-500"
                          onClick={() => setPinnedParticipant(peerId)}
                        >
                          <video
                            ref={(el) => {
                              if (el && el.srcObject !== stream) {
                                el.srcObject = stream;
                                el.play().catch(() => {});
                              }
                            }}
                            autoPlay
                            playsInline
                            muted={false}
                            className={cn(participant?.isVideoOff && 'hidden')}
                          />
                          {participant?.isVideoOff && (
                            <div className="absolute inset-0 flex items-center justify-center bg-slate-800">
                              <span className="text-white text-sm font-medium">{participant?.name?.charAt(0) || 'P'}</span>
                            </div>
                          )}
                          <div className="absolute bottom-1 left-1 text-white text-xs bg-black/50 px-1 rounded truncate max-w-[90%]">
                            {participant?.name || 'Participant'}
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Side Panel (Chat/Participants/Files) - overlay on mobile, sidebar on desktop */}
        {(showChat || showParticipants || showFiles) && (
          <div className="telehealth-chat-panel"
            style={{
              position: 'fixed',
              right: 0,
              bottom: '70px',
              width: '100%',
              maxWidth: '360px',
              height: 'calc(100vh - 140px)',
              maxHeight: '500px',
              zIndex: 9998,
              background: '#1e1e1e',
              borderRadius: '16px 16px 0 0',
              boxShadow: '0 -4px 20px rgba(0,0,0,0.5)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            {/* Panel Header */}
            <div
              style={{
                padding: '12px 16px',
                borderBottom: '1px solid rgba(255,255,255,0.1)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: 'rgba(0,0,0,0.3)',
                flexShrink: 0,
              }}
            >
              <div style={{ display: 'flex', gap: '8px', overflow: 'auto' }}>
                <button
                  onClick={() => { setShowChat(true); setShowParticipants(false); setShowFiles(false); }}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '20px',
                    fontSize: '13px',
                    fontWeight: 500,
                    border: 'none',
                    cursor: 'pointer',
                    background: showChat ? '#3b82f6' : 'transparent',
                    color: showChat ? 'white' : '#94a3b8',
                    whiteSpace: 'nowrap',
                  }}
                >
                  Chat
                </button>
                <button
                  onClick={() => { setShowParticipants(true); setShowChat(false); setShowFiles(false); }}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '20px',
                    fontSize: '13px',
                    fontWeight: 500,
                    border: 'none',
                    cursor: 'pointer',
                    background: showParticipants ? '#3b82f6' : 'transparent',
                    color: showParticipants ? 'white' : '#94a3b8',
                    whiteSpace: 'nowrap',
                  }}
                >
                  People ({participantsList.length + 1})
                </button>
                <button
                  onClick={() => { setShowFiles(true); setShowChat(false); setShowParticipants(false); }}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '20px',
                    fontSize: '13px',
                    fontWeight: 500,
                    border: 'none',
                    cursor: 'pointer',
                    background: showFiles ? '#3b82f6' : 'transparent',
                    color: showFiles ? 'white' : '#94a3b8',
                    whiteSpace: 'nowrap',
                  }}
                >
                  Files {sharedFiles.length > 0 && `(${sharedFiles.length})`}
                </button>
              </div>
              <button
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '50%',
                  border: 'none',
                  background: 'transparent',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#94a3b8',
                  flexShrink: 0,
                }}
                onClick={() => { setShowChat(false); setShowParticipants(false); setShowFiles(false); }}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Chat Content */}
            {showChat && (
              <>
                <div
                  ref={chatContainerRef}
                  style={{
                    flex: 1,
                    overflowY: 'auto',
                    padding: '12px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                    minHeight: 0,
                  }}
                >
                  {webrtcChatMessages.length === 0 && sharedFiles.length === 0 && (
                    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <div style={{ textAlign: 'center', padding: '40px 0' }}>
                        <MessageSquare className="h-12 w-12 mx-auto mb-3 text-slate-600" />
                        <p style={{ color: '#94a3b8', fontSize: '14px' }}>No messages yet</p>
                        <p style={{ color: '#64748b', fontSize: '12px', marginTop: '4px' }}>Start the conversation!</p>
                      </div>
                    </div>
                  )}

                  {/* Show shared files in chat */}
                  {sharedFiles.map((file) => {
                    const FileIcon = getFileIcon(file.type);
                    const isOwnFile = file.sharedBy === userName;
                    return (
                      <div
                        key={`file-${file.id}`}
                        style={{
                          alignSelf: isOwnFile ? 'flex-end' : 'flex-start',
                          maxWidth: '85%',
                          padding: '10px 14px',
                          borderRadius: '12px',
                          background: isOwnFile ? '#3b82f6' : '#334155',
                          color: 'white',
                        }}
                      >
                        {!isOwnFile && (
                          <p style={{ fontSize: '12px', fontWeight: 600, marginBottom: '4px', opacity: 0.8 }}>
                            {file.sharedBy}
                          </p>
                        )}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <FileIcon className="h-5 w-5 flex-shrink-0" />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <p style={{ fontSize: '14px', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {file.name}
                            </p>
                            <p style={{ fontSize: '11px', opacity: 0.7 }}>{formatFileSize(file.size)}</p>
                          </div>
                          {file.downloadable !== false && file.progress === 100 ? (
                            <a
                              href={file.url}
                              download={file.name}
                              style={{
                                width: '32px',
                                height: '32px',
                                borderRadius: '50%',
                                background: '#22c55e',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                              }}
                              title="Download"
                            >
                              <Download className="h-4 w-4 text-white" />
                            </a>
                          ) : (
                            <div
                              style={{
                                width: '32px',
                                height: '32px',
                                borderRadius: '50%',
                                background: '#475569',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                              }}
                            >
                              <Loader2 className="h-4 w-4 text-white animate-spin" />
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {/* Chat messages */}
                  {webrtcChatMessages.map((msg) => (
                    <div
                      key={msg.id}
                      style={{
                        alignSelf: msg.from === stableUserId ? 'flex-end' : 'flex-start',
                        maxWidth: '85%',
                        padding: '10px 14px',
                        borderRadius: '12px',
                        background: msg.from === stableUserId ? '#3b82f6' : '#334155',
                        color: 'white',
                        fontSize: '14px',
                        lineHeight: 1.4,
                        wordBreak: 'break-word',
                      }}
                    >
                      {msg.from !== stableUserId && (
                        <p style={{ fontSize: '12px', fontWeight: 600, marginBottom: '4px', opacity: 0.8 }}>{msg.userName}</p>
                      )}
                      <p>{msg.message}</p>
                      <p style={{ fontSize: '10px', opacity: 0.6, marginTop: '4px' }}>
                        {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Chat input area */}
                <div
                  style={{
                    padding: '12px',
                    borderTop: '1px solid rgba(255,255,255,0.1)',
                    display: 'flex',
                    gap: '8px',
                    background: 'rgba(0,0,0,0.2)',
                    flexShrink: 0,
                  }}
                >
                  {/* File Upload Button */}
                  <label
                    style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: '50%',
                      background: '#3c4043',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                    title="Share a file"
                  >
                    <Upload className="h-5 w-5 text-white" />
                    <input
                      type="file"
                      multiple
                      style={{ display: 'none' }}
                      accept="*/*"
                      onChange={(e) => {
                        handleFileSelect(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <input
                    type="text"
                    placeholder="Send a message..."
                    value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && handleSendMessage()}
                    style={{
                      flex: 1,
                      padding: '10px 16px',
                      borderRadius: '20px',
                      border: '1px solid rgba(255,255,255,0.2)',
                      background: 'rgba(255,255,255,0.05)',
                      color: 'white',
                      fontSize: '14px',
                      outline: 'none',
                    }}
                  />
                  <button
                    onClick={handleSendMessage}
                    disabled={!newMessage.trim()}
                    style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: '50%',
                      background: newMessage.trim() ? '#3b82f6' : '#475569',
                      border: 'none',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: newMessage.trim() ? 'pointer' : 'not-allowed',
                      flexShrink: 0,
                    }}
                  >
                    <Send className="h-4 w-4 text-white" />
                  </button>
                </div>
              </>
            )}

            {/* Participants Content */}
            {showParticipants && (
              <div style={{ flex: 1, overflowY: 'auto', padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {/* Self */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px', borderRadius: '10px', background: 'rgba(255,255,255,0.05)' }}>
                  <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#14b8a6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <span style={{ color: 'white', fontWeight: 500 }}>
                      {userName.charAt(0)}
                    </span>
                  </div>
                  <div style={{ flex: 1 }}>
                    <p style={{ color: 'white', fontSize: '14px', fontWeight: 500 }}>{userName}</p>
                    <p style={{ color: '#94a3b8', fontSize: '12px', textTransform: 'capitalize' }}>{userRole} (You - Host)</p>
                  </div>
                  <div style={{ display: 'flex', gap: '4px' }}>
                    {!isAudioEnabled && <MicOff className="h-4 w-4 text-red-500" />}
                    {!isVideoEnabled && <VideoOff className="h-4 w-4 text-red-500" />}
                    {handRaised && <Hand className="h-4 w-4 text-yellow-500" />}
                    {isRecording && <Circle className="h-4 w-4 text-red-500 fill-current" />}
                  </div>
                </div>

                {/* Other participants */}
                {participantsList.map((p) => (
                  <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px', borderRadius: '10px', background: 'rgba(255,255,255,0.05)' }}>
                    <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: 'linear-gradient(135deg, #14b8a6, #10b981)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <span style={{ color: 'white', fontWeight: 500 }}>{p.name.charAt(0)}</span>
                    </div>
                    <div style={{ flex: 1 }}>
                      <p style={{ color: 'white', fontSize: '14px', fontWeight: 500 }}>{p.name}</p>
                      <p style={{ color: '#94a3b8', fontSize: '12px', textTransform: 'capitalize' }}>{p.role}</p>
                    </div>
                    <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                      {p.isMuted && <MicOff className="h-4 w-4 text-red-500" />}
                      {p.isVideoOff && <VideoOff className="h-4 w-4 text-red-500" />}
                      {p.isScreenSharing && <Monitor className="h-4 w-4 text-green-500" />}
                      {p.isRecording && <span title="Recording"><Circle className="h-4 w-4 text-red-500 fill-current" /></span>}
                      <button
                        style={{ width: '28px', height: '28px', borderRadius: '50%', background: '#475569', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                        onClick={() => togglePinParticipant(p.id)}
                        title={pinnedParticipant === p.id ? 'Unpin' : 'Pin'}
                      >
                        {pinnedParticipant === p.id ? <PinOff className="h-3 w-3 text-white" /> : <Pin className="h-3 w-3 text-white" />}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Files Content */}
            {showFiles && (
              <div style={{ flex: 1, overflowY: 'auto', padding: '12px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {/* File Upload Area */}
                <label
                  style={{
                    display: 'block',
                    padding: '24px',
                    borderRadius: '12px',
                    border: '2px dashed rgba(255,255,255,0.2)',
                    background: 'rgba(255,255,255,0.02)',
                    textAlign: 'center',
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                  }}
                >
                  <Upload className="h-8 w-8 mx-auto mb-2" style={{ color: '#64748b' }} />
                  <p style={{ color: '#94a3b8', fontSize: '14px' }}>Click or drag files to share</p>
                  <p style={{ color: '#64748b', fontSize: '12px', marginTop: '4px' }}>Max 100MB per file</p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    style={{ display: 'none' }}
                    accept="*/*"
                    onChange={(e) => {
                      handleFileSelect(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>

                {/* Shared Files List */}
                {sharedFiles.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '32px 0' }}>
                    <FileText className="h-12 w-12 mx-auto mb-3" style={{ color: '#475569' }} />
                    <p style={{ color: '#94a3b8', fontSize: '14px' }}>No files shared yet</p>
                    <p style={{ color: '#64748b', fontSize: '12px', marginTop: '4px' }}>Share medical records, test results, or images</p>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {sharedFiles.map((file) => {
                      const FileIcon = getFileIcon(file.type);
                      return (
                        <div
                          key={file.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '12px',
                            padding: '12px',
                            borderRadius: '10px',
                            background: 'rgba(255,255,255,0.05)',
                          }}
                        >
                          <div style={{ width: '40px', height: '40px', borderRadius: '8px', background: '#334155', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                            <FileIcon className="h-5 w-5" style={{ color: '#94a3b8' }} />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <p style={{ color: 'white', fontSize: '14px', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={file.name}>{file.name}</p>
                            <p style={{ color: '#64748b', fontSize: '12px' }}>
                              {formatFileSize(file.size)} • {file.sharedBy}
                            </p>
                            {file.progress !== undefined && file.progress < 100 && (
                              <div style={{ marginTop: '6px', height: '3px', background: '#334155', borderRadius: '2px', overflow: 'hidden' }}>
                                <div style={{ height: '100%', background: '#3b82f6', width: `${file.progress}%`, transition: 'width 0.2s' }} />
                              </div>
                            )}
                          </div>
                          {file.downloadable !== false && file.progress === 100 ? (
                            <a
                              href={file.url}
                              download={file.name}
                              style={{
                                width: '36px',
                                height: '36px',
                                borderRadius: '50%',
                                background: '#22c55e',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                              }}
                              title="Download file"
                            >
                              <Download className="h-4 w-4 text-white" />
                            </a>
                          ) : (
                            <div
                              style={{
                                width: '36px',
                                height: '36px',
                                borderRadius: '50%',
                                background: '#475569',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                              }}
                              title="Uploading..."
                            >
                              <Loader2 className="h-4 w-4 text-white animate-spin" />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Controls - Fixed at bottom using native buttons for reliable rendering */}
      <div className="telehealth-controls">
        {/* Audio */}
        <button
          type="button"
          className={cn('ctrl-btn', !isAudioEnabled && 'active-red')}
          onClick={toggleAudio}
          title={isAudioEnabled ? 'Mute microphone' : 'Unmute microphone'}
        >
          {isAudioEnabled ? <Mic /> : <MicOff />}
        </button>

        {/* Video */}
        <button
          type="button"
          className={cn('ctrl-btn', !isVideoEnabled && 'active-red')}
          onClick={toggleVideo}
          title={isVideoEnabled ? 'Turn off camera' : 'Turn on camera'}
        >
          {isVideoEnabled ? <Video /> : <VideoOff />}
        </button>

        {/* Screen Share */}
        <button
          type="button"
          className={cn('ctrl-btn desktop-only', isScreenSharing && 'active-green')}
          onClick={handleToggleScreenShare}
          title={isScreenSharing ? 'Stop sharing' : 'Share screen'}
        >
          {isScreenSharing ? <MonitorOff /> : <Monitor />}
        </button>

        {/* Recording */}
        <button
          type="button"
          className={cn('ctrl-btn', isRecording && 'active-red')}
          onClick={handleToggleRecording}
          title={isRecording ? 'Stop recording' : 'Start recording'}
        >
          <Circle className={isRecording ? 'fill-current' : ''} />
        </button>

        {/* Hand Raise */}
        <button
          type="button"
          className={cn('ctrl-btn desktop-only', handRaised && 'active-yellow')}
          onClick={toggleHandRaise}
          title={handRaised ? 'Lower hand' : 'Raise hand'}
        >
          <Hand />
        </button>

        {/* Wave / Reaction */}
        <button
          type="button"
          className="ctrl-btn"
          onClick={sendWave}
          title="Wave to participants"
        >
          <Smile />
        </button>

        {/* End Call */}
        <button
          type="button"
          className="ctrl-btn-end"
          onClick={handleEndCall}
          title="End Call"
        >
          <PhoneOff />
          <span>End Call</span>
        </button>

        {/* Chat */}
        <button
          type="button"
          className={cn('ctrl-btn', showChat && 'active-blue')}
          onClick={() => { setShowChat(!showChat); setShowParticipants(false); setShowFiles(false); }}
          title="Toggle chat"
        >
          <MessageSquare />
        </button>

        {/* Participants */}
        <button
          type="button"
          className={cn('ctrl-btn', showParticipants && 'active-blue')}
          onClick={() => { setShowParticipants(!showParticipants); setShowChat(false); setShowFiles(false); }}
          title="View participants"
        >
          <Users />
          {participantsList.length > 0 && (
            <span className="badge">{participantsList.length + 1}</span>
          )}
        </button>

        {/* Files */}
        <button
          type="button"
          className={cn('ctrl-btn desktop-only', showFiles && 'active-blue')}
          onClick={() => { setShowFiles(!showFiles); setShowChat(false); setShowParticipants(false); }}
          title="Shared files"
        >
          <Upload />
          {sharedFiles.length > 0 && (
            <span className="badge orange">{sharedFiles.length}</span>
          )}
        </button>

        {/* Settings */}
        <button
          type="button"
          className="ctrl-btn"
          onClick={() => setShowSettings(!showSettings)}
          title="Settings"
        >
          <Settings />
        </button>

        {/* Download Recording (show when available) */}
        {recordedBlob && (
          <button
            type="button"
            className="ctrl-btn active-green"
            onClick={downloadRecording}
            title="Download Recording"
          >
            <Download />
          </button>
        )}
      </div>

      {/* Settings Modal */}
      {showSettings && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-slate-800 rounded-xl p-6 w-full max-w-md mx-4 shadow-2xl border border-slate-700">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                <Settings className="h-5 w-5" />
                Call Settings
              </h3>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setShowSettings(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </Button>
            </div>

            <div className="space-y-4">
              {/* Camera Selection */}
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">
                  <Camera className="h-4 w-4 inline mr-2" />
                  Camera
                </label>
                <select
                  value={selectedVideoDevice}
                  onChange={(e) => setSelectedVideoDevice(e.target.value)}
                  className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:ring-2 focus:ring-primary focus:border-transparent"
                >
                  <option value="">Default Camera</option>
                  {videoDevices.map((device) => (
                    <option key={device.deviceId} value={device.deviceId}>
                      {device.label || `Camera ${device.deviceId.slice(0, 8)}`}
                    </option>
                  ))}
                </select>
              </div>

              {/* Microphone Selection */}
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">
                  <Mic className="h-4 w-4 inline mr-2" />
                  Microphone
                </label>
                <select
                  value={selectedAudioDevice}
                  onChange={(e) => setSelectedAudioDevice(e.target.value)}
                  className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:ring-2 focus:ring-primary focus:border-transparent"
                >
                  <option value="">Default Microphone</option>
                  {audioDevices.map((device) => (
                    <option key={device.deviceId} value={device.deviceId}>
                      {device.label || `Microphone ${device.deviceId.slice(0, 8)}`}
                    </option>
                  ))}
                </select>
              </div>

              {/* Call Stats */}
              {callStats && (
                <div className="mt-6 p-4 bg-slate-700/50 rounded-lg">
                  <h4 className="text-sm font-medium text-slate-300 mb-3">Connection Stats</h4>
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <p className="text-slate-400">Latency</p>
                      <p className="text-white font-medium">{Math.round(callStats.latency)} ms</p>
                    </div>
                    <div>
                      <p className="text-slate-400">Packet Loss</p>
                      <p className="text-white font-medium">{callStats.packetLoss}%</p>
                    </div>
                    <div>
                      <p className="text-slate-400">Resolution</p>
                      <p className="text-white font-medium">
                        {callStats.resolution?.width || 0}x{callStats.resolution?.height || 0}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400">Frame Rate</p>
                      <p className="text-white font-medium">{Math.round(callStats.frameRate || 0)} fps</p>
                    </div>
                  </div>
                </div>
              )}

              {/* Connection Quality */}
              <div className="flex items-center justify-between p-3 bg-slate-700/50 rounded-lg">
                <span className="text-slate-300">Connection Quality</span>
                <div className="flex items-center gap-2">
                  <ConnectionQualityIcon />
                  <span className={cn(
                    'text-sm font-medium capitalize',
                    connectionQuality === 'excellent' && 'text-green-400',
                    connectionQuality === 'good' && 'text-green-400',
                    connectionQuality === 'fair' && 'text-yellow-400',
                    connectionQuality === 'poor' && 'text-red-400',
                  )}>
                    {connectionQuality}
                  </span>
                </div>
              </div>

              {/* Recording Status */}
              <div className="flex items-center justify-between p-3 bg-slate-700/50 rounded-lg">
                <span className="text-slate-300">Recording</span>
                <Badge variant={isRecording ? 'destructive' : 'secondary'}>
                  {isRecording ? 'Recording...' : 'Not Recording'}
                </Badge>
              </div>

              {/* Signaling Status */}
              <div className="flex items-center justify-between p-3 bg-slate-700/50 rounded-lg">
                <span className="text-slate-300">Server Connection</span>
                <Badge variant={signalingConnected ? 'success' : 'destructive'}>
                  {signalingConnected ? 'Connected' : 'Disconnected'}
                </Badge>
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <Button
                className="bg-blue-600 hover:bg-blue-500 text-white"
                onClick={() => setShowSettings(false)}
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
