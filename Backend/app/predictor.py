"""Loads the four trained models and runs inference with any combination of sensors.

Memory notes (Render free tier = 512 MB): models are built with empty ("meta") parameters (no random
weights allocated) and the saved weights are memory-mapped and assigned directly, so each model exists in
RAM once instead of twice while loading. Torch runs single-threaded (SPOILCHECK_THREADS) to keep
per-thread buffers small.
"""
import json
import os
from contextlib import contextmanager
from pathlib import Path

import numpy as np
import timm
import torch
import torch.nn as nn
import torch.nn.functional as F
from PIL import Image
from torchvision import transforms

from .model_defs import MultimodalFusionNet, StandaloneGasMLP, StandaloneIRModel

GAS_KEYS = ("adc", "rs", "rs_r0", "methane_ppm")
# Below these, the answer is flagged as unsure instead of shown as a confident verdict.
# Calibrated on 60 TR-6 photos (camera only, fusion head): the top fruit's summed probability was
# always >= 0.53 and >= 4x the runner-up fruit. The web tomato photo that was called mango: ~0.4 and ~2x.
FRUIT_CONF_MIN = 0.45     # summed probability of the top fruit (both of its classes)
FRUIT_RATIO_MIN = 3.0     # top fruit must be at least this many times as likely as the second fruit
STATE_MARGIN = 0.15       # spoiled probability within 0.5 ± this = unsure fresh/spoiled

torch.set_num_threads(int(os.environ.get("SPOILCHECK_THREADS", "1")))


class _Scaler:
    """sklearn StandardScaler.transform: (x - mean) / scale."""

    def __init__(self, mean, scale):
        self.mean = np.asarray(mean, dtype=np.float64)
        self.scale = np.asarray(scale, dtype=np.float64)

    def transform(self, x):
        return (np.asarray(x, dtype=np.float64) - self.mean) / self.scale


@contextmanager
def _empty_weights():
    """Build a model without allocating its parameters (like accelerate.init_empty_weights): each
    parameter is moved to the "meta" device as it is registered, buffers stay real. The real weights
    are then assigned with load_state_dict(assign=True)."""
    original = nn.Module.register_parameter

    def register(module, name, param):
        original(module, name, param)
        if param is not None:
            p = module._parameters[name]
            module._parameters[name] = nn.Parameter(p.to("meta"), requires_grad=p.requires_grad)

    nn.Module.register_parameter = register
    try:
        yield
    finally:
        nn.Module.register_parameter = original


def pretty(label: str) -> dict:
    state = "Spoiled" if label.endswith("_Spoiled") else "Not_spoiled"
    variety = label[: -len("_" + state)]
    return {
        "label": label,
        "variety": variety.replace("_", " "),
        "state": "Spoiled" if state == "Spoiled" else "Fresh",
    }


class SpoilCheckPredictor:
    def __init__(self, model_dir: Path, fusion_file: str = "best_multimodal_fusion.pth"):
        self.model_dir = Path(model_dir)
        self.fusion_file = fusion_file
        with open(self.model_dir / "class_indices.json") as f:
            c2i = json.load(f)
        self.classes = [k for k, _ in sorted(c2i.items(), key=lambda kv: kv[1])]
        self.spoiled_mask = torch.tensor([c.endswith("_Spoiled") for c in self.classes])
        self.class_fruit = [pretty(c)["variety"] for c in self.classes]
        self.fruits = sorted(set(self.class_fruit))
        n = len(self.classes)

        # StandardScaler parameters, exported from sensor_scalers.pkl by model_store (no sklearn import)
        with open(self.model_dir / "sensor_scalers.json") as f:
            scalers = json.load(f)
        self.temp_scaler = _Scaler(**scalers["temp_scaler"])
        self.gas_scaler = _Scaler(**scalers["gas_scaler"])

        def load(build, filename):
            state = torch.load(self.model_dir / filename, map_location="cpu", weights_only=True,
                               mmap=os.environ.get("SPOILCHECK_MMAP", "1") == "1")
            with _empty_weights():
                model = build()
            model.load_state_dict(state, strict=True, assign=True)
            return model.eval()

        self.srgb = load(lambda: timm.create_model("convnext_tiny", pretrained=False, num_classes=n),
                         "best_convnext_spoilage.pth")
        self.ir = load(lambda: StandaloneIRModel(n), "best_ir_model.pth")
        self.gas = load(lambda: StandaloneGasMLP(4, n), "best_gas_model.pth")
        self.fusion = load(lambda: MultimodalFusionNet(n), fusion_file)

        # identical to eval_tfms used in training
        self.tfms = transforms.Compose([
            transforms.Resize((224, 224)),
            transforms.ToTensor(),
            transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
        ])

    def _probs(self, logits: torch.Tensor, fruit: str | None = None) -> torch.Tensor:
        """Class probabilities (12,). If the fruit is given, only its fresh/spoiled classes compete."""
        logits = logits.float()
        if fruit:
            keep = torch.tensor([f == fruit for f in self.class_fruit])
            logits = logits.masked_fill(~keep, float("-inf"))
        return F.softmax(logits, dim=1)[0]

    def _summary(self, logits: torch.Tensor, top: int = 3, fruit: str | None = None) -> dict:
        return self._summary_probs(self._probs(logits, fruit), top, fruit)

    def _summary_probs(self, probs: torch.Tensor, top: int = 3, fruit: str | None = None) -> dict:
        if fruit:
            top = min(top, 2)
        k = int(probs.argmax())
        order = torch.argsort(probs, descending=True)[:top].tolist()
        fruit_probs = {f: 0.0 for f in self.fruits}
        for i, f in enumerate(self.class_fruit):
            fruit_probs[f] += float(probs[i])
        fruit_ranked = sorted(fruit_probs.items(), key=lambda kv: kv[1], reverse=True)
        spoiled_p = float(probs[self.spoiled_mask].sum())
        fruit_conf = fruit_ranked[0][1]
        return {
            **pretty(self.classes[k]),
            "confidence": round(float(probs[k]), 4),
            "spoiled_probability": round(spoiled_p, 4),
            "fruit_confidence": round(fruit_conf, 4),
            "fruit_candidates": [{"variety": f, "probability": round(p, 4)} for f, p in fruit_ranked[:3]],
            "unsure_fruit": fruit is None and (fruit_conf < FRUIT_CONF_MIN
                                               or fruit_conf < FRUIT_RATIO_MIN * fruit_ranked[1][1]),
            "unsure_state": abs(spoiled_p - 0.5) < STATE_MARGIN,
            "top": [{**pretty(self.classes[i]), "probability": round(float(probs[i]), 4)} for i in order],
        }

    @torch.inference_mode()
    def predict(self, srgb_imgs: Image.Image | list[Image.Image], ir_img: Image.Image | None = None,
                t_min: float | None = None, t_max: float | None = None, gas: dict | None = None,
                fruit: str | None = None) -> dict:
        """One or more camera photos of the SAME fruit (e.g. different sides) + optional IR and gas.

        Each photo goes through the camera model and the fusion head (with the same IR / gas
        features); the class probabilities are then averaged over the photos for the verdict.
        """
        if fruit is not None and fruit not in self.fruits:
            raise ValueError(f"Unknown fruit '{fruit}'. Choose one of: {', '.join(self.fruits)}")
        if isinstance(srgb_imgs, Image.Image):
            srgb_imgs = [srgb_imgs]
        if not srgb_imgs:
            raise ValueError("At least one camera photo is needed")
        result = {}

        # IR thermal (optional, one reading for the whole fruit)
        use_ir = ir_img is not None
        if use_ir:
            temps = torch.tensor(self.temp_scaler.transform([[t_min, t_max, round(t_max - t_min, 2)]]), dtype=torch.float32)
            e_ir = self.ir(self.tfms(ir_img.convert("RGB")).unsqueeze(0), temps, return_features=True)
            result["ir"] = self._summary(self.ir.head(e_ir), fruit=fruit)
        else:
            e_ir = torch.zeros(1, 544)
            result["ir"] = None

        # methane gas (optional, one reading for the whole fruit)
        use_gas = gas is not None
        if use_gas:
            g = torch.tensor(self.gas_scaler.transform([[gas[k] for k in GAS_KEYS]]), dtype=torch.float32)
            e_gas = self.gas(g, return_features=True)
            result["gas"] = self._summary(self.gas.head(e_gas), fruit=fruit)
        else:
            e_gas = torch.zeros(1, 64)
            result["gas"] = None

        # camera (always on): every photo separately
        cam_probs, fus_probs, views = [], [], []
        for i, img in enumerate(srgb_imgs):
            x = self.tfms(img.convert("RGB")).unsqueeze(0)
            feats = self.srgb.forward_features(x)
            e_srgb = self.srgb.forward_head(feats, pre_logits=True)      # 768-d embedding
            cp = self._probs(self.srgb.forward_head(feats), fruit)
            fp = self._probs(self.fusion(e_srgb, e_ir, e_gas, use_ir=use_ir, use_gas=use_gas), fruit)
            cam_probs.append(cp)
            fus_probs.append(fp)
            v = self._summary_probs(fp, top=1, fruit=fruit)
            views.append({"index": i, "label": v["label"], "variety": v["variety"], "state": v["state"],
                          "confidence": v["confidence"], "spoiled_probability": v["spoiled_probability"]})

        result["camera"] = self._summary_probs(torch.stack(cam_probs).mean(0), fruit=fruit)
        result["fusion"] = self._summary_probs(torch.stack(fus_probs).mean(0), top=5, fruit=fruit)
        result["views"] = views
        # rot is often on one side only: report how many photos on their own look spoiled
        result["views_spoiled"] = sum(v["spoiled_probability"] > 0.5 for v in views)
        result["sensors_used"] = {"camera": True, "ir": use_ir, "gas": use_gas}
        result["fruit_given"] = fruit
        return result

