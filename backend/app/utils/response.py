from fastapi.responses import JSONResponse


def success_response(data: dict | None = None, message: str | None = None, status_code: int = 200) -> JSONResponse:
    payload: dict = {"success": True}
    if message:
        payload["message"] = message
    if data:
        payload.update(data)
    return JSONResponse(status_code=status_code, content=payload)


def error_response(message: str, status_code: int = 400) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={"success": False, "message": message},
    )
