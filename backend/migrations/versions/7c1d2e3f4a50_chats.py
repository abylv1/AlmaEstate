"""chats between buyers and sellers

Revision ID: 7c1d2e3f4a50
Revises: 5b7c2e9d4a10
Create Date: 2026-12-19 01:30:00

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "7c1d2e3f4a50"
down_revision: Union[str, Sequence[str], None] = "5b7c2e9d4a10"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "chats",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("property_id", sa.Integer(), nullable=True),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("buyer_id", sa.Integer(), nullable=False),
        sa.Column("seller_id", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("buyer_cleared_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("seller_cleared_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("buyer_read_id", sa.Integer(), server_default="0", nullable=False),
        sa.Column("seller_read_id", sa.Integer(), server_default="0", nullable=False),
        sa.ForeignKeyConstraint(["property_id"], ["properties.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["buyer_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["seller_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("property_id", "buyer_id"),
    )
    op.create_index(op.f("ix_chats_property_id"), "chats", ["property_id"])
    op.create_index(op.f("ix_chats_buyer_id"), "chats", ["buyer_id"])
    op.create_index(op.f("ix_chats_seller_id"), "chats", ["seller_id"])
    op.create_table(
        "chat_messages",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("chat_id", sa.Integer(), nullable=False),
        sa.Column("sender_id", sa.Integer(), nullable=False),
        sa.Column("text", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["chat_id"], ["chats.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["sender_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_chat_messages_chat_id"), "chat_messages", ["chat_id"])
    # Carry the old one-question-one-answer inquiries over into chats.
    op.execute(
        """
        INSERT INTO chats (property_id, title, buyer_id, seller_id, created_at, updated_at)
        SELECT DISTINCT ON (i.property_id, i.author_id)
               i.property_id, left(p.title, 200), i.author_id, p.seller_id, i.created_at, i.created_at
        FROM inquiries i JOIN properties p ON p.id = i.property_id
        WHERE p.seller_id IS NOT NULL AND p.seller_id <> i.author_id
        ORDER BY i.property_id, i.author_id, i.id
        """
    )
    op.execute(
        """
        INSERT INTO chat_messages (chat_id, sender_id, text, created_at)
        SELECT chat_id, sender_id, text, created_at FROM (
            SELECT c.id AS chat_id, i.author_id AS sender_id, i.message AS text,
                   i.created_at, i.id AS iid, 0 AS kind
            FROM inquiries i JOIN chats c ON c.property_id = i.property_id AND c.buyer_id = i.author_id
            UNION ALL
            SELECT c.id, c.seller_id, i.reply, i.created_at + interval '1 second', i.id, 1
            FROM inquiries i JOIN chats c ON c.property_id = i.property_id AND c.buyer_id = i.author_id
            WHERE i.reply IS NOT NULL AND i.reply <> ''
        ) old
        ORDER BY created_at, iid, kind
        """
    )
    op.execute(
        "UPDATE chats SET updated_at = m.last, buyer_read_id = m.top, seller_read_id = m.top FROM "
        "(SELECT chat_id, max(created_at) AS last, max(id) AS top FROM chat_messages GROUP BY chat_id) m "
        "WHERE m.chat_id = chats.id"
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_chat_messages_chat_id"), table_name="chat_messages")
    op.drop_table("chat_messages")
    op.drop_index(op.f("ix_chats_seller_id"), table_name="chats")
    op.drop_index(op.f("ix_chats_buyer_id"), table_name="chats")
    op.drop_index(op.f("ix_chats_property_id"), table_name="chats")
    op.drop_table("chats")
