import { logger } from './logger';
import { config } from '../config';

/**
 * Mail adapter. No SMTP provider is configured in this repository; when
 * SMTP_URL is absent, messages are written to the structured log (dev only)
 * so flows like password reset can be exercised locally.
 */
export async function sendMail(to: string, subject: string, text: string): Promise<void> {
  if (!config.SMTP_URL) {
    logger.info({ mail: { to, subject, text } }, 'mail (dev log transport – SMTP_URL not configured)');
    return;
  }
  // Integration point: plug nodemailer / provider SDK here once credentials exist.
  logger.warn({ to, subject }, 'SMTP_URL set but no SMTP transport is bundled yet – see DEPLOYMENT.md');
}
