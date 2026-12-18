"""site_settings

Revision ID: 02a0c51e11e0
Revises: 99d8e79e6956
Create Date: 2026-12-17 14:02:11.652296

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "02a0c51e11e0"
down_revision: Union[str, Sequence[str], None] = "99d8e79e6956"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "site_settings",
        sa.Column("id", sa.Integer(), autoincrement=False, nullable=False),
        sa.Column("support_email", sa.String(), nullable=True),
        sa.Column("notice", sa.String(), nullable=True),
        sa.CheckConstraint("id = 1"),
        sa.PrimaryKeyConstraint("id"),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table("site_settings")
