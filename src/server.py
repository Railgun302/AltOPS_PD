import os
from datetime import datetime
from flask import Flask, request, jsonify
from dotenv import load_dotenv
from .processor import process_webhook

load_dotenv()

app = Flask(__name__)
PORT = int(os.environ.get('PORT', 3000))

@app.route('/health', methods=['GET'])
def health_check():
    return jsonify({
        'status': 'ok',
        'time': datetime.now().isoformat()
    }), 200

@app.route('/webhook', methods=['POST'])
def webhook():
    try:
        payload = request.get_json()
        
        # PagerDuty v3 webhooks wrap events in an "event" object
        if not payload or 'event' not in payload:
            print('Received invalid payload structure.')
            return jsonify({'error': 'Invalid payload structured. Expected PagerDuty v3 webhook.'}), 400
            
        event = payload['event']
        event_type = event.get('event_type')
        incident_id = event.get('data', {}).get('id')
        print(f"Received webhook event: {event_type} for incident {incident_id}")
        
        # In a production python app we might use celery or ThreadPoolExecutor
        # to offload this processing. For this migration, we will process synchronously
        # since express async handlers essentially did it synchronously before sending the response
        # Actually Express sent 202 before promise resolved, so we will use a simple Thread.
        import threading
        t = threading.Thread(target=process_webhook_safe, args=(event,))
        t.start()
        
        return jsonify({'status': 'accepted'}), 202
        
    except Exception as e:
        print(f"Failed to handle webhook: {e}")
        return jsonify({'error': 'Internal server error'}), 500
        
def process_webhook_safe(event):
    try:
        process_webhook(event)
    except Exception as e:
        print(f"Error processing webhook: {e}")

if __name__ == '__main__':
    print(f"PagerDuty AIOps Webhook handler listening on port {PORT}")
    app.run(host='0.0.0.0', port=PORT)
