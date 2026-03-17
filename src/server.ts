import express, { Request, Response } from 'express';
import helmet from 'helmet';
import dotenv from 'dotenv';
import { processWebhook } from './processor';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(helmet());
app.use(express.json());

// Basic health check
app.get('/health', (req: Request, res: Response) => {
  res.status(200).json({ status: 'ok', time: new Date().toISOString() });
});

// PagerDuty generic webhook v3 endpoint
app.post('/webhook', async (req: Request, res: Response) => {
  try {
    const payload = req.body;

    // PagerDuty v3 webhooks wrap events in an "event" object
    // Verify it's a valid PagerDuty payload format
    if (!payload || !payload.event) {
      console.warn('Received invalid payload structure.');
      return res.status(400).json({ error: 'Invalid payload structured. Expected PagerDuty v3 webhook.' });
    }

    const event = payload.event;
    console.log(`Received webhook event: ${event.event_type} for incident ${event.data?.id}`);

    // Offload processing so we can return a 202 quickly to PagerDuty
    processWebhook(event).catch(err => {
      console.error('Error processing webhook:', err);
    });

    res.status(202).json({ status: 'accepted' });
  } catch (error) {
    console.error('Failed to handle webhook:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.listen(PORT, () => {
  console.log(`PagerDuty AIOps Webhook handler listening on port ${PORT}`);
});
