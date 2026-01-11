/**
 * Telehealth Screenshot Capture System
 * =====================================
 *
 * Captures screenshots of video call participants every 5 minutes
 * for compliance and audit purposes.
 *
 * Uses open source browser APIs (Canvas API, MediaStream)
 */

export interface ScreenshotData {
  id: string;
  timestamp: string;
  roomId: string;
  participantId: string;
  participantName: string;
  dataUrl: string; // Base64 encoded image
  width: number;
  height: number;
}

export interface ScreenshotConfig {
  intervalMs: number; // Default: 5 minutes (300000ms)
  quality: number; // JPEG quality 0-1
  maxWidth: number;
  maxHeight: number;
}

const DEFAULT_CONFIG: ScreenshotConfig = {
  intervalMs: 5 * 60 * 1000, // 5 minutes
  quality: 0.7,
  maxWidth: 640,
  maxHeight: 480,
};

/**
 * Screenshot Manager for Telehealth
 */
class ScreenshotManager {
  private config: ScreenshotConfig;
  private intervalId: NodeJS.Timeout | null = null;
  private roomId: string = '';
  private userId: string = '';
  private userName: string = '';
  private videoElements: Map<string, HTMLVideoElement> = new Map();
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private isRunning: boolean = false;

  constructor(config: Partial<ScreenshotConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };

    // Create canvas for screenshot capture
    if (typeof document !== 'undefined') {
      this.canvas = document.createElement('canvas');
      this.ctx = this.canvas.getContext('2d');
    }
  }

  /**
   * Initialize the screenshot manager
   */
  initialize(roomId: string, userId: string, userName: string): void {
    this.roomId = roomId;
    this.userId = userId;
    this.userName = userName;
  }

  /**
   * Register a video element for screenshot capture
   */
  registerVideoElement(participantId: string, element: HTMLVideoElement): void {
    this.videoElements.set(participantId, element);
  }

  /**
   * Unregister a video element
   */
  unregisterVideoElement(participantId: string): void {
    this.videoElements.delete(participantId);
  }

  /**
   * Start automatic screenshot capture
   */
  start(): void {
    if (this.isRunning) return;

    console.log('[ScreenshotManager] Starting automatic capture every 5 minutes');
    this.isRunning = true;

    // Capture immediately, then every interval
    this.captureAllScreenshots();

    this.intervalId = setInterval(() => {
      this.captureAllScreenshots();
    }, this.config.intervalMs);
  }

  /**
   * Stop automatic screenshot capture
   */
  stop(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.isRunning = false;
    console.log('[ScreenshotManager] Stopped automatic capture');
  }

  /**
   * Capture screenshot from a video element
   */
  captureFromVideo(videoElement: HTMLVideoElement, participantId: string, participantName: string): ScreenshotData | null {
    if (!this.canvas || !this.ctx) return null;
    if (!videoElement.videoWidth || !videoElement.videoHeight) return null;

    try {
      // Calculate scaled dimensions
      const aspectRatio = videoElement.videoWidth / videoElement.videoHeight;
      let width = Math.min(videoElement.videoWidth, this.config.maxWidth);
      let height = width / aspectRatio;

      if (height > this.config.maxHeight) {
        height = this.config.maxHeight;
        width = height * aspectRatio;
      }

      // Set canvas size
      this.canvas.width = width;
      this.canvas.height = height;

      // Draw video frame to canvas
      this.ctx.drawImage(videoElement, 0, 0, width, height);

      // Add timestamp watermark
      const timestamp = new Date().toISOString();
      this.ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
      this.ctx.fillRect(0, height - 25, width, 25);
      this.ctx.fillStyle = 'white';
      this.ctx.font = '12px Arial';
      this.ctx.fillText(`${participantName} | ${timestamp}`, 5, height - 8);

      // Convert to data URL
      const dataUrl = this.canvas.toDataURL('image/jpeg', this.config.quality);

      const screenshot: ScreenshotData = {
        id: `screenshot-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
        timestamp,
        roomId: this.roomId,
        participantId,
        participantName,
        dataUrl,
        width,
        height,
      };

      return screenshot;
    } catch (error) {
      console.error('[ScreenshotManager] Failed to capture screenshot:', error);
      return null;
    }
  }

  /**
   * Capture screenshots from all registered video elements
   */
  async captureAllScreenshots(): Promise<ScreenshotData[]> {
    const screenshots: ScreenshotData[] = [];

    for (const [participantId, videoElement] of this.videoElements) {
      const screenshot = this.captureFromVideo(videoElement, participantId, participantId);
      if (screenshot) {
        screenshots.push(screenshot);
      }
    }

    if (screenshots.length > 0) {
      // Send to server for storage
      await this.saveScreenshots(screenshots);
    }

    return screenshots;
  }

  /**
   * Save screenshots to server
   */
  private async saveScreenshots(screenshots: ScreenshotData[]): Promise<void> {
    try {
      const response = await fetch('/api/telehealth/screenshots', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomId: this.roomId,
          screenshots: screenshots.map(s => ({
            id: s.id,
            timestamp: s.timestamp,
            participantId: s.participantId,
            participantName: s.participantName,
            dataUrl: s.dataUrl,
          })),
        }),
      });

      if (response.ok) {
        console.log(`[ScreenshotManager] Saved ${screenshots.length} screenshots`);
      } else {
        console.warn('[ScreenshotManager] Failed to save screenshots');
      }
    } catch (error) {
      console.error('[ScreenshotManager] Error saving screenshots:', error);
    }
  }

  /**
   * Take a manual screenshot of all participants
   */
  async takeManualScreenshot(): Promise<ScreenshotData[]> {
    return this.captureAllScreenshots();
  }

  /**
   * Get capture status
   */
  isCapturing(): boolean {
    return this.isRunning;
  }

  /**
   * Get registered video elements count
   */
  getRegisteredCount(): number {
    return this.videoElements.size;
  }
}

// Singleton instance
let screenshotManagerInstance: ScreenshotManager | null = null;

export function getScreenshotManager(config?: Partial<ScreenshotConfig>): ScreenshotManager {
  if (!screenshotManagerInstance) {
    screenshotManagerInstance = new ScreenshotManager(config);
  }
  return screenshotManagerInstance;
}

export default ScreenshotManager;
