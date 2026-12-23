"""
The import worker: a small HTTP service the API calls to run queued import jobs.

    POST /run     {"jobId": 12}   Authorization: Bearer <IMPORTER_SECRET>
    GET  /health

Deployed as its own Vercel project (Vercel runs a Flask `app` from app.py as a Python
function); locally it runs in docker compose. Every request except /health must carry
the shared secret, so only the API can start imports.
"""

from __future__ import annotations

import hmac
import logging
import os

import psycopg
from flask import Flask, jsonify, request

from jobs import run_job

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)-7s %(name)s %(message)s")

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 16 * 1024  # requests carry a job id, never the file


def _authorised() -> bool:
    secret = os.environ.get("IMPORTER_SECRET", "")
    if len(secret) < 32:
        return False  # fail closed when the worker is misconfigured
    given = request.headers.get("Authorization", "")
    return hmac.compare_digest(given.encode(), f"Bearer {secret}".encode())


@app.get("/health")
def health():
    return jsonify(status="ok")


@app.post("/run")
def run():
    if not _authorised():
        return jsonify(message="Not authorised."), 401
    body = request.get_json(silent=True) or {}
    job_id = body.get("jobId")
    if not isinstance(job_id, int) or isinstance(job_id, bool) or job_id < 1:
        return jsonify(message="jobId must be a positive integer."), 400

    database_url = os.environ.get("DATABASE_URL")
    if not database_url:
        return jsonify(message="DATABASE_URL is not set."), 503
    with psycopg.connect(database_url, autocommit=True) as conn:
        status = run_job(conn, job_id)
    return jsonify(jobId=job_id, status=status)
