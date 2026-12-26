"""Load and validate the trained model artifact for online predictions."""

from __future__ import annotations

import hashlib
from io import BytesIO
import math
from pathlib import Path
from typing import Any, Mapping

import joblib
import pandas as pd


class ModelInputError(ValueError):
    """Raised when an inference request does not match the trained schema."""


class ModelRuntime:
    def __init__(self, artifact_path: Path):
        if not artifact_path.is_file():
            raise FileNotFoundError(f"Model artifact not found: {artifact_path}")
        artifact_bytes = artifact_path.read_bytes()
        artifact = joblib.load(BytesIO(artifact_bytes))
        required = {"estimator", "threshold", "positive_label", "feature_columns"}
        missing = required - artifact.keys()
        if missing:
            raise ValueError(f"Model artifact missing fields: {sorted(missing)}")

        self.estimator = artifact["estimator"]
        self.threshold = float(artifact["threshold"])
        self.positive_label = int(artifact["positive_label"])
        self.feature_columns = list(artifact["feature_columns"])
        self.numeric_columns = set(artifact.get("numeric_columns", []))
        self.categorical_columns = set(artifact.get("categorical_columns", []))
        if not 0.0 <= self.threshold <= 1.0:
            raise ValueError("Model threshold must be between 0 and 1")
        if not self.feature_columns:
            raise ValueError("Model artifact has no input features")
        if self.numeric_columns | self.categorical_columns != set(self.feature_columns):
            raise ValueError("Model artifact feature types do not match its feature list")
        self.model_version = hashlib.sha256(artifact_bytes).hexdigest()[:16]

    def predict(self, features: Mapping[str, Any]) -> dict[str, Any]:
        return self.predict_many([features])[0]

    def predict_many(self, items: list[Mapping[str, Any]]) -> list[dict[str, Any]]:
        if not items:
            raise ModelInputError("at least one feature row is required")
        rows = [self._validate_features(features) for features in items]
        frame = pd.DataFrame(rows, columns=self.feature_columns)
        probabilities = self.estimator.predict_proba(frame)[:, self.positive_label]
        return [
            {
                "predicted_label": int(float(probability) >= self.threshold),
                "attack_probability": float(probability),
                "decision_threshold": self.threshold,
                "model_version": self.model_version,
            }
            for probability in probabilities
        ]

    def _validate_features(self, features: Mapping[str, Any]) -> dict[str, Any]:
        provided = set(features)
        expected = set(self.feature_columns)
        missing = sorted(expected - provided)
        extra = sorted(provided - expected)
        if missing or extra:
            details = []
            if missing:
                details.append(f"missing features: {', '.join(missing)}")
            if extra:
                details.append(f"unexpected features: {', '.join(extra)}")
            raise ModelInputError("; ".join(details))

        row: dict[str, Any] = {}
        for column in self.feature_columns:
            value = features[column]
            if value is not None and column in self.numeric_columns:
                if isinstance(value, bool) or not isinstance(value, (int, float)):
                    raise ModelInputError(f"feature '{column}' must be numeric or null")
                if not math.isfinite(float(value)):
                    raise ModelInputError(f"feature '{column}' must be finite")
            if value is not None and column in self.categorical_columns and not isinstance(value, str):
                raise ModelInputError(f"feature '{column}' must be text or null")
            row[column] = value

        return row
