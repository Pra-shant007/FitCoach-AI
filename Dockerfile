FROM node:24-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY server.js gym.js billing.js extras.js ./
COPY public ./public
RUN apk add --no-cache su-exec
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
CMD ["sh", "-ec", "dir=\"${DATA_DIR:-/app/data}\"; mkdir -p \"$dir\"; chown node:node \"$dir\"; exec su-exec node:node node server.js"]
