import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { SMS_TEMPLATES, SMS_TYPES } from './smsTemplates';
import { isNotificationTypeEnabled } from './notificationSettings';

const db = getFirestore();

function isDevProject(): boolean {
  const project = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || '';
  return project.endsWith('-dev');
}

/**
 * Send SMS using Telnyx (primary) or Twilio (fallback)
 */
async function sendSMSViaTwilio(phoneNumber: string, message: string): Promise<{ success: boolean; error?: string; sid?: string }> {
  try {
    // 1. Try Telnyx if configured (company primary provider)
    if (process.env.TELNYX_API_KEY && process.env.TELNYX_FROM_NUMBER) {
      const payload: Record<string, string> = {
        from: process.env.TELNYX_FROM_NUMBER,
        to: phoneNumber,
        text: message,
      };
      if (process.env.TELNYX_MESSAGING_PROFILE_ID) {
        payload.messaging_profile_id = process.env.TELNYX_MESSAGING_PROFILE_ID;
      }
      const res = await fetch('https://api.telnyx.com/v2/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${process.env.TELNYX_API_KEY}`,
        },
        body: JSON.stringify(payload),
      });
      const data: any = await res.json().catch(() => ({}));
      if (res.ok && data?.data?.id) {
        console.log(`✅ SMS sent via Telnyx. ID: ${data.data.id}`);
        return { success: true, sid: data.data.id };
      }
      const errMsg = data?.errors?.[0]?.detail || data?.errors?.[0]?.title || `Telnyx error (${res.status})`;
      console.error('❌ Telnyx SMS failed:', errMsg);
      return { success: false, error: errMsg };
    }

    // 2. Fall back to Twilio if configured
    const twilioAccountSid = process.env.TWILIO_ACCOUNT_SID;
    const twilioAuthToken = process.env.TWILIO_AUTH_TOKEN;
    const twilioPhoneNumber = process.env.TWILIO_PHONE_NUMBER;

    if (!twilioAccountSid || !twilioAuthToken || !twilioPhoneNumber) {
      console.error('❌ Neither Telnyx nor Twilio credentials configured');
      return { success: false, error: 'SMS service not configured' };
    }

    const twilio = await import('twilio');
    const client = twilio.default(twilioAccountSid, twilioAuthToken);

    const result = await client.messages.create({
      body: message,
      from: twilioPhoneNumber,
      to: phoneNumber,
    });

    console.log(`✅ SMS sent via Twilio. SID: ${result.sid}`);
    return { success: true, sid: result.sid };
  } catch (error: any) {
    console.error('❌ SMS failed:', error?.message || error);
    return { success: false, error: error?.message || 'Failed to send SMS' };
  }
}

/**
 * Helper function: Send push notification with SMS fallback for admins
 * Strategy: Try push first, if fails or disabled, send SMS
 */
export async function sendAdminNotificationWithFallback(
  adminId: string,
  adminData: any,
  title: string,
  body: string,
  smsMessage: string,
  data?: Record<string, string>,
  notificationType: Parameters<typeof isNotificationTypeEnabled>[0] = 'adminNotifications'
): Promise<void> {
  const enabled = await isNotificationTypeEnabled(notificationType);
  if (!enabled) {
    console.log(`ℹ️ Admin notification disabled (${notificationType}), skipping for ${adminId}`);
    return;
  }
  const fcmToken = adminData?.fcmToken;
  const phoneNumber = adminData?.phoneNumber;
  const pushEnabled = adminData?.notificationPreferences?.pushEnabled !== false; // Default to true if not set
  
  // Try push notification first if enabled and token exists
  if (pushEnabled && fcmToken) {
    try {
      const { getMessaging } = await import('firebase-admin/messaging');
      const messaging = getMessaging();
      await messaging.send({
        token: fcmToken,
        notification: {
          title,
          body,
        },
        data: data || {},
      });
      console.log(`✅ Push notification sent to admin ${adminId}`);
      return; // Success - no need for SMS
    } catch (pushError: any) {
      console.warn(`⚠️ Push notification failed for admin ${adminId}:`, pushError?.message || pushError);
      // Continue to SMS fallback
    }
  }

  // SMS Fallback: Send SMS immediately if push failed or disabled (admins need immediate notification)
  if (phoneNumber) {
    try {
      const result = await sendSMSViaTwilio(phoneNumber, smsMessage);
      if (result.success) {
        console.log(`✅ SMS sent immediately to admin ${adminId} (push ${fcmToken && pushEnabled ? 'failed' : 'disabled'})`);
      } else {
        console.error(`❌ SMS failed for admin ${adminId}:`, result.error);
      }
    } catch (smsError) {
      console.error(`❌ Failed to send SMS for admin ${adminId}:`, smsError);
    }
  } else {
    console.warn(`⚠️ No phone number found for admin ${adminId} - cannot send SMS fallback`);
  }
}

/**
 * Send Waitlist Promotion SMS (Immediate - Time-Sensitive)
 * User needs to confirm attendance within 24 hours
 */
export async function sendWaitlistPromotionSMS(
  userId: string,
  phoneNumber: string,
  eventTitle: string,
  smsEnabled: boolean = true
): Promise<{ success: boolean; error?: string; sid?: string }> {
  const enabled = await isNotificationTypeEnabled('waitlistPromotion');
  if (!enabled) {
    console.log(`ℹ️ Waitlist promotion notifications disabled, skipping SMS for ${userId}`);
    return { success: false, error: 'Disabled by admin' };
  }
  if (!smsEnabled) {
    console.log(`ℹ️ SMS notifications disabled for user ${userId}, skipping waitlist promotion SMS`);
    return { success: false, error: 'SMS disabled by user' };
  }

  if (!phoneNumber) {
    console.warn(`⚠️ No phone number found for user ${userId} - cannot send waitlist promotion SMS`);
    return { success: false, error: 'No phone number' };
  }

  try {
    const message = SMS_TEMPLATES.WAITLIST_PROMOTION(eventTitle);
    const result = await sendSMSViaTwilio(phoneNumber, message);
    
    if (result.success) {
      console.log(`✅ Waitlist promotion SMS sent immediately to ${userId}`);
      return { success: true, sid: result.sid };
    } else {
      console.error(`❌ Waitlist promotion SMS failed for ${userId}:`, result.error);
      return { success: false, error: result.error };
    }
  } catch (error: any) {
    console.error(`❌ Error sending waitlist promotion SMS to ${userId}:`, error);
    return { success: false, error: error?.message || 'Unknown error' };
  }
}

/**
 * Queue Account Approval SMS (5-minute delay for cost-saving)
 * Only sends if user hasn't read the in-app notification
 */
export async function queueAccountApprovalSMS(
  userId: string,
  userName: string,
  phoneNumber: string,
  notificationId: string,
  smsEnabled: boolean = true
): Promise<{ success: boolean; error?: string }> {
  const enabled = await isNotificationTypeEnabled('accountApproval');
  if (!enabled) {
    console.log(`ℹ️ Account approval notifications disabled, skipping SMS for ${userId}`);
    return { success: false, error: 'Disabled by admin' };
  }
  if (!smsEnabled) {
    console.log(`ℹ️ SMS notifications disabled for user ${userId}, skipping account approval SMS`);
    return { success: false, error: 'SMS disabled by user' };
  }

  if (!phoneNumber) {
    console.warn(`⚠️ No phone number found for user ${userId} - cannot queue account approval SMS`);
    return { success: false, error: 'No phone number' };
  }

  try {
    const message = SMS_TEMPLATES.ACCOUNT_APPROVED(userName);

    // Default behavior:
    // - Production: delay to reduce cost + allow in-app read suppression.
    // - Dev: shorter (or zero) delay so testing isn't confusing.
    const defaultDelayMinutes = isDevProject() ? 0 : 5;
    const delayMinutesRaw = process.env.ACCOUNT_APPROVAL_SMS_DELAY_MINUTES;
    const delayMinutes = Number.isFinite(Number(delayMinutesRaw))
      ? Math.max(0, Number(delayMinutesRaw))
      : defaultDelayMinutes;
    const dispatchAt = new Date(Date.now() + delayMinutes * 60 * 1000);
    
    await db.collection('sms_dispatch_queue').add({
      userId,
      phoneNumber,
      message,
      notificationId,
      type: SMS_TYPES.ACCOUNT_APPROVED,
      status: 'pending',
      createdAt: FieldValue.serverTimestamp(),
      dispatchAt: Timestamp.fromDate(dispatchAt),
      meta: {
        delayMinutes,
        project: process.env.GCLOUD_PROJECT || null,
      }
    });

    console.log(`✅ Account approval SMS queued for user ${userId}`, { delayMinutes });
    return { success: true };
  } catch (error: any) {
    console.error(`❌ Failed to queue account approval SMS for user ${userId}:`, error);
    return { success: false, error: error?.message || 'Failed to queue SMS' };
  }
}

/**
 * Send Account Approval SMS immediately.
 * Useful for dev/testing when the scheduled queue delay is undesirable.
 */
export async function sendAccountApprovalSMSNow(
  userId: string,
  userName: string,
  phoneNumber: string,
  smsEnabled: boolean = true
): Promise<{ success: boolean; error?: string; sid?: string }> {
  const enabled = await isNotificationTypeEnabled('accountApproval');
  if (!enabled) {
    console.log(`ℹ️ Account approval notifications disabled, skipping SMS for ${userId}`);
    return { success: false, error: 'Disabled by admin' };
  }
  if (!smsEnabled) {
    console.log(`ℹ️ SMS notifications disabled for user ${userId}, skipping account approval SMS`);
    return { success: false, error: 'SMS disabled by user' };
  }

  if (!phoneNumber) {
    console.warn(`⚠️ No phone number found for user ${userId} - cannot send account approval SMS`);
    return { success: false, error: 'No phone number' };
  }

  try {
    const message = SMS_TEMPLATES.ACCOUNT_APPROVED(userName);
    const result = await sendSMSViaTwilio(phoneNumber, message);
    if (result.success) {
      console.log(`✅ Account approval SMS sent immediately to user ${userId}`);
      return { success: true, sid: result.sid };
    }
    console.error(`❌ Account approval SMS failed for ${userId}:`, result.error);
    return { success: false, error: result.error };
  } catch (error: any) {
    console.error(`❌ Error sending account approval SMS to ${userId}:`, error);
    return { success: false, error: error?.message || 'Unknown error' };
  }
}

/**
 * Send Account Rejection SMS (Immediate - Critical)
 * User needs to know immediately about rejection
 */
export async function sendAccountRejectionSMS(
  userId: string,
  phoneNumber: string,
  rejectionReason: string,
  smsEnabled: boolean = true
): Promise<{ success: boolean; error?: string; sid?: string }> {
  const enabled = await isNotificationTypeEnabled('accountRejection');
  if (!enabled) {
    console.log(`ℹ️ Account rejection notifications disabled, skipping SMS for ${userId}`);
    return { success: false, error: 'Disabled by admin' };
  }
  if (!smsEnabled) {
    console.log(`ℹ️ SMS notifications disabled for user ${userId}, skipping account rejection SMS`);
    return { success: false, error: 'SMS disabled by user' };
  }

  if (!phoneNumber) {
    console.warn(`⚠️ No phone number found for user ${userId} - cannot send account rejection SMS`);
    return { success: false, error: 'No phone number' };
  }

  try {
    const message = SMS_TEMPLATES.ACCOUNT_REJECTED(rejectionReason);
    const result = await sendSMSViaTwilio(phoneNumber, message);
    
    if (result.success) {
      console.log(`✅ Account rejection SMS sent immediately to user ${userId}`);
      return { success: true, sid: result.sid };
    } else {
      console.error(`❌ Failed to send account rejection SMS to user ${userId}:`, result.error);
      return { success: false, error: result.error };
    }
  } catch (error: any) {
    console.error(`❌ Error sending account rejection SMS to user ${userId}:`, error);
    return { success: false, error: error?.message || 'Unknown error' };
  }
}

/**
 * Queue Admin Question SMS (no delay by default)
 * Used in production so the scheduler can apply read-suppression / retries.
 */
export async function queueAdminQuestionSMS(
  userId: string,
  phoneNumber: string,
  notificationId: string,
  smsEnabled: boolean = true
): Promise<{ success: boolean; error?: string }> {
  const enabled = await isNotificationTypeEnabled('adminQuestion');
  if (!enabled) {
    console.log(`ℹ️ Admin question notifications disabled, skipping SMS for ${userId}`);
    return { success: false, error: 'Disabled by admin' };
  }
  if (!smsEnabled) {
    console.log(`ℹ️ SMS notifications disabled for user ${userId}, skipping admin question SMS`);
    return { success: false, error: 'SMS disabled by user' };
  }

  if (!phoneNumber) {
    console.warn(`⚠️ No phone number found for user ${userId} - cannot queue admin question SMS`);
    return { success: false, error: 'No phone number' };
  }

  try {
    const message = SMS_TEMPLATES.ADMIN_QUESTION();
    const dispatchAt = new Date();

    await db.collection('sms_dispatch_queue').add({
      userId,
      phoneNumber,
      message,
      notificationId,
      type: SMS_TYPES.ADMIN_QUESTION,
      status: 'pending',
      createdAt: FieldValue.serverTimestamp(),
      dispatchAt: Timestamp.fromDate(dispatchAt),
      meta: {
        project: process.env.GCLOUD_PROJECT || null,
      },
    });

    console.log(`✅ Admin question SMS queued for user ${userId}`);
    return { success: true };
  } catch (error: any) {
    console.error(`❌ Failed to queue admin question SMS for user ${userId}:`, error);
    return { success: false, error: error?.message || 'Failed to queue SMS' };
  }
}

/**
 * Send Admin Question SMS immediately.
 * Used for dev/testing to avoid waiting for the scheduler.
 */
export async function sendAdminQuestionSMSNow(
  userId: string,
  phoneNumber: string,
  smsEnabled: boolean = true
): Promise<{ success: boolean; error?: string; sid?: string }> {
  const enabled = await isNotificationTypeEnabled('adminQuestion');
  if (!enabled) {
    console.log(`ℹ️ Admin question notifications disabled, skipping SMS for ${userId}`);
    return { success: false, error: 'Disabled by admin' };
  }
  if (!smsEnabled) {
    console.log(`ℹ️ SMS notifications disabled for user ${userId}, skipping admin question SMS`);
    return { success: false, error: 'SMS disabled by user' };
  }

  if (!phoneNumber) {
    console.warn(`⚠️ No phone number found for user ${userId} - cannot send admin question SMS`);
    return { success: false, error: 'No phone number' };
  }

  try {
    const message = SMS_TEMPLATES.ADMIN_QUESTION();
    const result = await sendSMSViaTwilio(phoneNumber, message);
    if (result.success) {
      console.log(`✅ Admin question SMS sent immediately to user ${userId}`);
      return { success: true, sid: result.sid };
    }
    console.error(`❌ Admin question SMS failed for ${userId}:`, result.error);
    return { success: false, error: result.error };
  } catch (error: any) {
    console.error(`❌ Error sending admin question SMS to ${userId}:`, error);
    return { success: false, error: error?.message || 'Unknown error' };
  }
}

