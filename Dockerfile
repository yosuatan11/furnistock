FROM alpine:3.21
RUN apk add --no-cache ca-certificates tzdata
ENV TZ=Asia/Jakarta
WORKDIR /app
COPY furnistock /app/furnistock
EXPOSE 8080
ENTRYPOINT ["/app/furnistock"]
