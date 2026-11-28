const nodemailer = require('nodemailer');

const REQUEST_TIMEOUT_MS = 15_000;

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function buildVerificationHtml(username, verificationCode) {
    const safeUser = escapeHtml(username);
    const safeCode = escapeHtml(verificationCode);
    return `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #333;">Welcome to CyChess!</h2>
        <p>Hi ${safeUser},</p>
        <p>Thank you for registering. Please use the following verification code to complete your registration:</p>
        <div style="background-color: #f4f4f4; padding: 20px; text-align: center; font-size: 32px; font-weight: bold; letter-spacing: 5px; margin: 20px 0;">
          ${safeCode}
        </div>
        <p>This code will expire in 24 hours.</p>
        <p>If you didn't create an account, please ignore this email.</p>
        <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
        <p style="color: #999; font-size: 12px;">CyChess - Online Chess Platform</p>
      </div>
    `;
}

async function sendViaWebhook(email, subject, html, webhookUrl) {
    const resp = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        redirect: 'follow',
        body: JSON.stringify({
            secret: (process.env.MAIL_WEBHOOK_SECRET || '').trim(),
            to: email,
            subject,
            html
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });

    const bodyText = await resp.text().catch(() => '');
    let parsed = null;
    try {
        parsed = bodyText ? JSON.parse(bodyText) : null;
    } catch {
        parsed = null;
    }

    if (!resp.ok || !parsed || parsed.ok !== true) {
        console.error(`Error sending email via webhook (${resp.status}):`, bodyText.slice(0, 300));
        return false;
    }
    return true;
}

async function sendViaBrevo(email, subject, html, apiKey) {
    const senderEmail = (process.env.MAIL_FROM || process.env.MAIL_USERNAME || '').trim();
    if (!senderEmail) {
        console.error('Brevo email error: MAIL_FROM or MAIL_USERNAME is required as the verified sender address.');
        return false;
    }

    const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
            accept: 'application/json',
            'content-type': 'application/json',
            'api-key': apiKey
        },
        body: JSON.stringify({
            sender: { name: 'CyChess', email: senderEmail },
            to: [{ email }],
            subject,
            htmlContent: html
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });

    if (!resp.ok) {
        const bodyText = await resp.text().catch(() => '');
        console.error(`Error sending email via Brevo (${resp.status}):`, bodyText);
        return false;
    }
    return true;
}

async function sendViaResend(email, subject, html, apiKey) {
    const configuredFrom = (process.env.MAIL_FROM || '').trim();
    const mailUser = (process.env.MAIL_USERNAME || '').trim();
    const from = configuredFrom || (mailUser ? `CyChess <${mailUser}>` : 'CyChess <onboarding@resend.dev>');

    const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            from,
            to: [email],
            subject,
            html
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });

    if (!resp.ok) {
        const bodyText = await resp.text().catch(() => '');
        console.error(`Error sending email via Resend (${resp.status}):`, bodyText);
        return false;
    }
    return true;
}

function createSmtpTransporter() {
    const port = parseInt(process.env.SMTP_PORT, 10) || 587;
    return nodemailer.createTransport({
        host: process.env.SMTP_HOST || 'smtp.gmail.com',
        port,
        secure: port === 465,
        connectionTimeout: REQUEST_TIMEOUT_MS,
        greetingTimeout: REQUEST_TIMEOUT_MS,
        socketTimeout: REQUEST_TIMEOUT_MS,
        auth: {
            user: process.env.MAIL_USERNAME,
            pass: process.env.MAIL_PASSWORD
        }
    });
}

async function sendVerificationEmail(email, username, verificationCode) {
    const subject = 'CyChess - Email Verification';
    const html = buildVerificationHtml(username, verificationCode);

    try {
        const webhookUrl = (process.env.MAIL_WEBHOOK_URL || '').trim();
        if (webhookUrl) {
            const ok = await sendViaWebhook(email, subject, html, webhookUrl);
            if (ok) console.log(`Verification email sent via webhook to ${email}`);
            return ok;
        }

        const brevoKey = (process.env.BREVO_API_KEY || '').trim();
        if (brevoKey) {
            const ok = await sendViaBrevo(email, subject, html, brevoKey);
            if (ok) console.log(`Verification email sent via Brevo to ${email}`);
            return ok;
        }

        const resendKey = (process.env.RESEND_API_KEY || '').trim();
        if (resendKey) {
            const ok = await sendViaResend(email, subject, html, resendKey);
            if (ok) console.log(`Verification email sent via Resend to ${email}`);
            return ok;
        }

        const transporter = createSmtpTransporter();
        await transporter.sendMail({
            from: process.env.MAIL_FROM || process.env.MAIL_USERNAME,
            to: email,
            subject,
            html
        });
        console.log(`Verification email sent via SMTP to ${email}`);
        return true;
    } catch (error) {
        console.error('Error sending email:', error);
        return false;
    }
}

module.exports = {
    sendVerificationEmail
};
