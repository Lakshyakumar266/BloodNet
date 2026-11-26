# `bloodnet-ml` — Python Numerical Forecasting Engine

Isolated Python 3.12 FastAPI service responsible strictly for deterministic numerical demand forecasting (`24H`, `72H`, `7D` horizons) and time-based evaluation (`MAE`, `RMSE`, `WAPE`, forecast bias).

## Setup & Verification

```powershell
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.txt
.venv/Scripts/python.exe -m pytest tests
.venv/Scripts/python.exe -m ruff check src tests
```

## Run Service

```powershell
.venv/Scripts/python.exe -m uvicorn bloodnet_ml.app:app --app-dir src --host 127.0.0.1 --port 8000
```
