"""
Shared date parsing utility for OCR functions
Combines the best features from all OCR implementations:
- Regex patterns for flexible matching
- Multiple strptime formats for exact matching
- European date format preference
- Comprehensive fallback logic
"""

import re
from datetime import datetime
from typing import Optional


def parse_receipt_date(date_str: str) -> Optional[str]:
    """
    Parse receipt date string to ISO format (YYYY-MM-DD) with comprehensive format support
    
    Args:
        date_str: Raw date string from OCR/receipt
        
    Returns:
        ISO formatted date string (YYYY-MM-DD) or None if parsing fails
    """
    if not date_str:
        return None
    
    # print(f"Parsing date: '{date_str}'")
    
    # First try exact format matching (fast path)
    iso_date = _try_strptime_formats(date_str)
    if iso_date:
        return iso_date
    
    # Then try regex pattern matching (flexible path)
    iso_date = _try_regex_patterns(date_str)
    if iso_date:
        return iso_date
    
    # print(f"No date pattern matched for: '{date_str}'")
    return None


def _try_strptime_formats(date_str: str) -> Optional[str]:
    """Try exact format matching using strptime (from BDA implementation)"""
    
    # Exact formats that BDA and other OCR might return
    date_formats = [
        '%Y-%m-%d',           # 2025-09-12 (ISO format)
        '%d/%m/%Y',           # 12/09/2025 (European)
        '%m/%d/%Y',           # 09/12/2025 (US)
        '%d-%m-%Y',           # 12-09-2025
        '%d.%m.%Y',           # 12.09.2025 (German/European)
        '%d %B %Y',           # 12 September 2025
        '%d %b %Y',           # 12 Sep 2025
        '%B %d, %Y',          # September 12, 2025
        '%b %d, %Y',          # Sep 12, 2025
        '%d/%m/%y',           # 12/09/25 (2-digit year)
        '%m/%d/%y',           # 09/12/25 (2-digit year)
        '%d.%m.%y',           # 12.09.25 (2-digit year)
    ]
    
    for date_format in date_formats:
        try:
            date_obj = datetime.strptime(date_str.strip(), date_format)
            result = date_obj.strftime('%Y-%m-%d')
            # print(f"Successfully parsed with format '{date_format}': '{date_str}' -> '{result}'")
            return result
        except ValueError:
            continue
    
    return None


def _try_regex_patterns(date_str: str) -> Optional[str]:
    """Try flexible pattern matching using regex (from Textract implementation)"""
    
    # Regex patterns for flexible matching - ordered by specificity (most specific first)
    # IMPORTANT: 4-digit year patterns MUST come before 2-digit year patterns
    # to avoid matching only the first 2 digits of a 4-digit year
    patterns = [
        r'(\d{1,2})\.(\d{1,2})\.(\d{4})\s+kl\.',  # DD.MM.YYYY kl. (Norwegian with time) - most specific
        r'(\d{1,2})\.(\d{1,2})\.(\d{4})',  # DD.MM.YYYY (German/European format)
        r'(\d{1,2})/(\d{1,2})/(\d{4})',  # DD/MM/YYYY or MM/DD/YYYY
        r'(\d{4})-(\d{1,2})-(\d{1,2})',  # YYYY-MM-DD (ISO format)
        r'(\d{1,2})-(\d{1,2})-(\d{4})',  # DD-MM-YYYY or MM-DD-YYYY
        r'(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})',  # DD Month YYYY
        r'(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),?\s+(\d{4})',  # Month DD, YYYY
        r'(\d{1,2})\.(\d{1,2})\.(\d{2})',  # DD.MM.YY (2-digit year) - after 4-digit patterns
        r'(\d{1,2})/(\d{1,2})/(\d{2})',   # DD/MM/YY or MM/DD/YY (2-digit year) - after 4-digit patterns
    ]
    
    for pattern in patterns:
        match = re.search(pattern, date_str, re.IGNORECASE)
        if match:
            groups = match.groups()
            
            # Handle text-based dates with month names
            if any(month in match.group(0).lower() for month in ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']):
                result = _parse_text_date(groups)
                if result:
                    return result
                    
            elif len(groups[0]) == 4:  # Year first (YYYY-MM-DD)
                year, month, day = groups
                # print(f"ISO format detected: {year}-{month}-{day}")
                result = _create_date(year, month, day)
                if result:
                    return result
                    
            else:  # Day/Month first - need to determine format
                result = _parse_ambiguous_date(groups)
                if result:
                    return result
    
    return None


def _parse_text_date(groups) -> Optional[str]:
    """Parse dates with month names"""
    month_names = {
        'january': 1, 'february': 2, 'march': 3, 'april': 4, 'may': 5, 'june': 6,
        'july': 7, 'august': 8, 'september': 9, 'october': 10, 'november': 11, 'december': 12
    }
    
    try:
        if groups[0].isdigit():  # DD Month YYYY format
            day, month_name, year = groups
            month = month_names[month_name.lower()]
            # print(f"DD Month YYYY format detected: {day} {month_name} {year}")
        else:  # Month DD, YYYY format
            month_name, day, year = groups
            month = month_names[month_name.lower()]
            day = day.replace(',', '')  # Remove comma if present
            # print(f"Month DD YYYY format detected: {month_name} {day} {year}")
        
        return _create_date(year, month, day)
    except (KeyError, ValueError) as e:
        # print(f"Error parsing text date: {e}")
        return None


def _parse_ambiguous_date(groups) -> Optional[str]:
    """Parse ambiguous DD/MM or MM/DD dates with European preference"""
    first, second, year = groups
    
    # Handle 2-digit years (convert to 4-digit)
    if len(year) == 2:
        year_int = int(year)
        # Assume 20xx for years 00-50, 19xx for years 51-99
        if year_int <= 50:
            year = str(2000 + year_int)
        else:
            year = str(1900 + year_int)
        # print(f"Converted 2-digit year {groups[2]} to {year}")
    
    # Try to determine if it's DD/MM or MM/DD
    # European format is more common globally, and if first number > 12, it must be day
    if int(first) > 12:
        # Must be DD/MM format
        day, month = first, second
        # print(f"DD/MM format detected (first > 12): {day}/{month}/{year}")
    elif int(second) > 12:
        # Must be MM/DD format
        month, day = first, second
        # print(f"MM/DD format detected (second > 12): {month}/{day}/{year}")
    else:
        # Ambiguous - assume European DD/MM format for European receipts
        # This is a reasonable assumption for most international receipts
        day, month = first, second
        # print(f"Ambiguous format - assuming DD/MM (European): {day}/{month}/{year}")
    
    # Try DD/MM first
    result = _create_date(year, month, day)
    if result:
        return result
    
    # If DD/MM failed, try MM/DD as fallback
    # print(f"DD/MM parsing failed, trying MM/DD fallback")
    result = _create_date(year, first, second)
    if result:
        # print(f"Fallback MM/DD parsing successful")
        return result
    
    return None


def _create_date(year, month, day) -> Optional[str]:
    """Create ISO date string with validation"""
    try:
        date_obj = datetime(int(year), int(month), int(day))
        result = date_obj.strftime('%Y-%m-%d')
        # print(f"Successfully created date: {result}")
        return result
    except ValueError as e:
        # print(f"Invalid date values: {year}-{month}-{day}, error: {e}")
        return None