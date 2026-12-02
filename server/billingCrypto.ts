import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Server-side AES-256-GCM encryption for optional client Aadhaar numbers.
 * Plain 12-digit Aadhaar values never leave the server; only XXXX-XXXX-1234 masks are returned.
 */
export class BillingAadhaarVault {
  private readonly key: Buffer;

  constructor(configDir: string) {
    const envSecret = process.env.CHAMBER_BILLING_KEY?.trim();
    if (envSecret) {
      this.key = crypto.createHash('sha256').update(envSecret).digest();
      return;
    }

    const keyFile = path.join(configDir, 'billing-aadhaar.key');
    fs.mkdirSync(configDir, { recursive: true });
    if (fs.existsSync(keyFile)) {
      const hex = fs.readFileSync(keyFile, 'utf8').trim();
      if (/^[0-9a-fA-F]{64}$/.test(hex)) {
        this.key = Buffer.from(hex, 'hex');
        return;
      }
    }

    const fresh = crypto.randomBytes(32);
    fs.writeFileSync(keyFile, fresh.toString('hex'), { mode: 0o600 });
    this.key = fresh;
  }

  encryptAadhaar(digits12: string): {
    encrypted: string;
    masked: string;
    hash: string;
  } {
    const clean = String(digits12 || '').replace(/[^\d]/g, '');
    if (!/^\d{12}$/.test(clean)) {
      throw new Error('Aadhaar number must be exactly 12 digits.');
    }
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.key, iv);
    const enc = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();

    return {
      encrypted: `${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`,
      masked: `XXXX-XXXX-${clean.slice(-4)}`,
      hash: crypto.createHmac('sha256', this.key).update(clean).digest('hex'),
    };
  }
}
