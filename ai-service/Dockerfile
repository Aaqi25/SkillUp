FROM python:3.11-slim

WORKDIR /app

# Create non-root user for container hardening (Hugging Face Spaces / Render compatible)
RUN useradd -m -u 1000 appuser

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY main.py .

ENV PYTHONUNBUFFERED=1
ENV ENVIRONMENT=production
ENV PORT=7860

USER appuser
EXPOSE 7860

CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-7860}"]
