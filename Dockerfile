FROM node:24-bookworm-slim
LABEL authors="fsj"

WORKDIR /app

COPY package.json package-lock.json ./

RUN npm ci --registry https://mirrors.cloud.tencent.com/npm/

COPY . .
RUN npm run build
