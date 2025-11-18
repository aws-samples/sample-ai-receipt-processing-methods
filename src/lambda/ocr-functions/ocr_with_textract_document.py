"""
Receipt OCR Processing Lambda - Textract AnalyzeDocument
Handles document processing using Amazon Textract AnalyzeDocument API
"""
import json
import boto3
import time
from typing import Dict, Any, Optional

# Import shared utilities
from date_parser import parse_receipt_date
from amount_parser import parse_receipt_amount
from data_validator import validate_receipt_data, calculate_confidence_from_scores

# Initialize AWS clients
textract = boto3.client('textract')

def ocr_with_textract_document(event, context):
    """Main Lambda handler for OCR processing using Textract AnalyzeDocument"""
    try:
        # Step Functions format
        s3_bucket = event['bucket']
        s3_key = event['key']
        receipt_id = event.get('receiptId') or extract_receipt_id(s3_key)
        
        print("=" * 80)
        print("🚀 STARTING OCR PROCESSING - TEXTRACT DOCUMENT")
        print(f"Receipt ID: {receipt_id}")
        print(f"S3 Location: s3://{s3_bucket}/{s3_key}")
        print("=" * 80)
        
        if not receipt_id:
            raise ValueError("Could not extract receipt ID from S3 key")
        
        # Call Textract AnalyzeDocument
        textract_response = textract.analyze_document(
            Document={'S3Object': {'Bucket': s3_bucket, 'Name': s3_key}},
            FeatureTypes=['FORMS', 'TABLES']
        )
        
        # Extract key-value pairs from the response
        extracted_data = extract_key_value_pairs(textract_response)
        
        print("=" * 80)
        print("✅ OCR PROCESSING COMPLETED SUCCESSFULLY - TEXTRACT DOCUMENT")
        print("=" * 80)
        
        return {
            'method': 'textract-document',
            'extractedData': extracted_data,
            'rawTextractResponse': textract_response,
            'success': True
        }
        
    except Exception as e:
        print("=" * 80)
        print("❌ ERROR IN OCR PROCESSING - TEXTRACT DOCUMENT")
        print(f"Error: {str(e)}")
        print("=" * 80)
        return {
            'statusCode': 500,
            'body': json.dumps({'error': str(e)})
        }

def extract_key_value_pairs(textract_response: Dict[str, Any]) -> Dict[str, Any]:
    """Extract key-value pairs from Textract AnalyzeDocument response"""
    
    start_time = time.time()
    
    # Log complete raw Textract response (before any parsing)
    print("=" * 80)
    print("📦 RAW TEXTRACT RESPONSE (Complete):")
    print(json.dumps(textract_response, default=str))
    print("=" * 80)
    
    # Initialize result structure
    extracted_data = {
        'vendorName': None,
        'totalAmount': None,
        'receiptDate': None,
        'currency': None,
        'confidence': 0,
        'method': 'textract-document'
    }
    
    # Track which raw fields were used for mapping
    field_mapping = {}
    
    # Build relationships between blocks
    blocks = textract_response.get('Blocks', [])
    key_map = {}
    value_map = {}
    block_map = {}
    
    for block in blocks:
        block_id = block['Id']
        block_map[block_id] = block
        
        if block['BlockType'] == 'KEY_VALUE_SET':
            if 'KEY' in block.get('EntityTypes', []):
                key_map[block_id] = block
            else:
                value_map[block_id] = block
    
    # Collect raw Textract detections for "Other Detected Fields"
    line_blocks = []
    key_value_pairs = {}
    
    for block in blocks:
        if block['BlockType'] == 'LINE':
            text = block.get('Text', '')
            confidence = block.get('Confidence', 0)
            if text and confidence > 50:
                line_blocks.append(f"{text} ({confidence:.1f}%)")
    
    # Extract key-value pairs - ONLY map Total field (most reliable)
    confidences = []
    total_candidate = None
    subtotal_candidate = None
    
    for key_id, key_block in key_map.items():
        value_block = find_value_block(key_block, value_map)
        if not value_block:
            continue
            
        key_text = get_text(key_block, block_map)
        value_text = get_text(value_block, block_map)
        confidence = key_block.get('Confidence', 0)
        
        if confidence <= 50:
            continue
            
        confidences.append(confidence)
        key_lower = key_text.lower()
        
        # Store all key-value pairs for "Other Detected Fields"
        key_value_pairs[key_text] = value_text
        
        # ONLY map Total field - most reliable mapping
        if key_lower in ['total', 'grand total', 'amount due', 'total amount']:
            total_candidate = (key_text, value_text)
        elif key_lower in ['subtotal', 'sub-total', 'sub total']:
            subtotal_candidate = (key_text, value_text)
    
    # Apply priority logic for totalAmount ONLY
    if total_candidate:
        parsed_total = parse_amount(total_candidate[1])
        if parsed_total and parsed_total > 0:
            extracted_data['totalAmount'] = parsed_total
            field_mapping['totalAmount'] = total_candidate[0]
        elif subtotal_candidate:
            extracted_data['totalAmount'] = parse_amount(subtotal_candidate[1])
            field_mapping['totalAmount'] = f"{subtotal_candidate[0]} (fallback)"
    elif subtotal_candidate:
        extracted_data['totalAmount'] = parse_amount(subtotal_candidate[1])
        field_mapping['totalAmount'] = f"{subtotal_candidate[0]} (no total found)"
    
    # Build "Fields We Use" - standardized schema
    used_fields = {
        'vendorName': None,
        'totalAmount': extracted_data['totalAmount'],
        'receiptDate': None,
        'currency': None,
        'title': None,
        'category': None,
        'description': None
    }
    
    # Build "Other Detected Fields" - raw Textract data as flat dictionary
    other_fields = {}
    
    # Add LINE blocks
    for i, line in enumerate(line_blocks[:20]):
        other_fields[f'LINE_{i+1}'] = line
    
    # Add KEY_VALUE pairs
    for key, value in key_value_pairs.items():
        other_fields[f'KV: {key}'] = value
    
    # Log raw detected fields
    print("=" * 80)
    print("📋 RAW DETECTED FIELDS (from Textract Document):")
    print("🎯 Fields We Use:", json.dumps(used_fields, default=str))
    print("📦 Other Detected Fields:")
    for field_name, field_value in other_fields.items():
        print(f"  {field_name}: {field_value}")
    print("=" * 80)
    
    # Calculate overall confidence using shared utility
    extracted_data['confidence'] = calculate_confidence_from_scores(confidences)
    
    # Log parsed output with parsing methods and field mapping
    print("=" * 80)
    parsed_output = {
        'vendorName': {
            'value': extracted_data['vendorName'],
            'from': field_mapping.get('vendorName', 'not detected')
        } if extracted_data['vendorName'] else None,
        'totalAmount': {
            'value': extracted_data['totalAmount'],
            'from': field_mapping.get('totalAmount', 'not detected'),
            'parser': 'amount_parser'
        } if extracted_data['totalAmount'] else None,
        'receiptDate': {
            'value': extracted_data['receiptDate'],
            'from': field_mapping.get('receiptDate', 'not detected'),
            'parser': 'date_parser'
        } if extracted_data['receiptDate'] else None,
        'currency': {
            'value': extracted_data['currency'],
            'from': field_mapping.get('currency', 'not detected')
        } if extracted_data['currency'] else None,
        'title': 'None (no parsing applied)',
        'category': 'None (no parsing applied)',
        'description': 'None (no parsing applied)',
        'confidence': extracted_data['confidence']
    }
    print("📊 PARSED DATA:", json.dumps(parsed_output, default=str))
    print("=" * 80)
    
    # Validate and clean all extracted data using shared validator
    validated_data = validate_receipt_data(extracted_data, method='textract-document')
    
    # Log final validated output
    print("=" * 80)
    print("✅ FINAL VALIDATED OUTPUT:", json.dumps(validated_data, default=str))
    print("=" * 80)
    
    # Calculate processing time
    processing_time = time.time() - start_time
    
    # Build OCR metadata using shared utility
    from ocr_metadata_builder import build_ocr_metadata
    ocr_metadata = build_ocr_metadata(
        method='textract-document',
        processing_time=processing_time,
        confidence=validated_data.get('confidence', 0),
        raw_fields_used=used_fields,
        raw_fields_other=other_fields,
        parsed_data=parsed_output
    )
    
    # Add metadata to validated data
    validated_data['_ocrMetadata'] = ocr_metadata
    
    return validated_data

def find_value_block(key_block, value_map):
    """Find the value block associated with a key block"""
    relationships = key_block.get('Relationships', [])
    for relationship in relationships:
        if relationship['Type'] == 'VALUE':
            for value_id in relationship['Ids']:
                if value_id in value_map:
                    return value_map[value_id]
    return None

def get_text(block, block_map):
    """Extract text from a block using its child relationships"""
    text = ""
    if 'Relationships' in block:
        for relationship in block['Relationships']:
            if relationship['Type'] == 'CHILD':
                for child_id in relationship['Ids']:
                    child = block_map.get(child_id)
                    if child and child['BlockType'] == 'WORD':
                        text += child['Text'] + " "
    return text.strip()

def parse_amount(amount_str: str) -> Optional[float]:
    """Parse amount string to float using shared amount parser"""
    return parse_receipt_amount(amount_str)

def extract_receipt_id(s3_key: str) -> Optional[str]:
    """Extract receipt ID from S3 key"""
    parts = s3_key.split('/')
    if len(parts) >= 3:
        filename = parts[-1]
        return filename.split('.')[0]
    return None