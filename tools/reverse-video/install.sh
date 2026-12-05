#!/bin/bash
set -e
cd "$(dirname "$0")"
python3 -m venv .venv
.venv/bin/pip install --upgrade pip
.venv/bin/pip install torch --index-url https://download.pytorch.org/whl/cpu
.venv/bin/pip install -r scripts/requirements.txt
.venv/bin/pip install --no-deps rapidocr_onnxruntime
.venv/bin/python -I scripts/doctor.py || true
echo INSTALL_DONE
