"""migrate_to_credits_system

Revision ID: 1ae0064b85b4
Revises: 37b43e6feae1
Create Date: 2025-12-02 15:53:13.515438

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '1ae0064b85b4'
down_revision: Union[str, Sequence[str], None] = '37b43e6feae1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # Add credits column
    op.add_column('users', sa.Column('credits', sa.Integer(), nullable=True))
    
    # Migrate data: Convert plan/usage to credits
    # Free users: Give them 5 credits (FREE_CREDITS)
    # Pro users: Give them 5000 credits (PRO_LIMIT) minus their usage
    op.execute("""
        UPDATE users 
        SET credits = CASE 
            WHEN plan = 'free' THEN 5
            WHEN plan = 'pro' THEN GREATEST(0, 5000 - usage)
            ELSE 5
        END
    """)
    
    # Set default for new rows and make it non-nullable
    op.alter_column('users', 'credits', nullable=False, server_default='5')
    
    # Drop old subscription-related columns
    op.drop_column('users', 'plan')
    op.drop_column('users', 'usage')
    op.drop_column('users', 'month')
    op.drop_column('users', 'billing_date')
    op.drop_column('users', 'cancelled_at')


def downgrade() -> None:
    """Downgrade schema."""
    # Re-add old columns
    op.add_column('users', sa.Column('plan', sa.String(length=20), nullable=True))
    op.add_column('users', sa.Column('usage', sa.Integer(), nullable=True))
    op.add_column('users', sa.Column('month', sa.String(length=7), nullable=True))
    op.add_column('users', sa.Column('billing_date', sa.Date(), nullable=True))
    op.add_column('users', sa.Column('cancelled_at', sa.Date(), nullable=True))
    
    # Migrate data back (approximate - credits > 5 means pro, else free)
    op.execute("""
        UPDATE users 
        SET plan = CASE 
            WHEN credits > 5 THEN 'pro'
            ELSE 'free'
        END,
        usage = CASE 
            WHEN credits > 5 THEN GREATEST(0, 5000 - credits)
            ELSE GREATEST(0, 5 - credits)
        END,
        month = strftime('%Y-%m', 'now')
    """)
    
    # Set defaults and make non-nullable
    op.alter_column('users', 'plan', nullable=False, server_default='free')
    op.alter_column('users', 'usage', nullable=False, server_default='0')
    op.alter_column('users', 'month', nullable=False)
    
    # Drop credits column
    op.drop_column('users', 'credits')
