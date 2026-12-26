FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app

COPY etl/requirements.txt /app/etl/requirements.txt
COPY ml/requirements.txt /app/ml/requirements.txt
RUN python -m pip install --no-cache-dir -r ml/requirements.txt

COPY etl/ /app/etl/
COPY ml/ /app/ml/
COPY models/unsw_nb15.joblib /app/models/unsw_nb15.joblib

ENV CYBERSHIELD_MODEL_PATH=/app/models/unsw_nb15.joblib
EXPOSE 8001
CMD ["python", "-m", "uvicorn", "ml.api:app", "--host", "0.0.0.0", "--port", "8001"]
