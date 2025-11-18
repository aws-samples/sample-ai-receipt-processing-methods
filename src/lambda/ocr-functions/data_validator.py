"""
Shared data validation utility for OCR functions
Provides consistent validation and type conversion across all OCR methods

Validates only the fields that are actually used in the application:
- vendorName, totalAmount, receiptDate, currency (core fields)
- title, category, description (AI-generated fields from LLM/BDA)
- confidence (quality score)
"""

import re
from typing import Dict, Any, Optional, List
from amount_parser import parse_receipt_amount


def validate_receipt_data(data: Dict[str, Any], method: str = 'unknown') -> Dict[str, Any]:
    """
    Comprehensive validation and cleaning of extracted receipt data
    
    Args:
        data: Raw extracted data from OCR
        method: OCR method used ('textract', 'bda', 'llm', 'textract-document')
        
    Returns:
        Validated and cleaned data dictionary
    """
    
    # Ensure all required fields exist with proper defaults
    validated_data = {
        'vendorName': data.get('vendorName'),
        'totalAmount': data.get('totalAmount'),
        'receiptDate': data.get('receiptDate'),
        'currency': data.get('currency'),
        'confidence': data.get('confidence', 50),
        'method': method
    }
    
    # Add method-specific fields
    # Add title, category, description for LLM and BDA methods (they generate these fields)
    if method in ['llm', 'bda']:
        validated_data.update({
            'title': data.get('title'),
            'category': data.get('category'),
            'description': data.get('description'),
            'additionalInfo': data.get('additionalInfo', {})
        })
    
    # Validate and clean amounts
    validated_data['totalAmount'] = validate_amount(validated_data['totalAmount'])
    
    # Validate confidence score
    validated_data['confidence'] = validate_confidence(validated_data['confidence'])
    
    # Validate and clean text fields
    validated_data['vendorName'] = validate_text_field(validated_data['vendorName'])
    validated_data['currency'] = validate_currency(validated_data['currency'])
    
    # Method-specific validations
    if method in ['llm', 'bda']:
        validated_data = validate_llm_specific_fields(validated_data)
    
    return validated_data


def validate_amount(amount_value: Any) -> Optional[float]:
    """
    Validate and convert amount to float using shared parser
    
    Args:
        amount_value: Amount value (string, number, or None)
        
    Returns:
        Validated float amount or None
    """
    if amount_value is None:
        return None
    
    # If it's already a number, try direct conversion
    if isinstance(amount_value, (int, float)):
        try:
            result = float(amount_value)
            return round(result, 2) if result >= 0 else None
        except (ValueError, TypeError):
            return None
    
    # If it's a string, use shared parser
    if isinstance(amount_value, str):
        return parse_receipt_amount(amount_value)
    
    return None





def validate_confidence(confidence_value: Any) -> int:
    """
    Validate confidence score to be between 0-100
    
    Args:
        confidence_value: Raw confidence value
        
    Returns:
        Validated confidence score (0-100)
    """
    if confidence_value is None:
        return 50  # Default confidence
    
    try:
        confidence = int(float(confidence_value))
        return max(0, min(100, confidence))
    except (ValueError, TypeError):
        return 50


def validate_text_field(text_value: Any, max_length: int = 500) -> Optional[str]:
    """
    Validate and clean text fields
    
    Args:
        text_value: Raw text value
        max_length: Maximum allowed length
        
    Returns:
        Cleaned text string or None if invalid
    """
    if text_value is None:
        return None
    
    try:
        # Convert to string and strip whitespace
        cleaned_text = str(text_value).strip()
        
        # Return None if empty after stripping
        if not cleaned_text:
            return None
        
        # Truncate if too long
        if len(cleaned_text) > max_length:
            cleaned_text = cleaned_text[:max_length].strip()
        
        # Remove control characters and excessive whitespace
        cleaned_text = re.sub(r'\s+', ' ', cleaned_text)
        cleaned_text = re.sub(r'[\x00-\x1f\x7f-\x9f]', '', cleaned_text)
        
        return cleaned_text if cleaned_text else None
        
    except (ValueError, TypeError):
        return None


def validate_currency(currency_value: Any) -> Optional[str]:
    """
    Validate currency code format
    
    Args:
        currency_value: Raw currency value
        
    Returns:
        Validated 3-letter currency code or None
    """
    if not currency_value:
        return None
    
    try:
        currency_str = str(currency_value).strip().upper()
        
        # Check if it's a valid 3-letter currency code
        if len(currency_str) == 3 and currency_str.isalpha():
            # Common currency codes validation
            valid_currencies = {
                'USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'CHF', 'CNY',
                'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'RON', 'BGN',
                'HRK', 'RUB', 'TRY', 'BRL', 'MXN', 'INR', 'KRW', 'SGD',
                'HKD', 'NZD', 'ZAR', 'THB', 'MYR', 'IDR', 'PHP', 'VND'
            }
            
            if currency_str in valid_currencies:
                return currency_str
        
        return None
        
    except (ValueError, TypeError):
        return None


def validate_llm_specific_fields(validated_data: Dict[str, Any]) -> Dict[str, Any]:
    """
    Additional validation for LLM-specific fields
    
    Args:
        validated_data: Data dictionary with LLM fields
        
    Returns:
        Data with validated LLM-specific fields
    """
    
    # Validate and clean text fields
    for field in ['title', 'description']:
        if field in validated_data:
            validated_data[field] = validate_text_field(validated_data[field], max_length=200)
    
    # Validate and map category
    validated_data['category'] = validate_category(validated_data.get('category'))
    
    # Validate additional info
    if 'additionalInfo' in validated_data and isinstance(validated_data['additionalInfo'], dict):
        additional_info = {}
        for key, value in validated_data['additionalInfo'].items():
            if key in ['address', 'phone', 'paymentMethod', 'merchantType']:
                cleaned_value = validate_text_field(value, max_length=100)
                if cleaned_value:
                    additional_info[key] = cleaned_value
        validated_data['additionalInfo'] = additional_info
    
    return validated_data


def validate_category(category_value: Any) -> Optional[str]:
    """
    Validate and map expense category
    
    Args:
        category_value: Raw category value
        
    Returns:
        Validated category string or None
    """
    if not category_value:
        return None
    
    try:
        category_str = str(category_value).strip()
        if not category_str:
            return None
        
        # Map LLM categories to backend categories
        category_mapping = {
            "Transportation": "travel",
            "Accommodation": "accommodation", 
            "Snacks and Meals": "meals",
            "Other": "other"
        }
        
        # First try direct mapping
        if category_str in category_mapping:
            return category_mapping[category_str]
        
        # Try to map based on keywords
        category_lower = category_str.lower()
        if any(word in category_lower for word in ['food', 'restaurant', 'meal', 'lunch', 'dinner', 'coffee', 'snack', 'drink', 'eat']):
            return "meals"
        elif any(word in category_lower for word in ['hotel', 'accommodation', 'lodging', 'stay', 'room']):
            return "accommodation"
        elif any(word in category_lower for word in ['travel', 'flight', 'train', 'taxi', 'uber', 'transport', 'bus', 'car', 'gas', 'fuel', 'petrol']):
            return "travel"
        else:
            return "other"
            
    except (ValueError, TypeError):
        return None


def calculate_confidence_from_scores(confidence_scores: List[float]) -> int:
    """
    Calculate overall confidence from individual field confidence scores
    
    Args:
        confidence_scores: List of individual confidence scores
        
    Returns:
        Overall confidence score (0-100)
    """
    if not confidence_scores:
        return 50
    
    try:
        # Filter out invalid scores
        valid_scores = [score for score in confidence_scores if isinstance(score, (int, float)) and 0 <= score <= 100]
        
        if not valid_scores:
            return 50
        
        # Calculate weighted average (could be enhanced with field-specific weights)
        average_confidence = sum(valid_scores) / len(valid_scores)
        return int(round(average_confidence))
        
    except (ValueError, TypeError):
        return 50