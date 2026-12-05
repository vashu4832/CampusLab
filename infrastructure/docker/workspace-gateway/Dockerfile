FROM nginx:stable-alpine@sha256:8eb04fe3b385090e9aa02961f77398ad09b6bf33ab07f6669a5bb7acce22c0d3
RUN apk --no-cache upgrade \
    && sed -i '1iworker_shutdown_timeout 1s;' /etc/nginx/nginx.conf
COPY default.conf.template /etc/nginx/templates/default.conf.template


