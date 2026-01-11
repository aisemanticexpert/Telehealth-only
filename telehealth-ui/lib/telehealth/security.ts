/**
 * Telehealth Security Module
 * ==========================
 *
 * Provides security guardrails for telehealth video calls:
 * - Secure connection validation
 * - Profanity filtering for chat
 * - Session encryption helpers
 *
 * All dependencies are open source (MIT/Apache licensed)
 */

// Profanity word list - open source approach (no external API needed)
// This is a basic list; in production, use a more comprehensive dictionary
const PROFANITY_LIST = new Set([
  // Common profane words (abbreviated list - expand as needed)
  'fuck', 'shit', 'ass', 'bitch', 'damn', 'crap', 'piss', 'dick', 'cock',
  'pussy', 'asshole', 'bastard', 'slut', 'whore', 'nigger', 'faggot',
  'retard', 'cunt', 'motherfucker', 'bullshit', 'goddamn',
  // Add variations
  'f*ck', 'sh*t', 'a$$', 'b!tch', 'fuk', 'fck', 'sht',
]);

// Regex patterns for detecting profanity with character substitutions
const PROFANITY_PATTERNS = [
  /f+[u\*@]+c+k+/gi,
  /s+h+[i\*@1]+t+/gi,
  /a+s+s+/gi,
  /b+[i\*@1]+t+c+h+/gi,
  /n+[i\*@1]+g+g+[e3]+r+/gi,
  /f+a+g+/gi,
  /c+u+n+t+/gi,
];

/**
 * Check if a message contains profanity
 */
export function containsProfanity(message: string): boolean {
  const lowerMessage = message.toLowerCase();

  // Check direct word matches
  const words = lowerMessage.split(/\s+/);
  for (const word of words) {
    const cleanWord = word.replace(/[^a-z]/g, '');
    if (PROFANITY_LIST.has(cleanWord)) {
      return true;
    }
  }

  // Check patterns
  for (const pattern of PROFANITY_PATTERNS) {
    if (pattern.test(lowerMessage)) {
      return true;
    }
  }

  return false;
}

/**
 * Filter profanity from a message (replace with asterisks)
 */
export function filterProfanity(message: string): string {
  let filtered = message;

  // Replace known words
  const words = message.split(/(\s+)/);
  filtered = words.map(word => {
    const cleanWord = word.toLowerCase().replace(/[^a-z]/g, '');
    if (PROFANITY_LIST.has(cleanWord)) {
      return '*'.repeat(word.length);
    }
    return word;
  }).join('');

  // Replace pattern matches
  for (const pattern of PROFANITY_PATTERNS) {
    filtered = filtered.replace(pattern, (match) => '*'.repeat(match.length));
  }

  return filtered;
}

/**
 * Validate secure connection
 */
export function isSecureConnection(): boolean {
  if (typeof window === 'undefined') return true;

  // Check for HTTPS
  const isHttps = window.location.protocol === 'https:';

  // Allow localhost for development
  const isLocalhost = ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname);

  return isHttps || isLocalhost;
}

/**
 * Generate a secure session token
 */
export function generateSessionToken(): string {
  const array = new Uint8Array(32);
  if (typeof crypto !== 'undefined') {
    crypto.getRandomValues(array);
  } else {
    // Fallback for non-secure contexts
    for (let i = 0; i < 32; i++) {
      array[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(array, byte => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Hash sensitive data using Web Crypto API (browser-native, no external deps)
 */
export async function hashData(data: string): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    // Simple hash for non-secure contexts
    let hash = 0;
    for (let i = 0; i < data.length; i++) {
      const char = data.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    return Math.abs(hash).toString(16);
  }

  const encoder = new TextEncoder();
  const dataBuffer = encoder.encode(data);
  const hashBuffer = await crypto.subtle.digest('SHA-256', dataBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Validate room ID format
 */
export function isValidRoomId(roomId: string): boolean {
  // Room ID should be 4 digits
  return /^\d{4}$/.test(roomId);
}

/**
 * Sanitize user input to prevent XSS
 */
export function sanitizeInput(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .replace(/\//g, '&#x2F;');
}

/**
 * Rate limiting helper
 */
export class RateLimiter {
  private timestamps: number[] = [];
  private maxRequests: number;
  private windowMs: number;

  constructor(maxRequests: number = 10, windowMs: number = 60000) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  canMakeRequest(): boolean {
    const now = Date.now();
    this.timestamps = this.timestamps.filter(t => now - t < this.windowMs);

    if (this.timestamps.length >= this.maxRequests) {
      return false;
    }

    this.timestamps.push(now);
    return true;
  }

  getRemainingRequests(): number {
    const now = Date.now();
    this.timestamps = this.timestamps.filter(t => now - t < this.windowMs);
    return Math.max(0, this.maxRequests - this.timestamps.length);
  }
}
