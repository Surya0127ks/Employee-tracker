import re

path = r'e:\employee-tracker\backend\app\api\routes\admin.py'
with open(path, 'r') as f:
    content = f.read()

imports_to_replace = '''from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.controllers.auth_controller import (
    to_user_response,
    normalize_email,
    validate_email,
    hash_password,
    login_user as regular_login,
)
from app.core.database import get_db
from app.core.security import create_token
from app.models.user import User
from app.models.screenshot import Screenshot
from app.models.work_session import WorkSession
from app.schemas.auth_schema import AuthResponse, LoginRequest, UserResponse
from pydantic import BaseModel
from typing import Optional
import os'''

new_imports = '''import os
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse
from sqlalchemy import func, cast, Date
from datetime import datetime, timedelta
from sqlalchemy.orm import Session
from pydantic import BaseModel

from app.api.dependencies import get_current_user
from app.controllers.auth_controller import (
    to_user_response,
    normalize_email,
    hash_password,
)
from app.core.database import get_db
from app.core.security import verify_password, create_token
from app.models.user import User
from app.models.screenshot import Screenshot
from app.models.work_session import WorkSession
from app.schemas.auth_schema import AuthResponse, LoginRequest'''

content = content.replace(imports_to_replace, new_imports)

content = re.sub(r'^[ \t]+from fastapi import HTTPException.*\n', '', content, flags=re.MULTILINE)
content = re.sub(r'^[ \t]+from fastapi\.responses import FileResponse.*\n', '', content, flags=re.MULTILINE)
content = re.sub(r'^[ \t]+from sqlalchemy import func, cast, Date.*\n', '', content, flags=re.MULTILINE)
content = re.sub(r'^[ \t]+from datetime import datetime, timedelta.*\n', '', content, flags=re.MULTILINE)
content = re.sub(r'^[ \t]+import os\n', '', content, flags=re.MULTILINE)
content = re.sub(r'^[ \t]+from app\.core\.security import verify_password.*\n', '', content, flags=re.MULTILINE)

with open(path, 'w') as f:
    f.write(content)

