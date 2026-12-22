import QRCode from 'qrcode';
import { QRCodeData } from '../types/attendance';

export class QRCodeService {
  /**
   * Generate QR code data for an event
   */
  static generateQRData(eventId: string, eventTitle: string): QRCodeData {
    const now = Date.now();
    const token = this.generateSecurityToken(eventId, now);
    
    // Check if we're in development mode
    const isDevelopment = import.meta.env.DEV || (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname.includes('127.0.0.1')));
    
    // In development: QR codes last 7 days, in production: 24 hours
    const expirationTime = isDevelopment ? (7 * 24 * 60 * 60 * 1000) : (24 * 60 * 60 * 1000);
    
    return {
      eventId,
      eventTitle,
      generatedAt: now,
      token,
      expiresAt: now + expirationTime
    };
  }

  /**
   * Generate QR code as base64 image
   */
  static async generateQRCodeImage(qrData: QRCodeData): Promise<string> {
    try {
      // Determine the check-in URL dynamically from the current environment origin
      const origin = typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://momsfitnessmojo.com';
      const baseUrl = `${origin}/checkin.html`;
      
      // Use a URL format instead of JSON to avoid phone number interpretation
      const qrString = `${baseUrl}?event=${encodeURIComponent(qrData.eventId)}&token=${encodeURIComponent(qrData.token)}&t=${qrData.generatedAt}`;
      
      const isDevelopment = import.meta.env.DEV || (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname.includes('127.0.0.1')));
      // Log for development debugging
      if (isDevelopment) {
        console.log('🔧 QR Code Generated (Development):', {
          environment: 'development',
          baseUrl,
          qrString,
          eventId: qrData.eventId,
          expiresAt: new Date(qrData.expiresAt).toLocaleString()
        });
      }
      const qrCodeDataURL = await QRCode.toDataURL(qrString, {
        width: 300,
        margin: 2,
        color: {
          dark: '#000000',
          light: '#FFFFFF'
        },
        errorCorrectionLevel: 'M'
      });
      return qrCodeDataURL;
    } catch (error) {
      console.error('Error generating QR code:', error);
      throw new Error('Failed to generate QR code');
    }
  }

  /**
   * Generate security token for QR code validation
   */
  private static generateSecurityToken(eventId: string, timestamp: number): string {
    // Simple hash function for token generation
    // Use a browser-compatible approach instead of process.env
    const secret = import.meta.env.VITE_QR_SECRET || 'default-secret';
    const data = `${eventId}-${timestamp}-${secret}`;
    let hash = 0;
    for (let i = 0; i < data.length; i++) {
      const char = data.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return Math.abs(hash).toString(36);
  }

}
