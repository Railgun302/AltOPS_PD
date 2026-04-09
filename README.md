# PagerDuty AIOps Webhook Handler

This project is a Proof of Concept (PoC) for a PagerDuty AIOps tool. It is a Python application that polls PagerDuty incidents and applies automated rules to group or silence them, acting as an intelligent incident management layer. 

## Features
- **Intelligent Grouping**: Group similar incidents together based on title similarity and custom details (e.g., grouping by node failure cluster IDs).
- **Auto-Silencing/Resolving**: Automatically resolve noisy or flapping incidents (e.g., transient CPU spikes).
- **Service-Specific Rules**: Rules can be tailored to target specific PagerDuty services.
- **SQLite Database**: Stores rules and execution logs locally.

## Prerequisites
- Python (v3.10+ recommended)
- Docker & Docker Compose (optional, for containerized deployment)
- A PagerDuty API Key

## Setup & Local Development

1. **Install dependencies**:
   ```bash
   pip install -r requirements.txt
   ```

2. **Environment Variables**:
   Copy `.env.example` to `.env` and fill in your details:
   ```bash
   cp .env.example .env
   ```
   *Required variables include `PD_API_KEY`, `PD_USER_EMAIL`, and `TARGET_SERVICE_IDS`.*

3. **Database Initialization & Seeding**:
   The application uses SQLite (`aiops.sqlite`). You can seed the database with some default global rules:
   ```bash
   python -m src.seed
   ```

4. **Run the Poller**:
   ```bash
   python -m src.poller
   ```
   Or to run the Flask server:
   ```bash
   python -m src.server
   ```

## Docker Deployment (Recommended)

The application is containerized for easy deployment, using Docker Compose to manage persistent volumes and secrets.

1. **Create the Docker Secret**:
   Create a file named `pd_api_key.txt` in the root directory and paste your PagerDuty API key inside it.
   ```bash
   echo "your_pagerduty_api_key" > pd_api_key.txt
   ```

2. **Configure Environment Variables**:
   Ensure you have a `.env` file with any non-secret configuration (e.g., `TARGET_SERVICE_IDS`, `POLL_INTERVAL_MS`).

3. **Start the Container**:
   ```bash
   docker-compose up -d --build
   ```
   
   *Note: Docker Compose mounts the `./data` directory to persist the SQLite database (`aiops.sqlite`) across container restarts.*
