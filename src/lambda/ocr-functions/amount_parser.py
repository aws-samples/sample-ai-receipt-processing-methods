"""
Shared amount parsing utility for OCR functions
Based on the most comprehensive implementation from Textract function
Handles multiple currency formats, decimal separators, and thousands separators
"""

import re
from typing import Optional


def parse_receipt_amount(amount_str: str) -> Optional[float]:
    """
    Parse amount string to float with comprehensive format support
    
    Supports:
    - Multiple currency symbols: $, €, £, ¥, ₹
    - Currency codes: USD, EUR, NOK, GBP, etc.
    - European decimal format: 6,50 → 6.50
    - US decimal format: 6.50
    - Mixed formats: 1.234,56 vs 1,234.56
    - Thousands separators: 1,234.56 or 1.234,56
    
    Args:
        amount_str: Raw amount string from OCR
        
    Returns:
        Parsed float amount or None if parsing fails
    """
    if not amount_str:
        return None
    
    # Remove all non-numeric characters except comma and dot in one pass
    clean_amount = re.sub(r'[^\d,.]', '', amount_str)
    
    if not clean_amount:
        return None
    
    # Count dots and commas to determine format
    dot_count = clean_amount.count('.')
    comma_count = clean_amount.count(',')
    
    if comma_count == 1 and dot_count == 0:
        # European decimal format: 6,50 -> 6.50
        clean_amount = clean_amount.replace(',', '.')
        
    elif dot_count == 1 and comma_count == 0:
        # US decimal format: 6.50 (already correct)
        pass
        
    elif comma_count > 0 and dot_count > 0:
        # Mixed format - determine which is decimal separator
        last_comma_pos = clean_amount.rfind(',')
        last_dot_pos = clean_amount.rfind('.')
        
        if last_comma_pos > last_dot_pos:
            # Comma is decimal separator: 1.234,56
            clean_amount = clean_amount.replace('.', '').replace(',', '.')
        else:
            # Dot is decimal separator: 1,234.56
            clean_amount = clean_amount.replace(',', '')
            
    elif comma_count > 0:
        # Only commas - could be thousands separator or decimal
        if len(clean_amount.split(',')[-1]) <= 2:
            # Last part has 2 or fewer digits - likely decimal separator
            parts = clean_amount.split(',')
            if len(parts) == 2:
                clean_amount = parts[0] + '.' + parts[1]
            else:
                # Multiple commas - remove all (thousands separators)
                clean_amount = clean_amount.replace(',', '')
        else:
            # Remove commas (thousands separators)
            clean_amount = clean_amount.replace(',', '')
    
    try:
        result = round(float(clean_amount), 2)
        return result
    except ValueError:
        return None


