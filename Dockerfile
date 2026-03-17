FROM node:20-alpine

# Create app directory
WORKDIR /usr/src/app

# Install app dependencies
COPY package*.json ./
RUN npm ci

# Copy application source
COPY . .

# Build TypeScript
RUN npm run build

# Command to run the poller
CMD [ "npm", "run", "start" ]
