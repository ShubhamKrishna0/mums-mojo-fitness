import { Firestore, Timestamp } from 'firebase-admin/firestore';
import { createHash, randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import Twilio from 'twilio';
import {
    OTPAttempt,
    OTPSendResult,
    OTPVerificationResult,
    RateLimitResult
} from '../types/otpAttempt';

/**
 * OTP Service (Simple Version)
 * Uses Twilio Messaging API (same as your existing notifications.ts)
 * No need for TWILIO_VERIFY_SERVICE_SID - just uses your existing credentials!
 * 
 * Implements:
 * - Manual OTP generation (6-digit codes)
 * - Rate limiting (3 attempts per 10-minute window)
 * - 10-minute lockout after max attempts
 * - OTP expiry (10 minutes)
 */
export class OTPServiceSimple {
    private db: Firestore;
    private twilioClient?: Twilio.Twilio;
    private twilioPhoneNumber?: string;

    constructor(
        db: Firestore,
        twilioAccountSid?: string,
        twilioAuthToken?: string,
        twilioPhoneNumber?: string
    ) {
        this.db = db;
        if (twilioAccountSid && twilioAuthToken) {
            this.twilioClient = Twilio(twilioAccountSid, twilioAuthToken);
        }
        this.twilioPhoneNumber = twilioPhoneNumber;
    }

    /**
     * Generate a random 6-digit OTP code
     */
    private generateOTP(): string {
        return randomInt(100000, 1000000).toString();
    }

    private async hashOTP(code: string, salt: string): Promise<string> {
        const digest = await promisify(scrypt)(code, salt, 32) as Buffer;
        return digest.toString('hex');
    }

    private sendLimit(limit: any, attempt: OTPAttempt | undefined, now: number): RateLimitResult {
        const locked = attempt?.lockedUntil?.toMillis() || 0;
        const windowStart = limit?.windowStart?.toMillis() || 0;
        const inWindow = now - windowStart < 10 * 60 * 1000;
        const sends = inWindow ? (limit?.sends || 0) : 0;
        const retryAt = Math.max(locked, (limit?.lastSend?.toMillis() || 0) + 60 * 1000,
            sends >= 3 ? windowStart + 10 * 60 * 1000 : 0);
        return { allowed: retryAt <= now, attemptsRemaining: Math.max(0, 3 - sends),
            lockoutEndsAt: retryAt > now ? new Date(retryAt) : null };
    }

    /**
     * Send SMS via Telnyx REST API (company primary provider)
     */
    private async sendSMSViaTelnyx(toPhone: string, text: string): Promise<{ success: boolean; sid?: string; error?: string }> {
        const apiKey = process.env.TELNYX_API_KEY;
        const fromNumber = process.env.TELNYX_FROM_NUMBER;
        const messagingProfileId = process.env.TELNYX_MESSAGING_PROFILE_ID;

        if (!apiKey || !fromNumber) {
            return { success: false, error: 'Telnyx configuration missing' };
        }

        try {
            const payload: Record<string, string> = {
                from: fromNumber,
                to: toPhone,
                text,
            };
            if (messagingProfileId) {
                payload.messaging_profile_id = messagingProfileId;
            }

            const response = await fetch('https://api.telnyx.com/v2/messages', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${apiKey}`,
                },
                body: JSON.stringify(payload),
            });

            const data: any = await response.json().catch(() => ({}));
            if (response.ok && data?.data?.id) {
                console.log(`✅ OTP SMS sent via Telnyx. ID: ${data.data.id}`);
                return { success: true, sid: data.data.id };
            }

            const errMsg = data?.errors?.[0]?.detail || data?.errors?.[0]?.title || `Telnyx error ${response.status}`;
            console.error('❌ Telnyx OTP send failed:', errMsg);
            return { success: false, error: errMsg };
        } catch (err: any) {
            console.error('❌ Telnyx OTP request error:', err?.message || err);
            return { success: false, error: err?.message || 'Network error sending SMS' };
        }
    }

    /**
     * Send OTP to phone number using Telnyx (primary) or Twilio (fallback)
     * @param phone - E.164 formatted phone number
     * @param firstName - User's first name for personalization
     * @returns OTP send result with request ID and attempts remaining
     */
    async sendOTP(phone: string, firstName: string): Promise<OTPSendResult> {
        try {
            const otpCode = this.generateOTP();
            const otpSalt = randomBytes(16).toString('hex');
            const otpHash = await this.hashOTP(otpCode, otpSalt);
            const requestId = randomUUID();
            const attemptRef = this.db.collection('otp_attempts').doc(phone);
            const limitRef = this.db.collection('otp_send_limits').doc(phone);
            // Reserve the SMS and store the code atomically before contacting the provider.
            // Resending must not reset the SMS budget or allow concurrent sends to race.
            const rateLimit = await this.db.runTransaction(async (transaction) => {
                const attemptDoc = await transaction.get(attemptRef);
                const limitDoc = await transaction.get(limitRef);
                const now = Date.now();
                const limit = limitDoc.data();
                const result = this.sendLimit(limit, attemptDoc.data() as OTPAttempt | undefined, now);
                if (!result.allowed) return result;
                const inWindow = limit?.windowStart && now - limit.windowStart.toMillis() < 10 * 60 * 1000;
                transaction.set(limitRef, {
                    windowStart: inWindow ? limit.windowStart : Timestamp.fromMillis(now),
                    lastSend: Timestamp.fromMillis(now),
                    sends: (inWindow ? limit.sends : 0) + 1,
                    expiresAt: Timestamp.fromMillis(now + 60 * 60 * 1000),
                });
                transaction.set(attemptRef, {
                    phone, requestId, attempts: 0, lastAttempt: Timestamp.fromMillis(now),
                    lockedUntil: null, createdAt: Timestamp.fromMillis(now),
                    expiresAt: Timestamp.fromMillis(now + 10 * 60 * 1000),
                    successful: false, otpHash, otpSalt,
                });
                return { ...result, attemptsRemaining: result.attemptsRemaining - 1 };
            });

            if (!rateLimit.allowed) {
                return {
                    success: false,
                    requestId: '',
                    expiresIn: 0,
                    attemptsRemaining: 0,
                    error: 'rate_limit_exceeded',
                    lockoutEndsAt: rateLimit.lockoutEndsAt || undefined
                };
            }

            const message = `Hi ${firstName}! Your verification code is: ${otpCode}\n\nThis code expires in 10 minutes.\n\n- Moms Fitness Mojo`;

            // Prefer Telnyx if configured (company primary provider)
            if (process.env.TELNYX_API_KEY && process.env.TELNYX_FROM_NUMBER) {
                const telnyxRes = await this.sendSMSViaTelnyx(phone, message);
                if (!telnyxRes.success) {
                    return {
                        success: false,
                        requestId: '',
                        expiresIn: 0,
                        attemptsRemaining: 0,
                        error: 'service_unavailable'
                    };
                }
            } else if (this.twilioClient && this.twilioPhoneNumber) {
                const result = await this.twilioClient.messages.create({
                    body: message,
                    from: this.twilioPhoneNumber,
                    to: phone,
                });
                console.log(`✅ OTP SMS sent via Twilio. SID: ${result.sid}`);
            } else {
                console.error('❌ Neither Telnyx nor Twilio credentials configured');
                return {
                    success: false,
                    requestId: '',
                    expiresIn: 0,
                    attemptsRemaining: 0,
                    error: 'service_unavailable'
                };
            }

            return {
                success: true,
                requestId,
                expiresIn: 600, // 10 minutes in seconds
                attemptsRemaining: 3
            };
        } catch (error: any) {
            console.error('❌ Error sending OTP:', error);

            // Twilio error codes
            if (error.code === 21211 || error.code === 21614) {
                return {
                    success: false,
                    requestId: '',
                    expiresIn: 0,
                    attemptsRemaining: 0,
                    error: 'invalid_phone'
                };
            }

            return {
                success: false,
                requestId: '',
                expiresIn: 0,
                attemptsRemaining: 0,
                error: 'service_unavailable'
            };
        }
    }

    /**
     * Verify OTP code
     * @param phone - Phone number
     * @param code - 6-digit OTP code
     * @returns Verification result with session token if successful
     */
    async verifyOTP(phone: string, code: string): Promise<OTPVerificationResult> {
        try {
            if (!/^\d{6}$/.test(code)) return { verified: false, error: 'invalid_code', attemptsRemaining: 0 };
            const attemptRef = this.db.collection('otp_attempts').doc(phone);
            return await this.db.runTransaction(async (transaction) => {
                const attemptDoc = await transaction.get(attemptRef);
                if (!attemptDoc.exists) return { verified: false, error: 'invalid_code' as const, attemptsRemaining: 3 };
                const attempt = attemptDoc.data() as OTPAttempt;
                const now = Date.now();
                if (attempt.successful) return { verified: false, error: 'invalid_code' as const, attemptsRemaining: 0 };
                if (attempt.expiresAt.toMillis() <= now) return { verified: false, error: 'expired_code' as const, attemptsRemaining: 0 };
                if (attempt.lockedUntil && attempt.lockedUntil.toMillis() > now) {
                    return { verified: false, error: 'rate_limit_exceeded' as const, attemptsRemaining: 0, lockoutEndsAt: attempt.lockedUntil.toDate() };
                }

                if (attempt.attempts >= 3) return { verified: false, error: 'max_attempts_exceeded' as const, attemptsRemaining: 0 };
                // Accept the previous format only for already-issued codes during their short expiry.
                const digest = attempt.otpSalt ? await this.hashOTP(code, attempt.otpSalt) : createHash('sha256').update(code).digest('hex');
                const valid = attempt.otpHash
                    ? attempt.otpHash.length === digest.length && timingSafeEqual(Buffer.from(attempt.otpHash), Buffer.from(digest))
                    : attempt.otpCode === code;
                if (valid) {
                    transaction.update(attemptRef, { successful: true, attempts: 0, otpCode: null, otpHash: null, otpSalt: null, lastAttempt: Timestamp.now() });
                    return { verified: true };
                }

                const newAttempts = (attempt.attempts || 0) + 1;
                const lockedUntil = newAttempts >= 3 ? Timestamp.fromMillis(now + 10 * 60 * 1000) : null;
                transaction.update(attemptRef, { attempts: newAttempts, lockedUntil, lastAttempt: Timestamp.now() });
                return lockedUntil
                    ? { verified: false, error: 'max_attempts_exceeded' as const, attemptsRemaining: 0, lockoutEndsAt: lockedUntil.toDate() }
                    : { verified: false, error: 'invalid_code' as const, attemptsRemaining: 3 - newAttempts };
            });
        } catch (error: any) {
            console.error('❌ Error verifying OTP:', error);

            return {
                verified: false,
                error: 'invalid_code',
                attemptsRemaining: 0
            };
        }
    }

    /**
     * Check rate limiting for phone number
     * @param phone - Phone number to check
     * @returns Rate limit status
     */
    async checkRateLimit(phone: string): Promise<RateLimitResult> {
        const [attemptDoc, limitDoc] = await Promise.all([
            this.db.collection('otp_attempts').doc(phone).get(),
            this.db.collection('otp_send_limits').doc(phone).get(),
        ]);
        return this.sendLimit(limitDoc.data(), attemptDoc.data() as OTPAttempt | undefined, Date.now());
    }

    /**
     * Clean up expired OTP attempts
     * Called by scheduled function
     */
    async cleanupExpiredAttempts(): Promise<number> {
        const now = Timestamp.now();
        let deleted = 0;
        for (const collection of ['otp_attempts', 'otp_send_limits']) {
            const expiredQuery = await this.db.collection(collection).where('expiresAt', '<', now).limit(500).get();
            if (expiredQuery.empty) continue;
            const batch = this.db.batch();
            expiredQuery.docs.forEach(doc => batch.delete(doc.ref));
            await batch.commit();
            deleted += expiredQuery.size;
        }
        return deleted;
    }
}
