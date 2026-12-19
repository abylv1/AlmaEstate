"""cache of OpenStreetMap points of interest near flats

Revision ID: af4a5b6c7d80
Revises: 9e3f4a5b6c70
Create Date: 2026-12-19 12:00:00

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "af4a5b6c7d80"
down_revision: Union[str, Sequence[str], None] = "9e3f4a5b6c70"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "nearby_cache",
        sa.Column("key", sa.String(), primary_key=True),
        sa.Column("data", postgresql.JSONB(), nullable=False),
        sa.Column("fetched_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("nearby_cache")
