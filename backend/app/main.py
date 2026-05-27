from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import settings
from app.core.database import close_mongo_connection, connect_to_mongo
from app.routes import (
    admin_routes,
    audit_routes,
    auth_routes,
    dms_admin_routes,
    dms_repository_routes,
    document_version_routes,
    document_routes,
    employee_routes,
    procurement_routes,
    retention_routes,
    super_admin_routes,
    transaction_routes,
    workflow_routes,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    await connect_to_mongo()
    yield
    await close_mongo_connection()


app = FastAPI(
    title="Ultrion DMS API",
    description="Enterprise AI Document Management System — Auth service.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _cors_headers_for_request(request: Request) -> dict[str, str]:
    origin = request.headers.get("origin")
    if origin and origin in settings.cors_origins:
        return {
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Credentials": "true",
        }
    return {}


# Normalize every HTTPException into the {success, message} shape used across the API.
@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException) -> JSONResponse:
    detail = exc.detail if isinstance(exc.detail, str) else "Request failed"
    headers = {**_cors_headers_for_request(request), **dict(exc.headers or {})}
    return JSONResponse(
        status_code=exc.status_code,
        content={"success": False, "message": detail},
        headers=headers,
    )


@app.get("/", tags=["Health"])
async def root():
    return {"success": True, "message": "Ultrion DMS API is running", "version": "1.0.0"}


@app.get("/api/health", tags=["Health"])
async def health():
    return {"success": True, "status": "ok"}


app.include_router(auth_routes.router)
app.include_router(super_admin_routes.router)
app.include_router(admin_routes.router)
app.include_router(transaction_routes.router)
app.include_router(document_routes.router)
app.include_router(dms_admin_routes.router)
app.include_router(dms_repository_routes.router)
app.include_router(document_version_routes.router)
app.include_router(procurement_routes.router)
app.include_router(workflow_routes.router)
app.include_router(audit_routes.router)
app.include_router(retention_routes.router)
app.include_router(employee_routes.router)
