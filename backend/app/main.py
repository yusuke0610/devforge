import os
from contextlib import asynccontextmanager

from dotenv import load_dotenv

load_dotenv()

from fastapi import FastAPI  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402

from .core import env_keys  # noqa: E402
from .core.logging_utils import setup_logging  # noqa: E402
from .core.messages import load_messages  # noqa: E402
from .core.security.csrf import CSRFMiddleware  # noqa: E402
from .core.security.dependencies import limiter  # noqa: E402
from .core.settings import get_cors_origins, get_environment, get_internal_secret  # noqa: E402
from .db.bootstrap import bootstrap  # noqa: E402
from .error_handlers import register_error_handlers  # noqa: E402
from .middleware.internal_secret import InternalSecretMiddleware  # noqa: E402
from .middleware.rate_limit import DefaultRateLimitMiddleware  # noqa: E402
from .middleware.request_id import RequestIDMiddleware  # noqa: E402
from .middleware.security_headers import SecurityHeadersMiddleware  # noqa: E402
from .routers import (  # noqa: E402
    auth_router,
    health_router,
    master_data_router,
    resumes_router,
)


@asynccontextmanager
async def lifespan(_: FastAPI):
    setup_logging()
    load_messages()
    if os.getenv(env_keys.APP_BOOTSTRAPPED, "0") != "1":
        bootstrap()
    yield


app = FastAPI(title="Resume Builder API", lifespan=lifespan)
app.state.limiter = limiter
register_error_handlers(app)

app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(CSRFMiddleware)
app.add_middleware(
    InternalSecretMiddleware,
    secret=get_internal_secret(),
    env=get_environment(),
)
app.add_middleware(DefaultRateLimitMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_cors_origins(),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-CSRF-Token", "X-Request-ID", "X-Internal-Secret"],
)
# RequestIDMiddleware は最後に追加することで最初に実行される（ミドルウェアは逆順）
app.add_middleware(RequestIDMiddleware)

app.include_router(health_router)
app.include_router(auth_router)
app.include_router(resumes_router)
app.include_router(master_data_router)
