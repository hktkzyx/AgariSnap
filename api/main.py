from fastapi import FastAPI, Response

app = FastAPI(title="AgariSnap", docs_url=None, redoc_url=None, openapi_url=None)


@app.get("/api/health")
def health(response: Response) -> dict[str, str | bool]:
    """Report process health separately from the availability of the detector."""
    response.headers["Cache-Control"] = "no-store"
    return {"status": "ok", "recognition_ready": False}
