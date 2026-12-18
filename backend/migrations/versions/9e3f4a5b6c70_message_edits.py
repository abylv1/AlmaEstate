"""edited flag on chat messages

Revision ID: 9e3f4a5b6c70
Revises: 8d2e3f4a5b60
Create Date: 2026-12-19 02:00:00

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "9e3f4a5b6c70"
down_revision: Union[str, Sequence[str], None] = "8d2e3f4a5b60"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("chat_messages", sa.Column("edited_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("chat_messages", "edited_at")
