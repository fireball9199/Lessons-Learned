# Stage 1: Build/Gather static client assets
FROM alpine:3.18 AS client-builder
WORKDIR /build
COPY client/ ./client/

# Stage 2: Runner environment
FROM python:3.11-slim AS runner

# Setup dedicated non-root operator 'appuser' (UID 10001) for container execution security
RUN groupadd -g 10001 appgroup && \
    useradd -u 10001 -g appgroup -m -s /bin/bash appuser

WORKDIR /app

# Ensure we have the data directory created and owned by appuser for persistence
RUN mkdir -p /app/data && chown -R appuser:appgroup /app/data

# Copy backend app code
COPY server/ ./server/

# Copy client assets from stage 1 builder
COPY --from=client-builder /build/client/ ./client/

# Ensure all files inside /app are owned by appuser
RUN chown -R appuser:appgroup /app

# Switch to non-root execution context
USER appuser

# Set environment variables
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    NEXUS_DB_PATH=/app/data/database.db

EXPOSE 8003

# Command to execute
CMD ["python", "server/app.py"]
