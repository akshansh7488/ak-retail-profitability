FROM node:22-bookworm-slim AS node
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
FROM python:3.13-slim-bookworm
COPY --from=node /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY --from=node /app/node_modules ./node_modules
COPY package.json ./
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY accounts accounts
COPY dist dist
COPY manage.py ./
CMD ["sh", "-c", "python manage.py migrate --noinput && exec gunicorn accounts.wsgi:application --bind 0.0.0.0:${PORT:-8000} --workers 2"]
