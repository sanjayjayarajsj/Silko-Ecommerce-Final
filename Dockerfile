FROM node:22-bookworm-slim AS build

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

ENV NG_CLI_ANALYTICS=false

RUN npm run build -- --configuration production

RUN if [ ! -f dist/seiko/browser/index.html ]; then cp dist/seiko/browser/index.csr.html dist/seiko/browser/index.html; fi

FROM nginx:stable-alpine

COPY nginx.silko.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/seiko/browser/ /usr/share/nginx/html/

EXPOSE 8080
