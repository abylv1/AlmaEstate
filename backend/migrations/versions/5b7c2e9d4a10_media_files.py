"""media_files: photo storage in PostgreSQL for hosting without a disk

Revision ID: 5b7c2e9d4a10
Revises: 02a0c51e11e0
Create Date: 2026-12-18 13:10:00

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "5b7c2e9d4a10"
down_revision: Union[str, Sequence[str], None] = "02a0c51e11e0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "media_files",
        sa.Column("key", sa.String(length=64), nullable=False),
        sa.Column("small", sa.Boolean(), nullable=False),
        sa.Column("data", sa.LargeBinary(), nullable=False),
        sa.PrimaryKeyConstraint("key", "small"),
    )


def downgrade() -> None:
    op.drop_table("media_files")
