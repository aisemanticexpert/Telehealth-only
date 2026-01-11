/**
 * Telehealth Module Index
 * =======================
 *
 * Exports all telehealth security, logging, and monitoring utilities.
 *
 * OPEN SOURCE COMPLIANCE:
 * All code in this module uses:
 * - Native browser APIs (Canvas, MediaStream, Crypto)
 * - Standard Node.js fs module
 * - Free public APIs (ipapi.co, ipify.org)
 * - No proprietary or patent-encumbered libraries
 */

// Security utilities
export {
  containsProfanity,
  filterProfanity,
  isSecureConnection,
  generateSessionToken,
  hashData,
  isValidRoomId,
  sanitizeInput,
  RateLimiter,
} from './security';

// Logging utilities
export {
  getTelehealthLogger,
  type TelehealthLogEntry,
  type TelehealthEventType,
  type GeoLocationData,
} from './logger';

// Screenshot capture
export {
  getScreenshotManager,
  type ScreenshotData,
  type ScreenshotConfig,
} from './screenshot';
