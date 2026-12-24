FROM node:24 AS builder
WORKDIR /app
COPY . /app
RUN npm ci
RUN cd packages/graph-editor && npm run build
RUN npm run build

FROM nginx:latest
COPY --from=builder /app/dist /usr/share/nginx/html
RUN rm /etc/nginx/conf.d/default.conf
COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY --chmod=755 scripts/attachments-endpoint.envsh /docker-entrypoint.d/16-attachments-endpoint.envsh
