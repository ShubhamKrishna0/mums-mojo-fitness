/** Payload encoded in the QR shown on a member's ticket pass. */
export interface QRCodeData {
  eventId: string;
  eventTitle: string;
  generatedAt: number; // Timestamp
  token: string; // Security token
  expiresAt?: number; // Optional expiration
}
