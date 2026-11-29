"""Makes sure the trained model files are present in Backend/Models.

The weights are too large for GitHub (best_convnext_spoilage.pth is 107 MB), so they live on
Hugging Face: https://huggingface.co/ArmanKhan01/SpoilCheck-Models
Any file missing locally is downloaded; files already on disk are used as-is, so a machine that
already has the models never touches the network.

On Render the download runs during the BUILD step (`python -m app.model_store`), so the web
service starts quickly and never downloads while it is short on memory.

Override the repo with the SPOILCHECK_HF_REPO environment variable if needed.
"""
import os
import sys
from pathlib import Path

HF_REPO_ID = os.environ.get("SPOILCHECK_HF_REPO", "ArmanKhan01/SpoilCheck-Models")

# All of these must come from the same training run (see README).
MODEL_FILES = [
    "best_convnext_spoilage.pth",
    "best_ir_model.pth",
    "best_gas_model.pth",
    "best_multimodal_fusion.pth",
    "sensor_scalers.pkl",
    "class_indices.json",
]


SCALERS_JSON = "sensor_scalers.json"


def export_scalers(model_dir: Path) -> None:
    """sensor_scalers.pkl holds two sklearn StandardScalers. Their mean/scale are saved as JSON so the
    server can apply them with numpy and never import scikit-learn (saves ~60 MB of RAM)."""
    import json

    import joblib

    scalers = joblib.load(model_dir / "sensor_scalers.pkl")
    out = {}
    for key in ("temp_scaler", "gas_scaler"):
        sc = scalers[key]
        n = sc.n_features_in_
        out[key] = {
            "mean": sc.mean_.tolist() if sc.with_mean else [0.0] * n,
            "scale": sc.scale_.tolist() if sc.with_std else [1.0] * n,
        }
    (model_dir / SCALERS_JSON).write_text(json.dumps(out, indent=2))


def ensure_models(model_dir: Path, fusion_file: str = "best_multimodal_fusion.pth") -> None:
    model_dir = Path(model_dir)
    model_dir.mkdir(parents=True, exist_ok=True)
    needed = sorted(set(MODEL_FILES) | {fusion_file})
    missing = [f for f in needed if not (model_dir / f).is_file()]

    if missing:
        from huggingface_hub import hf_hub_download

        for name in missing:
            print(f"Downloading {name} from huggingface.co/{HF_REPO_ID} ...", flush=True)
            # local_dir writes the file straight into Models/ (no second copy in the HF cache)
            hf_hub_download(repo_id=HF_REPO_ID, filename=name, local_dir=model_dir,
                            token=os.environ.get("HF_TOKEN"))

    if "sensor_scalers.pkl" in missing or not (model_dir / SCALERS_JSON).is_file():
        export_scalers(model_dir)


if __name__ == "__main__":
    # python -m app.model_store   (run from the Backend folder; used as part of Render's build)
    target = Path(__file__).resolve().parent.parent / "Models"
    ensure_models(target, os.environ.get("SPOILCHECK_FUSION", "best_multimodal_fusion.pth"))
    print(f"Models ready in {target}")
    sys.exit(0)
