FROM nginx:alpine
LABEL org.opencontainers.image.source="https://github.com/3moragg/3moragg.github.io"
LABEL org.opencontainers.image.description="3mora's personal website"
COPY . /usr/share/nginx/html
EXPOSE 80
