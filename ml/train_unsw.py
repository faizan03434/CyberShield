"""Train and evaluate a binary UNSW-NB15 intrusion classifier.

Uses the dataset's supplied train/test files. ``label`` is the target;
``attack_cat`` and the row ``id`` are excluded from model inputs to avoid
label leakage and dataset-order shortcuts.
"""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

import joblib
import pandas as pd
import sklearn
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.metrics import (accuracy_score, classification_report,
                             confusion_matrix, f1_score, precision_score,
                             precision_recall_curve, recall_score, roc_auc_score)
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder
from sklearn.model_selection import train_test_split


ROOT = Path(__file__).resolve().parents[1]
# The local copies have the canonical UNSW row counts under opposite filenames:
# 175,341 rows are in testing-set.csv and 82,332 rows are in training-set.csv.
DEFAULT_TRAIN = ROOT / "data" / "unsw" / "UNSW_NB15_testing-set.csv"
DEFAULT_TEST = ROOT / "data" / "unsw" / "UNSW_NB15_training-set.csv"
DEFAULT_MODEL = ROOT / "models" / "unsw_nb15.joblib"
DEFAULT_METRICS = ROOT / "models" / "unsw_nb15_metrics.json"
TARGET = "label"
# ``rate`` is present in the compact train/test files but not in the raw UNSW
# flow files used by ETL, so omit it to keep online inference schema-compatible.
DROP_FROM_FEATURES = {"id", "attack_cat", TARGET, "rate"}


def read_dataset(path: Path) -> tuple[pd.DataFrame, pd.Series]:
    if not path.is_file():
        raise FileNotFoundError(f"Dataset not found: {path}")

    frame = pd.read_csv(path, low_memory=False)
    frame.columns = [str(column).strip().lstrip("\ufeff") for column in frame.columns]
    if TARGET not in frame.columns:
        raise ValueError(f"Expected target column '{TARGET}' in {path}")

    labels = pd.to_numeric(frame.pop(TARGET), errors="coerce")
    valid = labels.isin([0, 1])
    frame = frame.loc[valid].copy()
    labels = labels.loc[valid].astype("int8")
    frame = frame.drop(columns=[c for c in DROP_FROM_FEATURES if c in frame.columns])

    categorical = frame.select_dtypes(include=["object", "category", "string"]).columns.tolist()
    numeric = [column for column in frame.columns if column not in categorical]
    for column in numeric:
        frame[column] = pd.to_numeric(frame[column], errors="coerce")
    frame.replace([float("inf"), float("-inf")], pd.NA, inplace=True)
    return frame, labels


def build_pipeline(categorical: list[str], numeric: list[str]) -> Pipeline:
    preprocess = ColumnTransformer(
        transformers=[
            ("numeric", SimpleImputer(strategy="median"), numeric),
            (
                "categorical",
                Pipeline(
                    [
                        ("imputer", SimpleImputer(strategy="most_frequent")),
                        ("onehot", OneHotEncoder(handle_unknown="ignore")),
                    ]
                ),
                categorical,
            ),
        ],
        remainder="drop",
    )
    classifier = RandomForestClassifier(
        n_estimators=160,
        min_samples_leaf=2,
        max_features="sqrt",
        class_weight="balanced_subsample",
        random_state=42,
        n_jobs=-1,
    )
    return Pipeline([("preprocess", preprocess), ("classifier", classifier)])


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--train", type=Path, default=DEFAULT_TRAIN)
    parser.add_argument("--test", type=Path, default=DEFAULT_TEST)
    parser.add_argument("--model-out", type=Path, default=DEFAULT_MODEL)
    parser.add_argument("--metrics-out", type=Path, default=DEFAULT_METRICS)
    args = parser.parse_args()

    train_x, train_y = read_dataset(args.train)
    test_x, test_y = read_dataset(args.test)
    if list(train_x.columns) != list(test_x.columns):
        raise ValueError("Training and testing feature columns do not match")

    categorical = train_x.select_dtypes(include=["object", "category", "string"]).columns.tolist()
    numeric = [column for column in train_x.columns if column not in categorical]
    fit_x, validation_x, fit_y, validation_y = train_test_split(
        train_x,
        train_y,
        test_size=0.20,
        random_state=42,
        stratify=train_y,
    )
    model = build_pipeline(categorical, numeric)
    model.fit(fit_x, fit_y)

    validation_probabilities = model.predict_proba(validation_x)[:, 1]
    val_precision, val_recall, thresholds = precision_recall_curve(
        validation_y, validation_probabilities
    )
    val_f1 = 2 * val_precision[:-1] * val_recall[:-1] / (
        val_precision[:-1] + val_recall[:-1] + 1e-12
    )
    best_index = int(val_f1.argmax())
    tuned_threshold = float(thresholds[best_index])

    probabilities = model.predict_proba(test_x)[:, 1]
    default_predictions = (probabilities >= 0.5).astype("int8")
    tuned_predictions = (probabilities >= tuned_threshold).astype("int8")
    metrics = {
        "dataset": "UNSW-NB15",
        "target": TARGET,
        "positive_class": "attack",
        "trained_at_utc": datetime.now(timezone.utc).isoformat(),
        "train_file": args.train.name,
        "test_file": args.test.name,
        "split_note": "Local CSV contents have canonical train/test row counts under opposite filenames.",
        "train_rows": int(len(fit_y)),
        "validation_rows": int(len(validation_y)),
        "test_rows": int(len(test_y)),
        "feature_count": int(len(train_x.columns)),
        "features": list(train_x.columns),
        "excluded_columns": sorted(DROP_FROM_FEATURES),
        "sklearn_version": sklearn.__version__,
        "model": "RandomForestClassifier",
        "random_state": 42,
        "threshold_objective": "maximize attack-class F1 on stratified validation split",
        "default_threshold": 0.5,
        "tuned_threshold": tuned_threshold,
        "validation_f1_at_tuned_threshold": float(val_f1[best_index]),
        "accuracy_at_default_threshold": float(accuracy_score(test_y, default_predictions)),
        "precision_attack_at_default_threshold": float(precision_score(test_y, default_predictions, zero_division=0)),
        "recall_attack_at_default_threshold": float(recall_score(test_y, default_predictions, zero_division=0)),
        "f1_attack_at_default_threshold": float(f1_score(test_y, default_predictions, zero_division=0)),
        "accuracy": float(accuracy_score(test_y, tuned_predictions)),
        "precision_attack": float(precision_score(test_y, tuned_predictions, zero_division=0)),
        "recall_attack": float(recall_score(test_y, tuned_predictions, zero_division=0)),
        "f1_attack": float(f1_score(test_y, tuned_predictions, zero_division=0)),
        "roc_auc": float(roc_auc_score(test_y, probabilities)),
        "confusion_matrix_default_labels_0_1": confusion_matrix(test_y, default_predictions, labels=[0, 1]).tolist(),
        "confusion_matrix_labels_0_1": confusion_matrix(test_y, tuned_predictions, labels=[0, 1]).tolist(),
        "classification_report": classification_report(
            test_y, tuned_predictions, target_names=["normal", "attack"], output_dict=True,
            zero_division=0,
        ),
    }

    args.model_out.parent.mkdir(parents=True, exist_ok=True)
    args.metrics_out.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(
        {
            "estimator": model,
            "threshold": tuned_threshold,
            "positive_label": 1,
            "feature_columns": list(train_x.columns),
            "numeric_columns": numeric,
            "categorical_columns": categorical,
        },
        args.model_out,
        compress=3,
    )
    args.metrics_out.write_text(json.dumps(metrics, indent=2) + "\n", encoding="utf-8")

    print(f"Trained rows: {metrics['train_rows']:,}; test rows: {metrics['test_rows']:,}")
    print(f"Validation rows: {metrics['validation_rows']:,}")
    print(f"Tuned threshold (validation F1): {metrics['tuned_threshold']:.6f}")
    print(f"Default 0.5 — precision: {metrics['precision_attack_at_default_threshold']:.4f}; recall: {metrics['recall_attack_at_default_threshold']:.4f}; F1: {metrics['f1_attack_at_default_threshold']:.4f}")
    print(f"Accuracy: {metrics['accuracy']:.4f}")
    print(f"Attack precision: {metrics['precision_attack']:.4f}")
    print(f"Attack recall: {metrics['recall_attack']:.4f}")
    print(f"Attack F1: {metrics['f1_attack']:.4f}")
    print(f"ROC AUC: {metrics['roc_auc']:.4f}")
    print(f"Confusion matrix at tuned threshold [[TN, FP], [FN, TP]]: {metrics['confusion_matrix_labels_0_1']}")
    print(f"Model saved: {args.model_out}")
    print(f"Metrics saved: {args.metrics_out}")


if __name__ == "__main__":
    main()
