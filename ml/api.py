"""Internal HTTP service for the CyberShield UNSW-NB15 model."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from .runtime import ModelInputError, ModelRuntime


ROOT = Path(__file__).resolve().parents[1]
MODEL_PATH = Path(os.getenv("CYBERSHIELD_MODEL_PATH", ROOT / "models" / "unsw_nb15.joblib"))
runtime = ModelRuntime(MODEL_PATH)
app = FastAPI(title="CyberShield Model Service", version="1.0.0")


class PredictionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    features: dict[str, Any] = Field(description="Feature values matching the model artifact schema")


class BatchPredictionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    items: list[PredictionRequest] = Field(min_length=1, max_length=256)


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "ready": True,
        "modelVersion": runtime.model_version,
        "threshold": runtime.threshold,
        "featureCount": len(runtime.feature_columns),
    }


@app.post("/predict")
def predict(request: PredictionRequest) -> dict[str, Any]:
    try:
        result = runtime.predict(request.features)
        return {
            "predictedLabel": result["predicted_label"],
            "attackProbability": result["attack_probability"],
            "decisionThreshold": result["decision_threshold"],
            "modelVersion": result["model_version"],
        }
    except ModelInputError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/predict-batch")
def predict_batch(request: BatchPredictionRequest) -> dict[str, Any]:
    try:
        results = runtime.predict_many([item.features for item in request.items])
        return {
            "predictions": [
                {
                    "predictedLabel": result["predicted_label"],
                    "attackProbability": result["attack_probability"],
                    "decisionThreshold": result["decision_threshold"],
                    "modelVersion": result["model_version"],
                }
                for result in results
            ]
        }
    except ModelInputError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
