FROM python:3.10-slim

# Create app directory
WORKDIR /usr/src/app

# Install app dependencies
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# Bundle app source
COPY . .

# Expose server port if doing both poller and webhook via docker
EXPOSE 3000

ENV PYTHONPATH=/usr/src/app

# Set default command to run both or just the poller.
# Here we default to the poller.
CMD [ "python", "src/poller.py" ]
