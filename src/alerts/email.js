const nodemailer = require('nodemailer');
const logger = require('../logger');

let transporter = null;

function getTransporter() {
  if (!transporter && process.env.EMAIL_HOST) {
    transporter = nodemailer.createTransport({
      host: process.env.EMAIL_HOST,
      port: parseInt(process.env.EMAIL_PORT, 10) || 587,
      secure: parseInt(process.env.EMAIL_PORT, 10) === 465,
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
      }
    });
  }
  return transporter;
}

/**
 * Build an HTML email body from health check results.
 */
function buildEmailHtml(runResult) {
  const { runId, results, summary, startedAt } = runResult;
  const allGood = summary.down === 0 && summary.degraded === 0;

  const statusColor = allGood ? '#22c55e' : '#ef4444';
  const statusText = allGood ? 'ALL SYSTEMS OPERATIONAL' : `${summary.down} COMPONENT(S) DOWN`;

  const rows = results.map(r => {
    const color = r.status === 'up' ? '#22c55e' : r.status === 'degraded' ? '#f59e0b' : '#ef4444';
    const icon = r.status === 'up' ? '✅' : r.status === 'degraded' ? '⚠️' : '❌';
    return `
      <tr>
        <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${icon} ${r.name}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">
          <span style="color:${color};font-weight:600;text-transform:uppercase;">${r.status}</span>
        </td>
        <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${r.httpCode || '—'}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${r.responseTime ? r.responseTime + 'ms' : '—'}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;color:#6b7280;font-size:12px;">${r.error || '—'}</td>
      </tr>`;
  }).join('');

  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;margin:0;padding:20px;background:#f9fafb;">
  <div style="max-width:700px;margin:0 auto;background:white;border-radius:8px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.1);">

    <!-- Header -->
    <div style="background:${statusColor};padding:20px 24px;color:white;">
      <h1 style="margin:0;font-size:20px;">${statusText}</h1>
      <p style="margin:6px 0 0;opacity:0.9;font-size:14px;">
        ${process.env.APP_NAME || 'VeriDID Healthcheck'} &mdash; ${new Date(startedAt).toLocaleString()}
      </p>
    </div>

    <!-- Summary -->
    <div style="display:flex;padding:16px 24px;gap:24px;border-bottom:1px solid #e5e7eb;">
      <div><strong style="font-size:24px;color:#22c55e;">${summary.up}</strong><br><span style="color:#6b7280;font-size:12px;">UP</span></div>
      <div><strong style="font-size:24px;color:#ef4444;">${summary.down}</strong><br><span style="color:#6b7280;font-size:12px;">DOWN</span></div>
      <div><strong style="font-size:24px;color:#f59e0b;">${summary.degraded}</strong><br><span style="color:#6b7280;font-size:12px;">DEGRADED</span></div>
      <div><strong style="font-size:24px;color:#6b7280;">${summary.total}</strong><br><span style="color:#6b7280;font-size:12px;">TOTAL</span></div>
    </div>

    <!-- Details Table -->
    <table style="width:100%;border-collapse:collapse;font-size:14px;">
      <thead>
        <tr style="background:#f9fafb;">
          <th style="padding:10px 12px;text-align:left;font-weight:600;color:#374151;">Component</th>
          <th style="padding:10px 12px;text-align:left;font-weight:600;color:#374151;">Status</th>
          <th style="padding:10px 12px;text-align:left;font-weight:600;color:#374151;">HTTP</th>
          <th style="padding:10px 12px;text-align:left;font-weight:600;color:#374151;">Latency</th>
          <th style="padding:10px 12px;text-align:left;font-weight:600;color:#374151;">Error</th>
        </tr>
      </thead>
      <tbody>
        ${rows}
      </tbody>
    </table>

    <!-- Footer -->
    <div style="padding:16px 24px;background:#f9fafb;color:#9ca3af;font-size:12px;">
      Run ID: ${runId}
    </div>
  </div>
</body>
</html>`;
}

/**
 * Send health check results via email.
 * Always sends on failures. On all-green, sends a summary (you can make this conditional).
 */
async function sendEmailAlert(runResult) {
  const mailer = getTransporter();
  if (!mailer) {
    logger.warn('Email not configured — skipping email alert');
    return;
  }

  const from = process.env.EMAIL_FROM;
  const to = process.env.EMAIL_TO;
  if (!from || !to) {
    logger.warn('EMAIL_FROM or EMAIL_TO not set — skipping email alert');
    return;
  }

  const allGood = runResult.summary.down === 0 && runResult.summary.degraded === 0;
  const subject = allGood
    ? `✅ [${process.env.APP_NAME || 'Healthcheck'}] All ${runResult.summary.total} components operational`
    : `🚨 [${process.env.APP_NAME || 'Healthcheck'}] ${runResult.summary.down} component(s) DOWN`;

  try {
    await mailer.sendMail({
      from,
      to,
      subject,
      html: buildEmailHtml(runResult)
    });

    logger.info(`Email alert sent to ${to}`);
  } catch (err) {
    logger.error(`Email alert failed: ${err.message}`);
  }
}

module.exports = { sendEmailAlert };
