from fastapi import APIRouter

from app.api.v1.endpoints.system import router as system_router
from app.api.v1.endpoints.workspace import router as workspace_router

router = APIRouter()
router.include_router(system_router)
router.include_router(workspace_router)
