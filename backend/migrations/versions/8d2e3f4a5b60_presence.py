"""presence flag for chat «online» status

Revision ID: 8d2e3f4a5b60
Revises: 7c1d2e3f4a50
Create Date: 2026-12-19 01:50:00

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "8d2e3f4a5b60"
down_revision: Union[str, Sequence[str], None] = "7c1d2e3f4a50"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("away", sa.Boolean(), server_default=sa.text("true"), nullable=False))


def downgrade() -> None:
    op.drop_column("users", "away")
