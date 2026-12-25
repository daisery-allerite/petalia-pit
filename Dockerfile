FROM node:24-alpine
WORKDIR /app
COPY server.cjs Petalia.html ./
COPY photos ./photos
ENV PETALIA_DOCKER=1 PORT=80 PETALIA_DB=/data/petalia.db
RUN mkdir /data
EXPOSE 80
CMD ["node","server.cjs"]
