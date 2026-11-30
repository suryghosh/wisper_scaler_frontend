FROM python:3.12-slim

WORKDIR /app/backend_and_agents

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

COPY requirements.lock.txt pyproject.toml ./
RUN pip install --no-cache-dir -r requirements.lock.txt numpy && \
    (pip install --no-cache-dir --only-binary :all: pywhispercpp || echo "Optional pywhispercpp wheel unavailable; browser STT fallback remains active")

COPY app ./app

RUN mkdir -p /app/backend_and_agents/data

EXPOSE 8000

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=3)"

CMD ["uvicorn", "app.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000"]
