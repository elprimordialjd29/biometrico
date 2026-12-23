FROM node:22-alpine
WORKDIR /app
COPY package.json vercel.json ./
COPY lib ./lib
COPY public ./public
COPY servidor/app.js ./servidor/app.js
ENV DATA_DIR=/datos PORT=3000 HOST=0.0.0.0
CMD ["node", "servidor/app.js"]
