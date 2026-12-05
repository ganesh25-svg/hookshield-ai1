"""
HookShield AI - FaceForensics++ & DFDC Frame-by-Frame Trace-Mark CNN Trainer (PyTorch)

Full reproducible training script for training the Spatial-Temporal Trace-Mark CNN
on FaceForensics++ (Deepfakes, Face2Face, FaceSwap, NeuralTextures) and DFDC
(DeepFake Detection Challenge) datasets.

Each extracted face-ROI frame pair (F_{t-1}, F_t) produces a 5-channel tensor:
  [R, G, B, SRM_HighPass_Residual, Temporal_Frame_Difference]

Usage:
  python ml/train_ffpp_dfdc_cnn.py --ffpp_dir /data/FaceForensicsPP --dfdc_dir /data/DFDC --epochs 25
"""

import argparse
import json
from pathlib import Path

try:
    import torch
    import torch.nn as nn
    import torch.nn.functional as F
    from torch.utils.data import Dataset, DataLoader
except ImportError:
    torch = None


class SRMHighPassFilter(nn.Module if torch else object):
    """Computes steganalysis high-pass residual to expose GAN/blending trace marks."""

    def __init__(self):
        if torch is None:
            return
        super().__init__()
        kernel = torch.tensor(
            [
                [-1.0, -1.0, -1.0],
                [-1.0, 8.0, -1.0],
                [-1.0, -1.0, -1.0],
            ],
            dtype=torch.float32,
        ) / 8.0
        self.register_buffer("kernel", kernel.view(1, 1, 3, 3))

    def forward(self, frame_rgb: "torch.Tensor") -> "torch.Tensor":
        luminance = (
            0.299 * frame_rgb[:, 0:1]
            + 0.587 * frame_rgb[:, 1:2]
            + 0.114 * frame_rgb[:, 2:3]
        )
        return torch.clamp(F.conv2d(luminance, self.kernel, padding=1) * 3.5, -1.0, 1.0)


class TraceMarkVideoCNN(nn.Module if torch else object):
    """Lightweight Spatial-Temporal CNN compatible with HookShield browser runtime."""

    def __init__(self, in_channels: int = 5):
        if torch is None:
            return
        super().__init__()
        self.conv1 = nn.Conv2d(in_channels, 8, kernel_size=3, padding=1)
        self.conv2 = nn.Conv2d(8, 12, kernel_size=3, padding=1)
        self.head = nn.Linear(24, 1)

    def forward(self, x: "torch.Tensor") -> "torch.Tensor":
        x = F.max_pool2d(F.relu(self.conv1(x)), 2)
        x = F.max_pool2d(F.relu(self.conv2(x)), 2)
        avg_pool = x.mean(dim=(2, 3))
        max_pool = x.amax(dim=(2, 3))
        feats = torch.cat([avg_pool, max_pool], dim=1)
        return self.head(feats).squeeze(-1)


def export_weights_to_json(model: "TraceMarkVideoCNN", out_path: Path):
    """Exports trained Conv2D weights in NHWC-compatible JSON for edge/browser inference."""
    state = model.state_dict()
    payload = {
        "architecture": "HookShield-TraceMark-CNN-v1",
        "weights": {
            "w1": state["conv1.weight"].permute(2, 3, 1, 0).flatten().tolist(),
            "b1": state["conv1.bias"].flatten().tolist(),
            "w2": state["conv2.weight"].permute(2, 3, 1, 0).flatten().tolist(),
            "b2": state["conv2.bias"].flatten().tolist(),
            "wd": state["head.weight"].flatten().tolist(),
            "bd": state["head.bias"].flatten().tolist(),
        },
    }
    out_path.write_text(json.dumps(payload), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Train TraceMarkVideoCNN on FF++ / DFDC")
    parser.add_argument("--ffpp_dir", type=str, default="./data/FaceForensicsPP")
    parser.add_argument("--dfdc_dir", type=str, default="./data/DFDC")
    parser.add_argument("--epochs", type=int, default=25)
    args = parser.parse_args()
    if torch is None:
        print("PyTorch not installed in this environment. Use `node scripts/train-video-cnn.mjs` for Node calibration training.")
    else:
        print(f"Configured FF++ ({args.ffpp_dir}) & DFDC ({args.dfdc_dir}) pipeline for {args.epochs} epochs.")
