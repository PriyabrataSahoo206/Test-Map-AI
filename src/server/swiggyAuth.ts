import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import nodemailer from 'nodemailer';
import type { NextFunction, Request, Response } from 'express';
import {
  deleteEmailOtp,
  getEmailOtp,
  getUserByUid,
  incrementOtpAttempts,
  saveEmailOtp,
  upsertUser,
} from './swiggyDb.ts';
import type { SwiggyUser } from '../shared/swiggyTypes.ts';

const JWT_SECRET =
  process.env.JWT_SECRET_KEY?.trim() || crypto.randomBytes(32).toString('hex');

interface JwtClaims {
  uid: string;
  email: string;
}

export interface AuthedRequest extends Request {
  authUser?: SwiggyUser;
}

function readFirebaseApiKey(): string | null {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return null;
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { apiKey?: string };
    return cfg.apiKey?.trim() || null;
  } catch {
    return null;
  }
}

export function signSessionToken(user: SwiggyUser): string {
  return jwt.sign({ uid: user.uid, email: user.email } satisfies JwtClaims, JWT_SECRET, {
    expiresIn: '7d',
  });
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

export function optionalAuth(req: AuthedRequest, _res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    next();
    return;
  }
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as JwtClaims;
    const user = getUserByUid(decoded.uid);
    if (user) req.authUser = user;
  } catch {
    // Ignore invalid/expired token for optional routes
  }
  next();
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as JwtClaims;
    const user = getUserByUid(decoded.uid);
    if (!user) {
      res.status(401).json({ error: 'Session not found. Please sign in again.' });
      return;
    }
    req.authUser = user;
    next();
  } catch {
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
  }
}

export async function verifyGoogleFirebaseToken(idToken: string): Promise<{
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string | null;
}> {
  const apiKey = readFirebaseApiKey();
  if (!apiKey) {
    throw new Error('Firebase configuration is missing on the server.');
  }

  const resp = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    }
  );

  if (!resp.ok) {
    throw new Error('Google sign-in token could not be verified.');
  }

  const data = (await resp.json()) as {
    users?: Array<{
      localId?: string;
      email?: string;
      displayName?: string;
      photoUrl?: string;
      emailVerified?: boolean;
    }>;
  };
  const info = data.users?.[0];
  if (!info?.localId || !info?.email) {
    throw new Error('Invalid Firebase identity response.');
  }

  return {
    uid: info.localId,
    email: info.email.toLowerCase(),
    displayName: info.displayName?.trim() || info.email.split('@')[0],
    photoUrl: info.photoUrl || null,
  };
}

function hashOtp(email: string, otp: string): string {
  return crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${email.toLowerCase()}:${otp}`)
    .digest('hex');
}

function cleanEnvValue(value: string | undefined): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export class SmtpDeliveryError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 502, code = 'SMTP_ERROR') {
    super(message);
    this.name = 'SmtpDeliveryError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function parseSmtpHostAndPort(rawHostInput: string, rawPortInput: string): { host: string; port: number } {
  let cleaned = cleanEnvValue(rawHostInput);
  let inferredPort: number | null = null;

  if (/^smtps:\/\//i.test(cleaned)) {
    inferredPort = 465;
  }
  cleaned = cleaned.replace(/^[a-z]+:\/\//i, '').split('/')[0].trim();

  const hostPortMatch = cleaned.match(/^([^:\s]+):(\d{1,5})$/);
  if (hostPortMatch) {
    cleaned = hostPortMatch[1].trim();
    const parsedEmbeddedPort = Number(hostPortMatch[2]);
    if (Number.isInteger(parsedEmbeddedPort) && parsedEmbeddedPort > 0 && parsedEmbeddedPort <= 65535) {
      inferredPort = parsedEmbeddedPort;
    }
  }

  const envPortRaw = Number(cleanEnvValue(rawPortInput));
  const port =
    Number.isInteger(envPortRaw) && envPortRaw > 0 && envPortRaw <= 65535
      ? envPortRaw
      : inferredPort ?? 587;

  return { host: cleaned, port };
}

export async function sendEmailOtpCode(email: string): Promise<{
  sent: boolean;
  sandboxPreview: boolean;
  previewCode?: string;
  message: string;
}> {
  const normalizedEmail = email.trim().toLowerCase();
  const otp = String(crypto.randomInt(100000, 999999));
  const expiresAt = Date.now() + 10 * 60 * 1000;

  const { host: smtpHost, port: smtpPort } = parseSmtpHostAndPort(
    process.env.SMTP_HOST || '',
    process.env.SMTP_PORT || ''
  );
  const smtpUser = cleanEnvValue(process.env.SMTP_USER);
  const rawPass = cleanEnvValue(process.env.SMTP_PASS);
  const isGmailHost =
    /(^|\.)gmail\.com$/i.test(smtpHost) || smtpHost.toLowerCase() === 'smtp.googlemail.com';
  const isSendGridHost = /(^|\.)sendgrid\.net$/i.test(smtpHost);

  // SendGrid SMTP strictly requires auth username to be the literal string "apikey".
  const effectiveSmtpUser = isSendGridHost ? 'apikey' : smtpUser;
  const effectiveSmtpPass = isGmailHost || isSendGridHost ? rawPass.replace(/\s+/g, '') : rawPass;
  const smtpFrom = cleanEnvValue(process.env.SMTP_FROM) || smtpUser;

  saveEmailOtp(normalizedEmail, hashOtp(normalizedEmail, otp), expiresAt);

  if (smtpHost && effectiveSmtpPass && smtpFrom) {
    if (!smtpFrom.includes('@')) {
      deleteEmailOtp(normalizedEmail);
      throw new SmtpDeliveryError(
        'Email OTP is misconfigured: SMTP_FROM must be a verified sender email address (not "apikey"). Update SMTP_FROM in Secrets, or use "Continue with Gmail / Google" above.',
        502,
        'SMTP_CONFIG_ERROR'
      );
    }

    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      requireTLS: smtpPort === 587,
      auth: effectiveSmtpUser
        ? { user: effectiveSmtpUser, pass: effectiveSmtpPass }
        : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
    });

    try {
      await transporter.sendMail({
        from: smtpFrom,
        to: normalizedEmail,
        subject: 'Your TasteMap AI Verification Code',
        text: `Your 6-digit TasteMap AI sign-in code is ${otp}. It expires in 10 minutes.`,
        html: `<div style="font-family:sans-serif;padding:16px"><h2>TasteMap AI Sign-In</h2><p>Your 6-digit verification code is:</p><div style="font-size:28px;font-weight:800;color:#102D2B;letter-spacing:6px">${otp}</div><p style="color:#686B78;font-size:12px">This code expires in 10 minutes.</p></div>`,
      });
    } catch (err) {
      deleteEmailOtp(normalizedEmail);
      const smtpErr = err as { code?: string; responseCode?: number; message?: string };
      const errCode = smtpErr?.code || '';
      const responseCode = smtpErr?.responseCode;
      const keyHint = isSendGridHost
        ? effectiveSmtpPass.startsWith('SG.')
          ? 'sg-prefix'
          : 'non-sg-format'
        : 'standard';
      console.warn(
        `[SMTP] OTP delivery failed via ${smtpHost}:${smtpPort} (code=${errCode || 'unknown'}, responseCode=${responseCode ?? 'none'}, userMode=${effectiveSmtpUser === 'apikey' ? 'apikey' : 'custom'}, keyFormat=${keyHint})`
      );
      if (errCode === 'EDNS' || errCode === 'ENOTFOUND') {
        throw new SmtpDeliveryError(
          `Email OTP could not reach SMTP host "${smtpHost}". Check SMTP_HOST in Secrets (hostname only, without port), or use "Continue with Gmail / Google" above.`,
          502,
          'SMTP_HOST_ERROR'
        );
      }
      if (errCode === 'EAUTH' || responseCode === 535) {
        const providerTip = isSendGridHost
          ? 'SendGrid rejected your API key (SMTP_PASS). Generate a new SendGrid API key with Mail Send permission (starts with "SG.") and save it in Secrets as SMTP_PASS, keeping SMTP_FROM set to a verified sender email — or use "Continue with Gmail / Google" above.'
          : 'The SMTP server rejected SMTP_USER / SMTP_PASS (535 Authentication failed). Update your SMTP credentials (for Gmail use a 16-character App Password, for Brevo use your SMTP login & SMTP key), or use "Continue with Gmail / Google" above.';
        throw new SmtpDeliveryError(
          `Email OTP could not be sent: ${providerTip}`,
          502,
          'SMTP_AUTH_FAILED'
        );
      }
      throw new SmtpDeliveryError(
        'Email OTP delivery failed due to an SMTP connection error. Please try again or use "Continue with Gmail / Google" above.',
        502,
        'SMTP_SEND_FAILED'
      );
    }

    return {
      sent: true,
      sandboxPreview: false,
      message: `A 6-digit verification code was sent to ${normalizedEmail}.`,
    };
  }

  return {
    sent: false,
    sandboxPreview: true,
    previewCode: otp,
    message: 'SMTP is not configured in Secrets — displaying sandbox verification code for preview.',
  };
}

export function verifyEmailOtpCode(email: string, otp: string): { user: SwiggyUser; token: string } {
  const normalizedEmail = email.trim().toLowerCase();
  const record = getEmailOtp(normalizedEmail);
  if (!record) {
    throw new Error('No verification code found. Request a new code.');
  }
  if (Date.now() > record.expires_at) {
    deleteEmailOtp(normalizedEmail);
    throw new Error('Verification code expired. Request a new code.');
  }
  if (record.attempts >= 5) {
    deleteEmailOtp(normalizedEmail);
    throw new Error('Too many invalid attempts. Request a new code.');
  }

  const expected = Buffer.from(record.otp_hash, 'hex');
  const actual = Buffer.from(hashOtp(normalizedEmail, otp.trim()), 'hex');
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    incrementOtpAttempts(normalizedEmail);
    throw new Error('Incorrect verification code.');
  }

  deleteEmailOtp(normalizedEmail);

  const uid = `otp_${crypto.createHash('sha256').update(normalizedEmail).digest('hex').slice(0, 18)}`;
  const displayName = normalizedEmail
    .split('@')[0]
    .replace(/[._-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

  const user = upsertUser({
    uid,
    email: normalizedEmail,
    displayName,
    photoUrl: null,
    authProvider: 'email_otp',
  });
  const token = signSessionToken(user);
  return { user, token };
}
