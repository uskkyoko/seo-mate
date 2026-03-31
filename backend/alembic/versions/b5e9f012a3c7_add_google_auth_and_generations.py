"""add google auth and generations table

Revision ID: b5e9f012a3c7
Revises: 1ae0064b85b4
Create Date: 2026-03-31

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = 'b5e9f012a3c7'
down_revision: Union[str, None] = '1ae0064b85b4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Add new profile + auth columns to users
    op.add_column('users', sa.Column('email', sa.String(), nullable=True))
    op.add_column('users', sa.Column('name', sa.String(), nullable=True))
    op.add_column('users', sa.Column('picture', sa.String(), nullable=True))
    op.add_column('users', sa.Column('created_at', sa.DateTime(), server_default=sa.func.now(), nullable=False))
    op.add_column('users', sa.Column('last_login', sa.DateTime(), nullable=True))
    op.add_column('users', sa.Column('gumroad_sale_id', sa.String(), nullable=True))

    # Migrate data from old misleadingly-named stripe_customer_id to gumroad_sale_id
    op.execute("UPDATE users SET gumroad_sale_id = stripe_customer_id WHERE stripe_customer_id IS NOT NULL")
    op.drop_column('users', 'stripe_customer_id')

    # Create generations history table
    op.create_table(
        'generations',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('user_id', sa.String(), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('created_at', sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.Column('image_url', sa.String(), nullable=True),
        sa.Column('meta_title', sa.String(100), nullable=True),
        sa.Column('meta_description', sa.String(300), nullable=True),
        sa.Column('alt_text', sa.String(200), nullable=True),
        sa.Column('file_name', sa.String(200), nullable=True),
        sa.Column('tags', sa.Text(), nullable=True),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_generations_user_id', 'generations', ['user_id'])
    op.create_index('ix_generations_created_at', 'generations', ['created_at'])


def downgrade() -> None:
    op.drop_index('ix_generations_created_at', table_name='generations')
    op.drop_index('ix_generations_user_id', table_name='generations')
    op.drop_table('generations')

    op.add_column('users', sa.Column('stripe_customer_id', sa.String(), nullable=True))
    op.execute("UPDATE users SET stripe_customer_id = gumroad_sale_id WHERE gumroad_sale_id IS NOT NULL")
    op.drop_column('users', 'gumroad_sale_id')
    op.drop_column('users', 'last_login')
    op.drop_column('users', 'created_at')
    op.drop_column('users', 'picture')
    op.drop_column('users', 'name')
    op.drop_column('users', 'email')
