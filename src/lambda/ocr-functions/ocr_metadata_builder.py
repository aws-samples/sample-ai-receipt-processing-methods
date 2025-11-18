"""
Shared utility for building OCR metadata
Provides consistent metadata structure across all OCR methods
"""

from typing import Dict, Any
from datetime import datetime


def build_ocr_metadata(
    method: str,
    processing_time: float,
    confidence: float,
    raw_fields_used: Dict[str, Any],
    raw_fields_other: Dict[str, Any],
    parsed_data: Dict[str, Any],
    model: str = None
) -> Dict[str, Any]:
    """
    Build standardized OCR metadata for storage and display
    
    Args:
        method: OCR method used ('textract-expense', 'textract-document', 'bda', 'vision-llm')
        processing_time: Time taken to process in seconds
        confidence: Overall confidence score (0-100)
        raw_fields_used: Raw fields that we map to our schema
        raw_fields_other: Additional fields detected but not used
        parsed_data: Final parsed data with field mappings
        model: Model identifier (for LLM methods)
        
    Returns:
        Standardized OCR metadata dictionary
    """
    
    metadata = {
        'method': method,
        'processingTime': round(processing_time, 2),
        'confidence': confidence,
        'rawDetectedFields': {
            'fieldsWeUse': raw_fields_used,
            'otherDetectedFields': raw_fields_other
        },
        'parsedData': parsed_data,
        'timestamp': datetime.utcnow().isoformat()
    }
    
    # Add model info for LLM methods
    if model:
        metadata['model'] = model
    
    return metadata
