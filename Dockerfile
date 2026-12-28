# SMS-Attendance — Portable Production Dockerfile
FROM python:3.11-slim

WORKDIR /app

# Copy application source
COPY server.py ./
COPY backend/ ./backend/
COPY database/ ./database/
COPY public/ ./public/
COPY database.sql ./

# Create persistent storage directories
RUN mkdir -p storage/uploads storage/logs

ENV PORT=8088
EXPOSE 8088

CMD ["python", "-u", "server.py"]
