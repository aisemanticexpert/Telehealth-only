/**
 * Telehealth Logging System
 * =========================
 *
 * Comprehensive logging for telehealth video calls:
 * - User login/session tracking
 * - IP address and geolocation capture
 * - Call events and duration
 * - Metrics for Grafana dashboard
 *
 * All functionality uses open source approaches
 */

export interface TelehealthLogEntry {
  timestamp: string;
  eventType: TelehealthEventType;
  userId: string;
  userName: string;
  userRole: string;
  roomId?: string;
  ip?: string;
  userAgent?: string;
  geolocation?: GeoLocationData;
  callDuration?: number;
  participantCount?: number;
  metadata?: Record<string, any>;
}

export type TelehealthEventType =
  | 'session_start'
  | 'session_end'
  | 'call_join'
  | 'call_leave'
  | 'call_start_host'
  | 'screen_share_start'
  | 'screen_share_stop'
  | 'recording_start'
  | 'recording_stop'
  | 'chat_message'
  | 'file_share'
  | 'participant_muted'
  | 'participant_kicked'
  | 'screenshot_captured'
  | 'error';

export interface GeoLocationData {
  country?: string;
  region?: string;
  city?: string;
  latitude?: number;
  longitude?: number;
  timezone?: string;
}

/**
 * Get current date string for log file naming
 */
function getDateString(): string {
  const now = new Date();
  return now.toISOString().split('T')[0]; // YYYY-MM-DD
}

/**
 * Get timestamp string for log entries
 */
function getTimestamp(): string {
  return new Date().toISOString();
}

/**
 * Format log entry as JSON string
 */
function formatLogEntry(entry: TelehealthLogEntry): string {
  return JSON.stringify(entry);
}

/**
 * TelehealthLogger - Client-side logging with server sync
 */
class TelehealthLogger {
  private logs: TelehealthLogEntry[] = [];
  private syncInterval: NodeJS.Timeout | null = null;
  private userId: string = '';
  private userName: string = '';
  private userRole: string = '';
  private sessionId: string = '';
  private ipAddress: string = '';
  private geolocation: GeoLocationData | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      this.sessionId = this.generateSessionId();
      this.fetchClientInfo();
      this.startSyncInterval();
    }
  }

  private generateSessionId(): string {
    return `session-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
  }

  /**
   * Fetch client IP and geolocation using free open APIs
   */
  private async fetchClientInfo(): Promise<void> {
    try {
      // Use ipapi.co - free tier, no API key needed (open service)
      const response = await fetch('https://ipapi.co/json/', {
        headers: { 'Accept': 'application/json' }
      });

      if (response.ok) {
        const data = await response.json();
        this.ipAddress = data.ip || '';
        this.geolocation = {
          country: data.country_name,
          region: data.region,
          city: data.city,
          latitude: data.latitude,
          longitude: data.longitude,
          timezone: data.timezone,
        };
      }
    } catch (error) {
      console.warn('[TelehealthLogger] Could not fetch client info:', error);
      // Fallback - try alternative free service
      try {
        const fallbackResponse = await fetch('https://api.ipify.org?format=json');
        if (fallbackResponse.ok) {
          const data = await fallbackResponse.json();
          this.ipAddress = data.ip || '';
        }
      } catch {
        // Silent fail - IP tracking is optional
      }
    }
  }

  /**
   * Set user information
   */
  setUser(userId: string, userName: string, userRole: string): void {
    this.userId = userId;
    this.userName = userName;
    this.userRole = userRole;
  }

  /**
   * Log a telehealth event
   */
  log(eventType: TelehealthEventType, metadata?: Record<string, any>): void {
    const entry: TelehealthLogEntry = {
      timestamp: getTimestamp(),
      eventType,
      userId: this.userId,
      userName: this.userName,
      userRole: this.userRole,
      ip: this.ipAddress,
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
      geolocation: this.geolocation || undefined,
      metadata: {
        ...metadata,
        sessionId: this.sessionId,
      },
    };

    this.logs.push(entry);

    // Console log for development
    console.log(`[Telehealth Log] ${eventType}:`, entry);

    // Sync critical events immediately
    if (['session_start', 'call_join', 'call_leave', 'error'].includes(eventType)) {
      this.syncLogs();
    }
  }

  /**
   * Log call join event
   */
  logCallJoin(roomId: string, isHost: boolean): void {
    this.log(isHost ? 'call_start_host' : 'call_join', { roomId, isHost });
  }

  /**
   * Log call leave event
   */
  logCallLeave(roomId: string, duration: number, participantCount: number): void {
    this.log('call_leave', { roomId, duration, participantCount });
  }

  /**
   * Log chat message (without content for privacy)
   */
  logChatMessage(roomId: string, containedProfanity: boolean): void {
    this.log('chat_message', { roomId, containedProfanity, filtered: containedProfanity });
  }

  /**
   * Log screenshot capture
   */
  logScreenshotCapture(roomId: string, participantCount: number): void {
    this.log('screenshot_captured', { roomId, participantCount });
  }

  /**
   * Log error
   */
  logError(error: string, context?: Record<string, any>): void {
    this.log('error', { error, ...context });
  }

  /**
   * Start periodic sync interval
   */
  private startSyncInterval(): void {
    // Sync logs every 30 seconds
    this.syncInterval = setInterval(() => {
      this.syncLogs();
    }, 30000);
  }

  /**
   * Sync logs to server
   */
  private async syncLogs(): Promise<void> {
    if (this.logs.length === 0) return;

    const logsToSync = [...this.logs];
    this.logs = [];

    try {
      const response = await fetch('/api/telehealth/logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: getDateString(),
          logs: logsToSync,
        }),
      });

      if (!response.ok) {
        // Put logs back if sync failed
        this.logs = [...logsToSync, ...this.logs];
        console.warn('[TelehealthLogger] Failed to sync logs');
      }
    } catch (error) {
      // Put logs back if sync failed
      this.logs = [...logsToSync, ...this.logs];
      console.warn('[TelehealthLogger] Error syncing logs:', error);
    }
  }

  /**
   * Get current logs (for debugging)
   */
  getLogs(): TelehealthLogEntry[] {
    return [...this.logs];
  }

  /**
   * Force sync and cleanup
   */
  async flush(): Promise<void> {
    if (this.syncInterval) {
      clearInterval(this.syncInterval);
    }
    await this.syncLogs();
  }

  /**
   * Get metrics for Grafana
   */
  getMetrics(): Record<string, number> {
    const metrics: Record<string, number> = {
      telehealth_active_sessions: 1,
      telehealth_logs_pending: this.logs.length,
    };
    return metrics;
  }
}

// Singleton instance
let loggerInstance: TelehealthLogger | null = null;

export function getTelehealthLogger(): TelehealthLogger {
  if (!loggerInstance) {
    loggerInstance = new TelehealthLogger();
  }
  return loggerInstance;
}

export default TelehealthLogger;
