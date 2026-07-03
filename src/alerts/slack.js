const { WebClient } = require('@slack/web-api');
const logger = require('../logger');

let slackClient = null;

function getClient() {
  if (!slackClient && process.env.SLACK_BOT_TOKEN) {
    slackClient = new WebClient(process.env.SLACK_BOT_TOKEN);
  }
  return slackClient;
}

/**
 * Build a rich Slack Block Kit message from health check results.
 */
function buildBlocks(runResult) {
  const { runId, results, summary, startedAt } = runResult;
  const allGood = summary.down === 0 && summary.degraded === 0;

  const emoji = allGood ? ':large_green_circle:' : ':red_circle:';
  const headline = allGood
    ? `${process.env.SLACK_MESSAGE || 'Health check passed'} — All ${summary.total} components operational`
    : `Health Check Alert — ${summary.down} DOWN, ${summary.degraded} DEGRADED out of ${summary.total}`;

  const blocks = [
    {
      type: 'header',
      text: { type: 'plain_text', text: `${emoji} ${headline}`, emoji: true }
    },
    {
      type: 'context',
      elements: [
        { type: 'mrkdwn', text: `*Run ID:* \`${runId}\`  |  *Time:* ${new Date(startedAt).toLocaleString()}` }
      ]
    },
    { type: 'divider' }
  ];

  // Group by status
  const down = results.filter(r => r.status === 'down');
  const degraded = results.filter(r => r.status === 'degraded');
  const up = results.filter(r => r.status === 'up');

  if (down.length > 0) {
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: '*:x: DOWN*\n' + down.map(r =>
          `• *${r.name}* — ${r.error || `HTTP ${r.httpCode}`} _(${r.responseTime}ms)_`
        ).join('\n')
      }
    });
  }

  if (degraded.length > 0) {
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: '*:warning: DEGRADED*\n' + degraded.map(r =>
          `• *${r.name}* — ${r.responseTime}ms response time`
        ).join('\n')
      }
    });
  }

  if (up.length > 0) {
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: '*:white_check_mark: UP*\n' + up.map(r =>
          `• ${r.name} _(${r.responseTime}ms)_`
        ).join('\n')
      }
    });
  }

  blocks.push(
    { type: 'divider' },
    {
      type: 'context',
      elements: [
        { type: 'mrkdwn', text: `_${process.env.APP_NAME || 'VeriDID_Healthcheck'} v${process.env.APP_VERSION || '1.0.0'}_` }
      ]
    }
  );

  return blocks;
}

/**
 * Send health check results to the configured Slack channel.
 */
async function sendSlackAlert(runResult) {
  const client = getClient();
  if (!client) {
    logger.warn('Slack not configured — skipping Slack alert');
    return;
  }

  const channel = process.env.SLACK_CHANNEL;
  if (!channel) {
    logger.warn('SLACK_CHANNEL not set — skipping Slack alert');
    return;
  }

  try {
    const blocks = buildBlocks(runResult);
    const allGood = runResult.summary.down === 0 && runResult.summary.degraded === 0;

    await client.chat.postMessage({
      channel,
      text: allGood
        ? `✅ All ${runResult.summary.total} components are healthy`
        : `🚨 ${runResult.summary.down} component(s) DOWN`,
      blocks
    });

    logger.info(`Slack alert sent to #${channel}`);
  } catch (err) {
    logger.error(`Slack alert failed: ${err.message}`);
  }
}

module.exports = { sendSlackAlert };
