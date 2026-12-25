FROM node:24-alpine AS build
WORKDIR /build
COPY package*.json ./
RUN npm ci || npm install
COPY . ./
RUN npm run build

FROM nginx:1.27-alpine
ENV BACKEND_HOST=backend \
    BACKEND_PORT=3001
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /build/dist /usr/share/nginx/html
EXPOSE 80
