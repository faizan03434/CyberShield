import unittest

from ml.runtime import ModelInputError, ModelRuntime
from ml.api import BatchPredictionRequest, PredictionRequest, health, predict, predict_batch
from ml.train_unsw import DEFAULT_MODEL


class ModelRuntimeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.runtime = ModelRuntime(DEFAULT_MODEL)
        categorical_values = {"proto": "tcp", "service": "-", "state": "CON"}
        cls.features = {
            column: categorical_values.get(column, "tcp")
            if column in cls.runtime.categorical_columns
            else 0.0
            for column in cls.runtime.feature_columns
        }

    def test_real_artifact_scores_dataset_row(self):
        result = self.runtime.predict(self.features)
        self.assertIn(result["predicted_label"], (0, 1))
        self.assertGreaterEqual(result["attack_probability"], 0.0)
        self.assertLessEqual(result["attack_probability"], 1.0)
        self.assertEqual(result["decision_threshold"], self.runtime.threshold)
        self.assertEqual(len(self.runtime.feature_columns), 41)

    def test_rejects_missing_features(self):
        incomplete = dict(self.features)
        incomplete.pop(self.runtime.feature_columns[0])
        with self.assertRaises(ModelInputError):
            self.runtime.predict(incomplete)

    def test_rejects_label_or_other_extra_fields(self):
        with_extra = dict(self.features, label=1)
        with self.assertRaises(ModelInputError):
            self.runtime.predict(with_extra)

    def test_rejects_non_numeric_feature(self):
        invalid = dict(self.features)
        invalid["dur"] = "not-a-number"
        with self.assertRaises(ModelInputError):
            self.runtime.predict(invalid)

    def test_http_contract_uses_camel_case_for_dotnet(self):
        status = health()
        self.assertIn("modelVersion", status)
        self.assertEqual(status["featureCount"], 41)
        response = predict(PredictionRequest(features=self.features))
        self.assertIn("predictedLabel", response)
        self.assertIn("attackProbability", response)
        self.assertIn("decisionThreshold", response)
        self.assertIn("modelVersion", response)

    def test_batch_contract_preserves_one_prediction_per_event(self):
        response = predict_batch(BatchPredictionRequest(items=[
            PredictionRequest(features=self.features),
            PredictionRequest(features=self.features),
        ]))
        self.assertEqual(len(response["predictions"]), 2)
        self.assertIn("attackProbability", response["predictions"][0])
        self.assertEqual(
            response["predictions"][0]["modelVersion"],
            response["predictions"][1]["modelVersion"],
        )


if __name__ == "__main__":
    unittest.main()
