from .auth import router as auth_router
from .health import router as health_router
from .master_data import router as master_data_router
from .resumes import router as resumes_router

__all__ = [
    "auth_router",
    "health_router",
    "master_data_router",
    "resumes_router",
]
