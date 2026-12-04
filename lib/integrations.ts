import 'server-only';

/**
 * Which services have keys. Server only: it reads secret env vars (only to check they exist), so it must
 * never be imported into a 'use client' file. Client code reads NEXT_PUBLIC_ variables only.
 */
export const integrations = {
  sanity: Boolean(process.env.NEXT_PUBLIC_SANITY_PROJECT_ID),
  /** Fellowship and live-banner edits from the admin dashboard write to Sanity with this token */
  sanityWrite: Boolean(process.env.NEXT_PUBLIC_SANITY_PROJECT_ID && process.env.SANITY_API_WRITE_TOKEN),
  supabase: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)),
  supabaseAuth: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)),
  paystack: Boolean(process.env.PAYSTACK_SECRET_KEY),
  youtubeApi: Boolean(process.env.YOUTUBE_API_KEY),
  turnstile: Boolean(process.env.TURNSTILE_SECRET_KEY),
  /** Transactional email: new-message alerts and "you're subscribed" (Resend) */
  resend: Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM),
  /** Brevo delivers the newsletters written in /backoffice/newsletters (transactional API) */
  brevo: Boolean(process.env.BREVO_API_KEY),
  /** Delivery, views and clicks from Brevo's webhook (/api/webhooks/brevo?token=…) */
  brevoWebhook: Boolean(process.env.BREVO_WEBHOOK_SECRET),
  /** Optional: also keep a copy of the subscriber list in a Brevo contact list */
  brevoList: Boolean(process.env.BREVO_API_KEY && process.env.BREVO_LIST_ID),
  /** Image uploads in the newsletter editor */
  cloudinaryUpload: Boolean(process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET),
};
