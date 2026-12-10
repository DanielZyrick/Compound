// Types for the part of web-push (4.x, plain JavaScript with no types of its own)
// that lib/reminders/push.ts uses. @types/web-push describes the older 3.x.
declare module "web-push" {
  export type PushSubscription = { endpoint: string; keys: { p256dh: string; auth: string } };

  export type RequestOptions = {
    vapidDetails?: { subject: string; publicKey: string; privateKey: string };
    /** Seconds the push service keeps the message if the device is offline. */
    TTL?: number;
    /** Milliseconds to wait for the push service. */
    timeout?: number;
    urgency?: "very-low" | "low" | "normal" | "high";
  };

  export function sendNotification(
    subscription: PushSubscription,
    payload?: string | Buffer | null,
    options?: RequestOptions,
  ): Promise<{ statusCode: number; body: string; headers: Record<string, string> }>;

  /** Thrown when the push service answers with an error; statusCode 404 or 410 means the device is gone. */
  export class WebPushError extends Error {
    statusCode: number;
    body: string;
    endpoint: string;
  }

  export function generateVAPIDKeys(): { publicKey: string; privateKey: string };
}
